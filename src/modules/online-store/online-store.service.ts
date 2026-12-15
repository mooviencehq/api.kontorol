import { promises as dns } from 'dns';
import { randomBytes } from 'crypto';
import { PlatformConfigService } from '../platform-config/platform-config.service';
import { resolveTaxRate } from '../../common/pricing';
import { Injectable, NotFoundException, BadRequestException, ServiceUnavailableException, ConflictException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { ILike, In, IsNull, Repository } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { OnlineStoreConfig, OnlineProduct } from './entities';
import { Product } from '../product/entities/product.entity';
import { Branch, Tenant } from '../../tenant/entities/tenant.entity';
import { OrdersService } from '../orders/orders.service';
import { MissedSalesService } from '../missed-sales/missed-sales.service';
import { PaymentService } from '../../integrations/payment/payment.service';
import {
  OnlineStoreConfigDto, PublishProductDto, UnpublishProductDto, DeliveryZonesDto, OnlineProductsQueryDto, PublicStoreOrderDto,
} from './online-store.dto';

@Injectable()
export class OnlineStoreService {
  constructor(
    @InjectRepository(OnlineStoreConfig) private configRepo: Repository<OnlineStoreConfig>,
    @InjectRepository(OnlineProduct) private onlineProductRepo: Repository<OnlineProduct>,
    @InjectRepository(Product) private productRepo: Repository<Product>,
    @InjectRepository(Tenant) private tenantRepo: Repository<Tenant>,
    @InjectRepository(Branch) private branchRepo: Repository<Branch>,
    private readonly ordersService: OrdersService,
    private readonly missedSalesService: MissedSalesService,
    private readonly paymentService: PaymentService,
    private readonly appConfig: ConfigService,
    private readonly platformConfig: PlatformConfigService,
  ) {}

  async getConfig(tenantId?: string, _branchId?: string): Promise<OnlineStoreConfig> {
    if (!tenantId) throw new BadRequestException('Tenant context is required');

    let config = await this.configRepo.findOne({ where: { tenantId }, order: { updatedAt: 'DESC' } });
    if (!config) {
      config = this.configRepo.create({
        id: uuidv4(),
        tenantId,
        storeName: 'Online Store',
        currency: 'NGN',
        deliveryZones: [],
        paymentMethods: ['paystack'],
        status: 'active',
      });
      config = await this.configRepo.save(config);
    }

    const tenant = await this.tenantRepo.findOne({ where: { id: tenantId } });
    if (tenant) {
      let branding: any = {};
      try { branding = typeof tenant.branding === 'string' ? JSON.parse(tenant.branding) : tenant.branding || {}; } catch { branding = {}; }
      if (!config.themeColor) config.themeColor = branding?.primaryColor || '#7042c2';
      if (!config.logoUrl) config.logoUrl = tenant.logoUrl || undefined;
      if (!config.storeName || config.storeName === 'Online Store') {
        if (tenant.name) config.storeName = tenant.name;
      }
    }
    return config;
  }

  async updateConfig(dto: OnlineStoreConfigDto, tenantId?: string, _branchId?: string): Promise<OnlineStoreConfig> {
    const config = await this.getConfig(tenantId);
    if (!tenantId) throw new BadRequestException('Tenant context is required');
    if (dto.fulfilmentBranchId) {
      const branch = await this.branchRepo.findOne({
        where: { id: dto.fulfilmentBranchId, tenantId, active: true },
      });
      if (!branch) throw new BadRequestException('Fulfilment outlet must be an active outlet in this business');
    }
    const protectedKeys = new Set(['id', 'tenantId', 'domain', 'domainVerified', 'domainVerificationToken', 'domainVerifiedAt', 'createdAt', 'updatedAt']);
    for (const [key, value] of Object.entries(dto)) {
      if (value !== undefined && !protectedKeys.has(key)) (config as any)[key] = value;
    }
    if ((dto as any).domain !== undefined && this.normalizeDomain((dto as any).domain || '') !== (config.domain || '')) {
      await this.setCustomDomain((dto as any).domain || '', tenantId);
      return this.getConfig(tenantId);
    }
    if ((dto as any).deliveryZones !== undefined) config.deliveryZones = this.normalizeZones((dto as any).deliveryZones);
    return this.configRepo.save(config);
  }

  async listOnlineProducts(query: OnlineProductsQueryDto = {}, tenantId?: string): Promise<any> {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 20;

    const qb = this.onlineProductRepo.createQueryBuilder('op').where('op.tenantId = :tenantId', { tenantId });
    if (query.visibleOnly) qb.andWhere('op.isVisible = true');

    const [items, total] = await qb
      .orderBy('op.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return { items, total, page, limit, totalPages: Math.ceil(total / limit) || 1 };
  }

  async publish(dto: PublishProductDto, tenantId?: string, branchId?: string): Promise<any> {
    if (!tenantId) throw new BadRequestException('Tenant context is required');

    const product = await this.productRepo.findOne({ where: { id: dto.productId, tenantId } as any });
    if (!product) throw new NotFoundException(`Product ${dto.productId} not found`);

    let onlineProduct = await this.onlineProductRepo.findOne({
      where: { tenantId, productId: dto.productId } as any,
    });

    const isVisible = dto.isVisible ?? true;
    const isPurchasable = dto.isPurchasable ?? true;
    const onlinePrice = Number(dto.onlinePrice ?? product.sellingPrice ?? 0);

    if (onlineProduct) {
      onlineProduct.branchId = branchId;
      onlineProduct.productName = product.name;
      onlineProduct.onlinePrice = onlinePrice;
      onlineProduct.isVisible = isVisible;
      onlineProduct.isPurchasable = isPurchasable;
      onlineProduct.stockSync = dto.stockSync ?? onlineProduct.stockSync ?? true;
      await this.onlineProductRepo.save(onlineProduct);
    } else {
      onlineProduct = this.onlineProductRepo.create({
        id: uuidv4(),
        tenantId,
        branchId,
        productId: product.id,
        productName: product.name,
        onlinePrice,
        isVisible,
        isPurchasable,
        stockSync: dto.stockSync ?? true,
        status: 'active',
      });
      await this.onlineProductRepo.save(onlineProduct);
    }

    product.isOnlineVisible = isVisible;
    product.isOnlinePurchasable = isPurchasable;
    await this.productRepo.save(product);

    return { product, onlineProduct };
  }

  async unpublish(dto: UnpublishProductDto, tenantId?: string): Promise<any> {
    const onlineProduct = await this.onlineProductRepo.findOne({
      where: { tenantId, productId: dto.productId } as any,
    });
    if (!onlineProduct) throw new NotFoundException(`Online product for ${dto.productId} not found`);

    onlineProduct.isVisible = false;
    onlineProduct.isPurchasable = false;
    await this.onlineProductRepo.save(onlineProduct);

    const product = await this.productRepo.findOne({ where: { id: dto.productId, tenantId } as any });
    if (product) {
      product.isOnlineVisible = false;
      product.isOnlinePurchasable = false;
      await this.productRepo.save(product);
    }

    return { product, onlineProduct };
  }

  async setDeliveryZones(dto: DeliveryZonesDto, tenantId?: string, _branchId?: string): Promise<OnlineStoreConfig> {
    const config = await this.getConfig(tenantId);
    config.deliveryZones = this.normalizeZones(dto.zones);
    return this.configRepo.save(config);
  }

  /**
   * Resolve a storefront by slug, platform subdomain (slug.<root>) or a
   * verified custom domain.
   */
  async resolveTenantBySlug(slug: string): Promise<Tenant> {
    const tenant = await this.tenantRepo.findOne({ where: { slug } as any });
    if (tenant) return tenant;

    const normalized = this.normalizeDomain(slug);
    const roots = [
      (await this.platformConfig.get('STORE_ROOT_DOMAIN')) || '',
      'app.kontorol.com',
      'localhost',
    ].map((r) => r.toLowerCase().replace(/^\./, '')).filter(Boolean);
    const root = roots.find((r) => normalized.endsWith(`.${r}`));
    if (root) {
      const sub = normalized.slice(0, -(root.length + 1));
      if (sub && !sub.includes('.')) {
        const subdomainTenant = await this.tenantRepo.findOne({ where: { slug: sub } as any });
        if (subdomainTenant) return subdomainTenant;
      }
    }

    const config = normalized
      ? await this.configRepo.createQueryBuilder('config')
          .where('LOWER(config.domain) IN (:...domains)', { domains: [normalized, `www.${normalized}`] })
          .andWhere('config.domainVerified = true')
          .getOne()
      : null;
    if (config?.tenantId) {
      const domainTenant = await this.tenantRepo.findOne({ where: { id: config.tenantId } as any });
      if (domainTenant) return domainTenant;
    }
    throw new NotFoundException(`Store ${slug} not found`);
  }

  // ─── Custom domain ────────────────────────────────────────────────────

  async setCustomDomain(domainInput: string, tenantId?: string) {
    if (!tenantId) throw new BadRequestException('Tenant context is required');
    const config = await this.getConfig(tenantId);
    const domain = this.normalizeDomain(domainInput || '');
    if (!domain) {
      config.domain = undefined;
      config.domainVerified = false;
      config.domainVerificationToken = undefined;
      config.domainVerifiedAt = undefined;
      await this.configRepo.save(config);
      return this.domainStatus(config);
    }
    if (!/^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain)) {
      throw new BadRequestException('Enter a valid domain such as shop.yourbrand.com');
    }
    if (/(^|\.)kontorol\.com$/.test(domain)) throw new BadRequestException('Use your own domain, not a Kontorol domain');
    const taken = await this.configRepo.createQueryBuilder('c')
      .where('LOWER(c.domain) = :domain AND c.tenantId <> :tenantId AND c.domainVerified = true', { domain, tenantId })
      .getCount();
    if (taken) throw new ConflictException('This domain is already connected to another store');
    if (config.domain !== domain || !config.domainVerificationToken) {
      config.domain = domain;
      config.domainVerified = false;
      config.domainVerifiedAt = undefined;
      config.domainVerificationToken = randomBytes(16).toString('hex');
    }
    await this.configRepo.save(config);
    return this.domainStatus(config);
  }

  async verifyCustomDomain(tenantId?: string) {
    if (!tenantId) throw new BadRequestException('Tenant context is required');
    const config = await this.getConfig(tenantId);
    if (!config.domain || !config.domainVerificationToken) throw new BadRequestException('Add a custom domain first');
    const expected = `kontorol-verify=${config.domainVerificationToken}`;
    let records: string[] = [];
    try {
      records = (await dns.resolveTxt(`_kontorol.${config.domain}`)).map((chunks) => chunks.join(''));
    } catch {
      records = [];
    }
    const verified = records.includes(expected);
    let pointsHere: boolean | null = null;
    const target = (await this.platformConfig.get('STORE_CNAME_TARGET')) || '';
    if (target) {
      try {
        const cnames = await dns.resolveCname(config.domain);
        pointsHere = cnames.some((c) => c.toLowerCase().replace(/\.$/, '') === target.toLowerCase());
      } catch {
        pointsHere = false;
      }
    }
    if (verified) {
      const taken = await this.configRepo.createQueryBuilder('c')
        .where('LOWER(c.domain) = :domain AND c.tenantId <> :tenantId AND c.domainVerified = true', { domain: config.domain, tenantId })
        .getCount();
      if (taken) throw new ConflictException('This domain is already connected to another store');
      config.domainVerified = true;
      config.domainVerifiedAt = new Date();
      await this.configRepo.save(config);
    }
    return {
      ...(await this.domainStatus(config)),
      checks: { txtFound: verified, txtRecordsSeen: records.slice(0, 5), cnamePointsHere: pointsHere },
      message: verified
        ? 'Domain verified. Your store will load on it once DNS has propagated.'
        : `We could not find the TXT record yet. DNS changes can take up to an hour.`,
    };
  }

  async domainStatus(config: OnlineStoreConfig) {
    const target = (await this.platformConfig.get('STORE_CNAME_TARGET')) || 'stores.kontorol.com';
    const root = (await this.platformConfig.get('STORE_ROOT_DOMAIN')) || 'app.kontorol.com';
    const tenant = config.tenantId ? await this.tenantRepo.findOne({ where: { id: config.tenantId } as any }) : null;
    return {
      subdomain: tenant ? `${tenant.slug}.${root}` : null,
      domain: config.domain || null,
      verified: Boolean(config.domainVerified),
      verifiedAt: config.domainVerifiedAt || null,
      dnsRecords: config.domain && config.domainVerificationToken
        ? [
            { type: 'TXT', host: `_kontorol.${config.domain}`, value: `kontorol-verify=${config.domainVerificationToken}`, purpose: 'Proves you own the domain' },
            { type: 'CNAME', host: config.domain, value: target, purpose: 'Sends visitors to your store' },
          ]
        : [],
    };
  }

  async getPublicConfig(tenantSlug: string): Promise<any> {
    const tenant = await this.resolveTenantBySlug(tenantSlug);
    const { domainVerificationToken: _token, ...config } = await this.getConfig(tenant.id);
    const branch = await this.getFulfilmentBranch(tenant.id, config as OnlineStoreConfig).catch(() => null);
    const taxRate = await resolveTaxRate(this.configRepo.manager, tenant.id, branch?.id).catch(() => 0);
    return {
      ...config,
      taxRate,
      cms: {
        layout: 'editorial',
        announcement: '',
        featuredLabel: 'Featured',
        sections: ['hero', 'featured', 'catalog'],
        footerText: '',
        socialLinks: {},
        seoTitle: config.storeName,
        seoDescription: config.description,
        ...(config.cms && typeof config.cms === 'object' ? config.cms : {}),
      },
    };
  }

  async listPublicProducts(tenantSlug: string, query: OnlineProductsQueryDto = {}): Promise<any> {
    const tenant = await this.resolveTenantBySlug(tenantSlug);
    const config = await this.getConfig(tenant.id);
    if (config.status !== 'active') throw new BadRequestException('This online store is not available');
    const branch = await this.getFulfilmentBranch(tenant.id, config);
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const [onlineProducts, total] = await this.onlineProductRepo
      .createQueryBuilder('op')
      .innerJoin(
        Product,
        'product',
        'product.id = op.productId AND product.tenantId = op.tenantId',
      )
      .where('op.tenantId = :tenantId', { tenantId: tenant.id })
      .andWhere('op.isVisible = true')
      .andWhere('product.isOnlineVisible = true')
      .andWhere('product.branchId = :branchId', { branchId: branch.id })
      .andWhere(query.search?.trim() ? '(product.name ILIKE :search OR product.sku ILIKE :search OR product.barcode ILIKE :search)' : '1 = 1',
        query.search?.trim() ? { search: `%${query.search.trim()}%` } : {})
      .andWhere(query.search?.trim() ? 'product.stockQty > 0' : '1 = 1')
      .orderBy('op.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();
    const products = await this.productRepo.find({
      where: {
        tenantId: tenant.id,
        branchId: branch.id,
        id: In(onlineProducts.map((item) => item.productId).filter(Boolean)),
        isOnlineVisible: true,
      },
      relations: ['category'],
    });
    const productsById = new Map(products.map((product) => [product.id, product]));
    const items = onlineProducts.flatMap((onlineProduct) => {
      const product = productsById.get(onlineProduct.productId || '');
      if (!product) return [];
      return [{
        ...onlineProduct,
        productName: product.name,
        onlinePrice: Number(onlineProduct.onlinePrice ?? product.sellingPrice),
        stockQty: Number(product.stockQty),
        isPurchasable: Boolean(onlineProduct.isPurchasable && product.isOnlinePurchasable),
        isPrescriptionRequired: product.isPrescriptionRequired,
        isFeatured: product.isFeatured,
        images: product.images,
        available: Number(product.stockQty) > 0,
        description: product.description || null,
        category: (product as any).category?.name || null,
        // Show the in-store price struck through when the online price is lower.
        compareAtPrice: Number(product.sellingPrice) > Number(onlineProduct.onlinePrice ?? product.sellingPrice)
          ? Number(product.sellingPrice)
          : null,
      }];
    }).sort((a, b) => Number(Boolean(b.isFeatured)) - Number(Boolean(a.isFeatured)));
    const searchTerm = query.search?.trim();
    if (searchTerm && page === 1) {
      if (items.length) {
        await this.missedSalesService.resolveSearch(tenant.id, branch.id, searchTerm);
      } else {
        const candidates = await this.productRepo.find({
          where: [
            { tenantId: tenant.id, branchId: branch.id, isOnlineVisible: true, name: ILike(`%${searchTerm}%`) },
            { tenantId: tenant.id, branchId: branch.id, isOnlineVisible: true, sku: ILike(`%${searchTerm}%`) },
            { tenantId: tenant.id, branchId: branch.id, isOnlineVisible: true, barcode: ILike(`%${searchTerm}%`) },
          ],
        });
        const published = candidates.length
          ? await this.onlineProductRepo.find({
              where: { tenantId: tenant.id, productId: In(candidates.map((product) => product.id)), isVisible: true },
            })
          : [];
        const publishedIds = new Set(published.map((product) => product.productId));
        const outOfStock = candidates.find((product) => publishedIds.has(product.id) && Number(product.stockQty) <= 0);
        await this.missedSalesService.recordSearch(
          tenant.id,
          branch.id,
          searchTerm,
          outOfStock ? 'Out of stock' : 'Not stocked',
          outOfStock,
        );
      }
    }
    return { items, total, page, limit, totalPages: Math.ceil(total / limit) || 1 };
  }

  async createPublicOrder(tenantSlug: string, dto: PublicStoreOrderDto): Promise<any> {
    const tenant = await this.resolveTenantBySlug(tenantSlug);
    const config = await this.getConfig(tenant.id);
    if (config.status !== 'active') throw new BadRequestException('This online store is not available');
    if (!Array.isArray(dto.items) || dto.items.length === 0) {
      throw new BadRequestException('Add at least one product to your order');
    }

    const branch = await this.getFulfilmentBranch(tenant.id, config);
    const quantities = new Map<string, number>();
    for (const item of dto.items) {
      quantities.set(item.productId, (quantities.get(item.productId) || 0) + item.quantity);
    }
    const productIds = Array.from(quantities.keys());
    const [products, onlineProducts] = await Promise.all([
      this.productRepo.find({ where: { tenantId: tenant.id, branchId: branch.id, id: In(productIds) } }),
      this.onlineProductRepo.find({
        where: [
          { tenantId: tenant.id, branchId: branch.id, productId: In(productIds), isVisible: true },
          { tenantId: tenant.id, branchId: IsNull(), productId: In(productIds), isVisible: true },
        ],
      }),
    ]);
    const productById = new Map(products.map((product) => [product.id, product]));
    const onlineById = new Map(onlineProducts.map((product) => [product.productId, product]));
    const orderItems = productIds.map((productId) => {
      const product = productById.get(productId);
      const onlineProduct = onlineById.get(productId);
      const quantity = quantities.get(productId) || 0;
      if (!product || !onlineProduct || !product.isOnlineVisible || !onlineProduct.isVisible) {
        throw new BadRequestException('One or more products are not available in this store');
      }
      if (!product.isOnlinePurchasable || !onlineProduct.isPurchasable) {
        throw new BadRequestException(`${product.name} is not available for online purchase`);
      }
      if (product.isPrescriptionRequired) {
        throw new BadRequestException(`${product.name} requires prescription verification and cannot be purchased online yet`);
      }
      if (Number(product.stockQty) < quantity) {
        throw new BadRequestException(`Insufficient stock for ${product.name}`);
      }
      return {
        productId: product.id,
        quantity,
        unitPrice: Number(onlineProduct.onlinePrice ?? product.sellingPrice),
      };
    });

    const deliveryMode = dto.deliveryMode || 'pickup';
    const deliveryZone = deliveryMode === 'delivery'
      ? (config.deliveryZones || []).find((zone: any) => zone.name === dto.deliveryZone || zone.id === dto.deliveryZone)
      : undefined;
    if (deliveryMode === 'delivery' && (!deliveryZone || !dto.deliveryAddress)) {
      throw new BadRequestException('Choose a valid delivery zone and provide a delivery address');
    }
    const requestedPaymentMethod = dto.paymentMethod || 'paystack';
    // Card and transfer go through Monnify when it is configured (so funds can
    // settle to the merchant's sub-account); otherwise Paystack handles both.
    const monnifyReady = await this.paymentService.isMonnifyConfigured();
    let paymentMethod =
      requestedPaymentMethod === 'card' ? 'monnify_card'
      : requestedPaymentMethod === 'transfer' ? 'monnify_transfer'
      : requestedPaymentMethod === 'cod' ? 'cash_on_delivery'
      : requestedPaymentMethod;
    const enabledMethods = (config.paymentMethods || ['paystack'])
      .map((method: any) => String(method));
    const aliasEnabled =
      (paymentMethod === 'monnify_card' && enabledMethods.includes('card')) ||
      (paymentMethod === 'monnify_transfer' && enabledMethods.includes('transfer')) ||
      (paymentMethod === 'cash_on_delivery' && enabledMethods.includes('cod')) ||
      (paymentMethod === 'paystack' && enabledMethods.includes('card'));
    if (!enabledMethods.includes(paymentMethod) && !aliasEnabled) {
      throw new BadRequestException('The selected payment method is not enabled for this store');
    }
    if (!monnifyReady && (paymentMethod === 'monnify_card' || paymentMethod === 'monnify_transfer')) {
      paymentMethod = 'paystack';
    }
    const deliveryFee = deliveryZone ? Number(deliveryZone.fee || 0) : 0;
    if (!Number.isFinite(deliveryFee) || deliveryFee < 0) {
      throw new BadRequestException('The configured delivery fee is invalid');
    }

    const order = await this.ordersService.create({
      customerName: dto.customerName,
      channel: 'Online Store',
      items: orderItems,
      deliveryFee,
      currency: config.currency || 'NGN',
      status: 'pending',
      paymentStatus: 'unpaid',
      paymentMethod,
      notes: JSON.stringify({
        customerEmail: dto.customerEmail,
        customerPhone: dto.customerPhone,
        deliveryMode,
        deliveryZone: deliveryZone?.name,
        deliveryAddress: dto.deliveryAddress,
      }),
    }, tenant.id, branch.id, undefined, { trustedPrices: true });

    if (paymentMethod === 'cash_on_delivery') {
      await this.ordersService.update(order.id, { paymentStatus: 'unpaid', paymentMethod: 'cod' }, tenant.id);
      return { ...order, paymentStatus: 'cod', orderNumber: order.orderNumber };
    }

    const frontendUrl = this.appConfig.get<string>('FRONTEND_URL') ||
      this.appConfig.get<string>('PRODUCTION_FRONTEND_URL') ||
      (this.appConfig.get('NODE_ENV') === 'production' ? '' : 'http://localhost:3000');
    if (!frontendUrl) {
      throw new ServiceUnavailableException({
        message: 'The order was saved but the payment return URL is not configured',
        orderId: order.id,
      });
    }
    const callbackUrl = new URL(`/store/${encodeURIComponent(tenant.slug)}`, frontendUrl);
    callbackUrl.searchParams.set('orderId', order.id);
    try {
      const isMonnify = paymentMethod === 'monnify_card' || paymentMethod === 'monnify_transfer';
      const paymentParams: any = {
        email: dto.customerEmail,
        amount: Number(order.total),
        currency: config.currency || 'NGN',
        callbackUrl: callbackUrl.toString(),
        reference: `KONT-${order.id}`,
        metadata: {
          orderId: order.id,
          tenantId: tenant.id,
          customerName: dto.customerName,
          description: `Order ${order.orderNumber}`,
        },
      };
      if (isMonnify) {
        paymentParams.paymentMethods =
          paymentMethod === 'monnify_card' ? ['CARD'] : ['ACCOUNT_TRANSFER'];
      }
      const payment = isMonnify
        ? await this.paymentService.initializeTransactionForProvider('monnify', paymentParams)
        : await this.paymentService.initializeTransactionForProvider('paystack', paymentParams);
      await this.ordersService.update(order.id, { paymentReference: payment.reference }, tenant.id);
      return { ...order, payment };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Payment provider request failed';
      // Don't leave an unpayable order behind: cancel it so it never shows up
      // as pending work for the merchant.
      await this.ordersService.setStatus(order.id, 'cancelled', tenant.id).catch(() => undefined);
      throw new ServiceUnavailableException({
        message: `We couldn't start the payment, so your order was not placed. Please try again. (${message})`,
        orderId: order.id,
      });
    }
  }

  /** Customer-facing order tracking. The order id is an unguessable UUID shared only with the buyer. */
  async getPublicOrderStatus(tenantSlug: string, orderId: string): Promise<any> {
    const tenant = await this.resolveTenantBySlug(tenantSlug);
    const order = await this.ordersService.findOne(orderId, tenant.id);
    if (order.channel !== 'Online Store') throw new NotFoundException('Order not found');
    let details: any = {};
    try { details = JSON.parse(order.notes || '{}'); } catch { details = {}; }
    return {
      id: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      paymentStatus: order.paymentStatus,
      paymentMethod: order.paymentMethod,
      currency: order.currency || 'NGN',
      subtotal: Number(order.subtotal || 0),
      deliveryFee: Number(order.deliveryFee || 0),
      tax: Number(order.tax || 0),
      total: Number(order.total || 0),
      createdAt: order.createdAt,
      updatedAt: order.updatedAt,
      customerName: order.customerName,
      deliveryMode: details.deliveryMode || null,
      deliveryZone: details.deliveryZone || null,
      items: (order.items || []).map((i: any) => ({
        productId: i.productId, productName: i.productName, quantity: Number(i.quantity || 0),
        unitPrice: Number(i.unitPrice || 0), total: Number(i.total || 0),
      })),
    };
  }

  async verifyPublicOrderPayment(tenantSlug: string, orderId: string): Promise<any> {
    const tenant = await this.resolveTenantBySlug(tenantSlug);
    const order = await this.ordersService.findOne(orderId, tenant.id);
    const config = await this.getConfig(tenant.id);
    if (!order.paymentReference) throw new BadRequestException('This order has no initialized online payment');
    if (order.paymentStatus === 'paid') return { paymentStatus: 'paid', orderId: order.id };

    const provider = order.paymentMethod === 'monnify_card' || order.paymentMethod === 'monnify_transfer'
      ? 'monnify'
      : 'paystack';
    const result = await this.paymentService.verifyTransactionForProvider(provider, order.paymentReference);
    if (result.status === 'success') {
      if (result.reference !== order.paymentReference) {
        throw new BadRequestException('The verified payment does not match this order');
      }
      await this.ordersService.confirmGatewayPayment({
        reference: result.reference,
        amount: Number(result.amount),
        currency: String(result.currency || config.currency || 'NGN'),
        provider,
      });
    }
    return { paymentStatus: result.status, orderId: order.id, provider: result.provider };
  }

  /**
   * Accept zones as objects (or a nested list from older clients) and keep only
   * well-formed ones: a name and a non-negative fee.
   */
  normalizeZones(input: any): { id: string; name: string; fee: number; eta?: string }[] {
    const flat = (Array.isArray(input) ? input : []).flat(3);
    const seen = new Set<string>();
    const zones: { id: string; name: string; fee: number; eta?: string }[] = [];
    for (const zone of flat) {
      if (!zone || typeof zone !== 'object') continue;
      const name = String(zone.name || zone.zone || '').trim();
      const fee = Number(zone.fee ?? zone.price ?? 0);
      if (!name) continue;
      if (!Number.isFinite(fee) || fee < 0) throw new BadRequestException(`Delivery fee for ${name} is invalid`);
      const id = String(zone.id || name.toLowerCase().replace(/[^a-z0-9]+/g, '-')).slice(0, 80);
      if (seen.has(id)) continue;
      seen.add(id);
      zones.push({ id, name, fee: Math.round(fee * 100) / 100, ...(zone.eta ? { eta: String(zone.eta) } : {}) });
    }
    return zones;
  }

  private normalizeDomain(value: string): string {
    let domain = String(value || '').trim().toLowerCase();
    try {
      if (/^https?:\/\//i.test(domain)) domain = new URL(domain).hostname;
    } catch {}
    return domain
      .replace(/\/.*$/, '')
      .replace(/:\d+$/, '')
      .replace(/^www\./, '')
      .replace(/\.$/, '');
  }

  private async getFulfilmentBranch(tenantId: string, config: OnlineStoreConfig): Promise<Branch> {
    const branch = config.fulfilmentBranchId
      ? await this.branchRepo.findOne({ where: { id: config.fulfilmentBranchId, tenantId, active: true } })
      : await this.branchRepo.findOne({
          where: [{ tenantId, active: true, fulfilmentOutlet: true }, { tenantId, active: true, isPrimary: true }],
          order: { fulfilmentOutlet: 'DESC' },
        });
    if (!branch) throw new BadRequestException('Configure an active fulfilment outlet before opening the online store');
    return branch;
  }

  async findOne(id: string, tenantId?: string): Promise<any> {
    const onlineProduct = await this.onlineProductRepo.findOne({ where: { id, tenantId } as any });
    if (!onlineProduct) throw new NotFoundException(`Online product ${id} not found`);
    return onlineProduct;
  }

  async update(id: string, dto: any, tenantId?: string): Promise<OnlineProduct> {
    const onlineProduct = await this.onlineProductRepo.findOne({ where: { id, tenantId } as any });
    if (!onlineProduct) throw new NotFoundException(`Online product ${id} not found`);
    Object.assign(onlineProduct, dto);
    return this.onlineProductRepo.save(onlineProduct);
  }

  async remove(id: string, tenantId?: string): Promise<void> {
    const onlineProduct = await this.onlineProductRepo.findOne({ where: { id, tenantId } as any });
    if (!onlineProduct) throw new NotFoundException(`Online product ${id} not found`);
    await this.onlineProductRepo.remove(onlineProduct);
  }
}
