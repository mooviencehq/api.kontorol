import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import { MarketplaceIntegration, MarketplaceOrder } from './entities';
import { ConnectMarketplaceDto, SyncMarketplaceDto, MapProductsDto, MarketplaceQueryDto } from './marketplace.dto';
import { decryptSecret, encryptSecret, maskSecret } from '../../common/secret-box';
import { Product } from '../product/entities/product.entity';
import { Branch } from '../../tenant/entities/tenant.entity';
import { OrdersService } from '../orders/orders.service';
import { PlatformConfigService } from '../platform-config/platform-config.service';

const SUPPORTED_PLATFORMS = ['chowdeck', 'glovo', 'jumia_food', 'bolt_food', 'custom'];

/**
 * Marketplace channels (Chowdeck first).
 *
 * - Credentials are encrypted at rest and only ever returned masked.
 * - Inbound: the marketplace POSTs orders to the integration's webhook URL,
 *   signed with HMAC-SHA256 using the integration's webhook secret. Each order
 *   becomes a real Kontorol order (channel = platform) so stock, fulfilment,
 *   reports and notifications all work, and is stored once per platform order id.
 * - Outbound: "sync" pushes the mapped catalogue (price incl. markup and stock)
 *   to the marketplace API when a base URL is configured.
 */
@Injectable()
export class MarketplaceService {
  private readonly logger = new Logger(MarketplaceService.name);

  constructor(
    @InjectRepository(MarketplaceIntegration) private integrationRepo: Repository<MarketplaceIntegration>,
    @InjectRepository(MarketplaceOrder) private orderRepo: Repository<MarketplaceOrder>,
    @InjectRepository(Product) private productRepo: Repository<Product>,
    @InjectRepository(Branch) private branchRepo: Repository<Branch>,
    private readonly ordersService: OrdersService,
    private readonly platformConfig: PlatformConfigService,
  ) {}

  // ─── Serialisation ────────────────────────────────────────────────────

  /** Public shape of an integration: secrets masked, webhook URL included. */
  private present(integration: MarketplaceIntegration, extra: Record<string, any> = {}) {
    const { apiKey, apiSecret, webhookSecret, ...rest } = integration;
    const base = process.env.PUBLIC_API_URL || process.env.API_PUBLIC_URL || 'http://localhost:4000';
    return {
      ...rest,
      apiKeyMasked: maskSecret(apiKey),
      apiSecretMasked: maskSecret(apiSecret),
      hasApiKey: Boolean(apiKey),
      webhookUrl: `${base.replace(/\/$/, '')}/api/v1/marketplace/webhooks/${integration.id}`,
      ...extra,
    };
  }

  // ─── CRUD ─────────────────────────────────────────────────────────────

  async findAll(query: MarketplaceQueryDto = {}, tenantId?: string): Promise<any> {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 20;
    const qb = this.integrationRepo.createQueryBuilder('mi').where('mi.tenantId = :tenantId', { tenantId });
    if (query.platform) qb.andWhere('mi.platform = :platform', { platform: query.platform });
    if (query.status) qb.andWhere('mi.status = :status', { status: query.status });
    const [items, total] = await qb.orderBy('mi.createdAt', 'DESC').skip((page - 1) * limit).take(limit).getManyAndCount();
    return { items: items.map((i) => this.present(i)), total, page, limit, totalPages: Math.ceil(total / limit) || 1 };
  }

  async findOne(id: string, tenantId?: string): Promise<any> {
    const integration = await this.findIntegration(id, tenantId);
    const orderCount = await this.orderRepo.count({ where: { integrationId: id } });
    return this.present(integration, { orderCount });
  }

  async connect(dto: ConnectMarketplaceDto, tenantId?: string, branchId?: string): Promise<any> {
    if (!tenantId) throw new BadRequestException('Tenant context is required');
    const platform = String(dto.platform || '').trim().toLowerCase();
    if (!SUPPORTED_PLATFORMS.includes(platform)) {
      throw new BadRequestException(`Unsupported marketplace. Choose one of: ${SUPPORTED_PLATFORMS.join(', ')}`);
    }
    const existing = await this.integrationRepo.findOne({ where: { tenantId, platform } as any });
    const integration = existing || this.integrationRepo.create({ id: uuidv4(), tenantId, branchId, platform });
    if (dto.apiKey) integration.apiKey = encryptSecret(dto.apiKey.trim()) || undefined;
    if (dto.apiSecret) integration.apiSecret = encryptSecret(dto.apiSecret.trim()) || undefined;
    if (!integration.apiKey) throw new BadRequestException('An API key is required to connect');
    if (!integration.webhookSecret) integration.webhookSecret = encryptSecret(randomBytes(24).toString('hex')) || undefined;
    integration.settings = { ...(integration.settings || {}), ...this.safeSettings(dto.settings) };
    integration.status = 'active';
    integration.lastError = undefined;
    const saved = await this.integrationRepo.save(integration);
    // The webhook secret is shown once, on connect, so it can be pasted into the marketplace dashboard.
    return { record: this.present(saved, { webhookSecret: decryptSecret(saved.webhookSecret) }) };
  }

