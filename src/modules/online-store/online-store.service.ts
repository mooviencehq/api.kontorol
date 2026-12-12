import { Injectable, NotFoundException, BadRequestException, ServiceUnavailableException } from '@nestjs/common';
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
    for (const [key, value] of Object.entries(dto)) {
      if (value !== undefined) (config as any)[key] = value;
    }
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
    config.deliveryZones = dto.zones;
    return this.configRepo.save(config);
  }

  async resolveTenantBySlug(slug: string): Promise<Tenant> {
    const tenant = await this.tenantRepo.findOne({ where: { slug } as any });
    if (tenant) return tenant;

    const normalized = this.normalizeDomain(slug);
    const directTenant = normalized
      ? await this.tenantRepo.findOne({ where: { slug: normalized } as any })
      : null;
    if (directTenant) return directTenant;

    const subdomain = normalized.endsWith('.app.kontorol.com')
      ? normalized.replace(/\.app\.kontorol\.com$/, '')
      : normalized.split('.')[0];
    const subdomainTenant = subdomain
      ? await this.tenantRepo.findOne({ where: { slug: subdomain } as any })
      : null;
    if (subdomainTenant) return subdomainTenant;

    const allConfigs = await this.configRepo.createQueryBuilder('config')
      .select(['config.id', 'config.tenantId', 'config.domain'])
      .getMany();
    const matchingConfig = allConfigs.find((item) =>
      item.domain && this.normalizeDomain(item.domain) === normalized,
    );
    if (matchingConfig?.tenantId) {
      const domainTenant = await this.tenantRepo.findOne({ where: { id: matchingConfig.tenantId } as any });
      if (domainTenant) return domainTenant;
    }
    throw new NotFoundException(`Tenant ${slug} not found`);
  }

  async getPublicConfig(tenantSlug: string): Promise<any> {
    const tenant = await this.resolveTenantBySlug(tenantSlug);
    const config = await this.getConfig(tenant.id);
    return {
      ...config,
      cms: {
        layout: 'editorial',
        announcement: '',
        featuredLabel: 'Featured',
        sections: ['hero', 'featured', 'catalog', 'newsletter'],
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
    const paymentMethod =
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
    }, tenant.id, branch.id);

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
      throw new ServiceUnavailableException({
        message: `Order ${order.orderNumber} was saved but payment setup failed: ${message}`,
        orderId: order.id,
      });
    }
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
    const result = provider === 'monnify'
      ? await this.paymentService.monnifyVerifyTransaction(order.paymentReference)
      : await this.paymentService.verifyTransaction(order.paymentReference);
    if (result.status === 'success') {
      const expectedCurrency = String(config.currency || 'NGN').toUpperCase();
      if (result.reference !== order.paymentReference ||
          Number(result.amount).toFixed(2) !== Number(order.total).toFixed(2) ||
          String(result.currency).toUpperCase() !== expectedCurrency) {
        throw new BadRequestException('The verified payment amount or currency does not match this order');
      }
      await this.ordersService.update(order.id, { paymentStatus: 'paid' }, tenant.id);
    }
    return { paymentStatus: result.status, orderId: order.id, provider: result.provider };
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
