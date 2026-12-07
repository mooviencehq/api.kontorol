import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { OnlineStoreConfig, OnlineProduct } from './entities';
import { Product } from '../product/entities/product.entity';
import { Tenant } from '../../tenant/entities/tenant.entity';
import {
  OnlineStoreConfigDto, PublishProductDto, UnpublishProductDto, DeliveryZonesDto, OnlineProductsQueryDto,
} from './online-store.dto';

@Injectable()
export class OnlineStoreService {
  constructor(
    @InjectRepository(OnlineStoreConfig) private configRepo: Repository<OnlineStoreConfig>,
    @InjectRepository(OnlineProduct) private onlineProductRepo: Repository<OnlineProduct>,
    @InjectRepository(Product) private productRepo: Repository<Product>,
    @InjectRepository(Tenant) private tenantRepo: Repository<Tenant>,
  ) {}

  async getConfig(tenantId?: string, branchId?: string): Promise<OnlineStoreConfig> {
    if (!tenantId) throw new BadRequestException('Tenant context is required');

    let config = await this.configRepo.findOne({ where: { tenantId, ...(branchId ? { branchId } : {}) } as any });
    if (!config) {
      config = this.configRepo.create({
        id: uuidv4(),
        tenantId,
        branchId,
        storeName: 'Online Store',
        currency: 'NGN',
        deliveryZones: [],
        paymentMethods: ['card', 'transfer', 'cod'],
        status: 'active',
      });
      config = await this.configRepo.save(config);
    }
    return config;
  }

  async updateConfig(dto: OnlineStoreConfigDto, tenantId?: string, branchId?: string): Promise<OnlineStoreConfig> {
    const config = await this.getConfig(tenantId, branchId);
    Object.assign(config, dto);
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

  async setDeliveryZones(dto: DeliveryZonesDto, tenantId?: string, branchId?: string): Promise<OnlineStoreConfig> {
    const config = await this.getConfig(tenantId, branchId);
    config.deliveryZones = dto.zones;
    return this.configRepo.save(config);
  }

  async resolveTenantBySlug(slug: string): Promise<Tenant> {
    const tenant = await this.tenantRepo.findOne({ where: { slug } as any });
    if (!tenant) throw new NotFoundException(`Tenant ${slug} not found`);
    return tenant;
  }

  async getPublicConfig(tenantSlug: string): Promise<any> {
    const tenant = await this.resolveTenantBySlug(tenantSlug);
    return this.getConfig(tenant.id);
  }

  async listPublicProducts(tenantSlug: string, query: OnlineProductsQueryDto = {}): Promise<any> {
    const tenant = await this.resolveTenantBySlug(tenantSlug);
    const result = await this.listOnlineProducts({ ...query, visibleOnly: true }, tenant.id);
    return result;
  }

  async createPublicOrder(tenantSlug: string, dto: any): Promise<any> {
    const tenant = await this.resolveTenantBySlug(tenantSlug);
    // Reuse order service? For now record as online store product purchase by creating an order via pos/orders is complex.
    // Return a simple acknowledgement referencing tenant.
    return { tenantId: tenant.id, status: 'received', ...dto };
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