  /** Issue a new webhook signing secret (shown once). */
  async rotateWebhookSecret(id: string, tenantId?: string) {
    const integration = await this.findIntegration(id, tenantId);
    integration.webhookSecret = encryptSecret(randomBytes(24).toString('hex')) || undefined;
    const saved = await this.integrationRepo.save(integration);
    return { record: this.present(saved, { webhookSecret: decryptSecret(saved.webhookSecret) }) };
  }

  async disconnect(id: string, tenantId?: string): Promise<any> {
    const integration = await this.findIntegration(id, tenantId);
    integration.status = 'inactive';
    return { record: this.present(await this.integrationRepo.save(integration)) };
  }

  async mapProducts(id: string, dto: MapProductsDto, tenantId?: string): Promise<any> {
    const integration = await this.findIntegration(id, tenantId);
    const ids = (dto.mappings || []).map((m) => m.productId);
    const owned = ids.length ? await this.productRepo.find({ where: { tenantId, id: In(ids) } as any, select: { id: true } as any }) : [];
    const ownedIds = new Set(owned.map((p) => p.id));
    const mappings = (dto.mappings || []).map((m) => {
      if (!ownedIds.has(m.productId)) throw new BadRequestException(`Product ${m.productId} does not belong to this business`);
      const markup = Number(m.markup ?? 0);
      if (!Number.isFinite(markup) || markup < 0 || markup > 100) throw new BadRequestException('Markup must be between 0 and 100 percent');
      return { productId: m.productId, platformProductId: m.platformProductId || m.productId, markup };
    });
    integration.settings = { ...(integration.settings || {}), productMappings: mappings };
    await this.integrationRepo.save(integration);
    return { record: this.present(integration), mapped: mappings.length };
  }

  async listOrders(id: string, tenantId?: string): Promise<any> {
    await this.findIntegration(id, tenantId);
    return this.orderRepo.find({ where: { integrationId: id }, order: { createdAt: 'DESC' }, take: 100 });
  }

  async create(dto: any, tenantId?: string, branchId?: string): Promise<any> {
    return this.connect({ platform: dto.platform, apiKey: dto.apiKey, apiSecret: dto.apiSecret, settings: dto.settings }, tenantId, branchId);
  }

  /** Only settings and status are editable; credentials go through connect. */
  async update(id: string, dto: any, tenantId?: string): Promise<any> {
    const integration = await this.findIntegration(id, tenantId);
    if (dto?.settings) integration.settings = { ...(integration.settings || {}), ...this.safeSettings(dto.settings) };
    if (dto?.status && ['active', 'inactive'].includes(dto.status)) integration.status = dto.status;
    return this.present(await this.integrationRepo.save(integration));
  }

  async remove(id: string, tenantId?: string): Promise<void> {
    await this.integrationRepo.remove(await this.findIntegration(id, tenantId));
  }

  // ─── Outbound catalogue sync ──────────────────────────────────────────

  async sync(id: string, dto: SyncMarketplaceDto = {}, tenantId?: string): Promise<any> {
    const integration = await this.findIntegration(id, tenantId);
    if (integration.status !== 'active') throw new BadRequestException('Cannot sync an inactive integration');

    // Manual import of orders (e.g. from a CSV export) still works.
    let imported = 0;
    for (const order of Array.isArray(dto.orders) ? dto.orders : []) {
      const result = await this.ingestOrder(integration, order).catch((error) => ({ error: error.message }));
      if (!(result as any).error && !(result as any).duplicate) imported += 1;
    }
    if (dto.settings) integration.settings = { ...(integration.settings || {}), ...this.safeSettings(dto.settings) };

    const catalogue = await this.buildCatalogue(integration);
    const push = await this.pushCatalogue(integration, catalogue);
    integration.lastSyncAt = new Date();
    integration.lastError = push.ok ? undefined : push.message;
    await this.integrationRepo.save(integration);

    return {
      record: this.present(integration),
      syncedAt: integration.lastSyncAt,
      ordersImported: imported,
      productsPrepared: catalogue.length,
      catalogue: catalogue.slice(0, 50),
      pushed: push.ok,
      message: push.message,
    };
  }

  private async buildCatalogue(integration: MarketplaceIntegration) {
    let mappings: { productId: string; platformProductId: string; markup: number }[] = integration.settings?.productMappings || [];
    if (!mappings.length) {
      // No explicit mapping: list the outlet's active products at the default markup.
      const markup = Math.min(100, Math.max(0, Number(integration.settings?.defaultMarkup || 0)));
      const where: any = { tenantId: integration.tenantId, isActive: true };
      if (integration.branchId) where.branchId = integration.branchId;
      const all = await this.productRepo.find({ where, select: ['id'] as any, take: 2000 });
      mappings = all.map((p) => ({ productId: p.id, platformProductId: p.id, markup }));
      if (!mappings.length) return [];
    }
    const products = await this.productRepo.find({ where: { tenantId: integration.tenantId, id: In(mappings.map((m) => m.productId)) } as any });
    const byId = new Map(products.map((p) => [p.id, p]));
    return mappings.flatMap((m) => {
      const product = byId.get(m.productId);
      if (!product) return [];
      const price = Math.round(Number(product.sellingPrice || 0) * (1 + Number(m.markup || 0) / 100) * 100) / 100;
      return [{
        externalId: m.platformProductId,
        productId: product.id,
        name: product.name,
        sku: product.sku,
        price,
        inStock: product.isActive !== false && Number(product.stockQty || 0) > 0,
        quantity: Math.max(0, Number(product.stockQty || 0)),
        imageUrl: (product as any).imageUrl || (product as any).images?.[0] || null,
      }];
    });
  }

  private async pushCatalogue(integration: MarketplaceIntegration, catalogue: any[]) {
    // The API host is platform-controlled (admin settings), never tenant input, so
    // merchant credentials can't be sent to an arbitrary server.
    const base = await this.platformConfig.get(`${String(integration.platform).toUpperCase()}_API_BASE_URL`);
    const path = (await this.platformConfig.get(`${String(integration.platform).toUpperCase()}_CATALOGUE_PATH`)) || '/v1/merchant/menu/sync';
    if (!catalogue.length) return { ok: true, message: 'No mapped products to sync yet. Map products first.' };
    if (!base) {
      return { ok: false, message: `Catalogue prepared (${catalogue.length} items) but no ${integration.platform} API URL is configured, so nothing was sent.` };
    }
    try {
      const response = await fetch(new URL(path, base).toString(), {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${decryptSecret(integration.apiKey)}`,
          'Content-Type': 'application/json',
          ...(integration.settings?.merchantId ? { 'X-Merchant-Id': String(integration.settings.merchantId) } : {}),
        },
        body: JSON.stringify({ items: catalogue }),
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) {
        const text = (await response.text()).slice(0, 300);
        return { ok: false, message: `${integration.platform} rejected the sync (${response.status}): ${text}` };
      }
      return { ok: true, message: `Synced ${catalogue.length} product(s) to ${integration.platform}` };
    } catch (error) {
      return { ok: false, message: `Could not reach ${integration.platform}: ${(error as Error).message}` };
    }
  }

  // ─── Inbound webhook ──────────────────────────────────────────────────

  /** Verify the signature and ingest an order event. Called by the public webhook route. */
  async handleWebhook(id: string, rawBody: string, signature: string | undefined, body: any) {
    const integration = await this.integrationRepo.findOne({ where: { id } });
    if (!integration || integration.status !== 'active') throw new NotFoundException('Integration not found');
    const secret = decryptSecret(integration.webhookSecret);
    if (!secret || !signature) throw new UnauthorizedException('Missing webhook signature');
    const expected = createHmac('sha256', secret).update(rawBody).digest('hex');
    const given = signature.replace(/^sha256=/, '').trim();
    if (given.length !== expected.length || !timingSafeEqual(Buffer.from(given), Buffer.from(expected))) {
      throw new UnauthorizedException('Invalid webhook signature');
    }
    const event = String(body?.event || body?.type || 'order.created').toLowerCase();
    const payload = body?.data || body?.order || body;
    if (event.includes('cancel')) return this.cancelFromMarketplace(integration, payload);
    return this.ingestOrder(integration, payload);
  }

  /**
   * Turn a marketplace order into a Kontorol order. Lines are matched by the
   * platform product id from the mapping (or a Kontorol product id / SKU).
   * Idempotent per platform order id.
   */
  async ingestOrder(integration: MarketplaceIntegration, payload: any) {
    const platformOrderId = String(payload?.platformOrderId || payload?.id || payload?.reference || '').trim();
    if (!platformOrderId) throw new BadRequestException('Order id is missing');
    const existing = await this.orderRepo.findOne({ where: { integrationId: integration.id, platformOrderId } });
    if (existing) return { duplicate: true, record: existing };

    const mappings: { productId: string; platformProductId: string; markup: number }[] = integration.settings?.productMappings || [];
    const byExternal = new Map(mappings.map((m) => [String(m.platformProductId), m]));
    const lines = (Array.isArray(payload?.items) ? payload.items : []).map((item: any) => {
      const externalId = String(item.platformProductId || item.productId || item.id || '');
      const mapping = byExternal.get(externalId);
      const quantity = Math.max(1, Math.floor(Number(item.quantity || item.qty || 1)));
      const unitPrice = Number(item.unitPrice ?? item.price ?? 0);
      return {
        productId: mapping?.productId || (/^[0-9a-f-]{36}$/i.test(externalId) ? externalId : undefined),
        sku: item.sku,
        quantity,
        ...(Number.isFinite(unitPrice) && unitPrice > 0 ? { unitPrice } : {}),
      };
    });
    if (!lines.length) throw new BadRequestException('The order has no items');
    if (lines.some((l: any) => !l.productId && !l.sku)) {
      throw new BadRequestException('One or more items are not mapped to a Kontorol product');
    }

    const branch = (integration.branchId && (await this.branchRepo.findOne({ where: { id: integration.branchId, tenantId: integration.tenantId } })))
      || (await this.branchRepo.findOne({ where: { tenantId: integration.tenantId, isPrimary: true } as any }));
    const channel = integration.platform === 'chowdeck' ? 'Chowdeck' : String(integration.platform);
    const order = await this.ordersService.create({
      customerName: payload?.customer?.name || payload?.buyerName || `${channel} customer`,
      channel,
      items: lines,
      status: 'pending',
      // The marketplace collects payment from the customer and settles the merchant.
      paymentStatus: 'paid',
      paymentMethod: channel.toLowerCase(),
      paymentReference: `${channel.toUpperCase()}-${platformOrderId}`,
      currency: payload?.currency || 'NGN',
      notes: JSON.stringify({ platformOrderId, deliveryAddress: payload?.deliveryAddress || payload?.address, note: payload?.note }),
    } as any, integration.tenantId, branch?.id, undefined, { trustedPrices: true, skipTax: true });

    const record = await this.orderRepo.save(this.orderRepo.create({
      id: uuidv4(),
      tenantId: integration.tenantId,
      integrationId: integration.id,
      platformOrderId,
      buyerName: order.customerName,
      total: Number(order.total || 0),
      status: 'accepted',
      items: payload.items,
      placedAt: payload?.placedAt ? new Date(payload.placedAt) : new Date(),
      orderId: order.id,
    }));
    integration.lastSyncAt = new Date();
    await this.integrationRepo.save(integration);
    return { duplicate: false, record, orderId: order.id, orderNumber: order.orderNumber };
  }

  private async cancelFromMarketplace(integration: MarketplaceIntegration, payload: any) {
    const platformOrderId = String(payload?.platformOrderId || payload?.id || '').trim();
    const record = await this.orderRepo.findOne({ where: { integrationId: integration.id, platformOrderId } });
    if (!record) throw new NotFoundException('Order not found');
    if (record.status === 'cancelled') return { record };
    if (record.orderId) {
      await this.ordersService.cancel(record.orderId, { reason: `Cancelled on ${integration.platform}` }, integration.tenantId)
        .catch((error) => {
          if (!(error instanceof ConflictException)) throw error;
        });
    }
    record.status = 'cancelled';
    return { record: await this.orderRepo.save(record) };
  }

  // ─── Helpers ──────────────────────────────────────────────────────────

  private async findIntegration(id: string, tenantId?: string) {
    const integration = await this.integrationRepo.findOne({ where: { id, tenantId } as any });
    if (!integration) throw new NotFoundException(`Marketplace integration ${id} not found`);
    return integration;
  }

  private safeSettings(settings: any): Record<string, any> {
    if (!settings || typeof settings !== 'object') return {};
    const allowed = ['merchantId', 'storeName', 'autoAccept', 'defaultMarkup'];
    if (settings.defaultMarkup !== undefined) {
      const markup = Number(settings.defaultMarkup);
      if (!Number.isFinite(markup) || markup < 0 || markup > 100) throw new BadRequestException('Markup must be between 0 and 100 percent');
      settings = { ...settings, defaultMarkup: markup };
    }
    return Object.fromEntries(Object.entries(settings).filter(([key]) => allowed.includes(key)));
  }
}
