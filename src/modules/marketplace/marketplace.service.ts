import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { MarketplaceIntegration, MarketplaceOrder } from './entities';
import {
  ConnectMarketplaceDto, SyncMarketplaceDto, MapProductsDto, MarketplaceQueryDto,
} from './marketplace.dto';

@Injectable()
export class MarketplaceService {
  constructor(
    @InjectRepository(MarketplaceIntegration) private integrationRepo: Repository<MarketplaceIntegration>,
    @InjectRepository(MarketplaceOrder) private orderRepo: Repository<MarketplaceOrder>,
  ) {}

  async findAll(query: MarketplaceQueryDto = {}, tenantId?: string): Promise<any> {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 20;

    const qb = this.integrationRepo.createQueryBuilder('mi').where('mi.tenantId = :tenantId', { tenantId });
    if (query.platform) qb.andWhere('mi.platform = :platform', { platform: query.platform });
    if (query.status) qb.andWhere('mi.status = :status', { status: query.status });

    const [items, total] = await qb
      .orderBy('mi.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return { items, total, page, limit, totalPages: Math.ceil(total / limit) || 1 };
  }

  async findOne(id: string, tenantId?: string): Promise<any> {
    const integration = await this.integrationRepo.findOne({ where: { id, tenantId } as any });
    if (!integration) throw new NotFoundException(`Marketplace integration ${id} not found`);
    const orderCount = await this.orderRepo.count({ where: { integrationId: id } });
    return { ...integration, orderCount };
  }

  async connect(dto: ConnectMarketplaceDto, tenantId?: string, branchId?: string): Promise<any> {
    if (!tenantId) throw new BadRequestException('Tenant context is required');

    const existing = await this.integrationRepo.findOne({
      where: { tenantId, platform: dto.platform } as any,
    });

    if (existing) {
      existing.apiKey = dto.apiKey ?? existing.apiKey;
      existing.apiSecret = dto.apiSecret ?? existing.apiSecret;
      existing.settings = { ...(existing.settings || {}), ...(dto.settings || {}) };
      existing.status = 'active';
      existing.lastSyncAt = new Date();
      return { record: await this.integrationRepo.save(existing) };
    }

    const integration = this.integrationRepo.create({
      id: uuidv4(),
      tenantId,
      branchId,
      platform: dto.platform,
      apiKey: dto.apiKey,
      apiSecret: dto.apiSecret,
      settings: dto.settings || {},
      status: 'active',
      lastSyncAt: new Date(),
    });

    return { record: await this.integrationRepo.save(integration) };
  }

  async sync(id: string, dto: SyncMarketplaceDto = {}, tenantId?: string): Promise<any> {
    const integration = await this.integrationRepo.findOne({ where: { id, tenantId } as any });
    if (!integration) throw new NotFoundException(`Marketplace integration ${id} not found`);
    if (integration.status !== 'active') {
      throw new BadRequestException('Cannot sync an inactive integration');
    }

    let persisted = 0;
    if (Array.isArray(dto.orders)) {
      for (const order of dto.orders) {
        await this.orderRepo.save(
          this.orderRepo.create({
            id: uuidv4(),
            tenantId: integration.tenantId,
            integrationId: integration.id,
            platformOrderId: order.platformOrderId || order.id,
            buyerName: order.buyerName || order.customer,
            total: Number(order.total || 0),
            status: order.status || 'pending',
            items: order.items || [],
            placedAt: order.placedAt ? new Date(order.placedAt) : new Date(),
          }),
        );
        persisted += 1;
      }
    }

    if (dto.settings) {
      integration.settings = { ...(integration.settings || {}), ...dto.settings };
    }
    integration.lastSyncAt = new Date();
    await this.integrationRepo.save(integration);

    return {
      record: integration,
      syncedAt: integration.lastSyncAt,
      ordersPersisted: persisted,
      message: persisted ? `Synced ${persisted} order(s)` : 'Sync completed',
    };
  }

  async disconnect(id: string, tenantId?: string): Promise<any> {
    const integration = await this.integrationRepo.findOne({ where: { id, tenantId } as any });
    if (!integration) throw new NotFoundException(`Marketplace integration ${id} not found`);

    integration.status = 'inactive';
    await this.integrationRepo.save(integration);

    return { record: integration };
  }

  async mapProducts(id: string, dto: MapProductsDto, tenantId?: string): Promise<any> {
    const integration = await this.integrationRepo.findOne({ where: { id, tenantId } as any });
    if (!integration) throw new NotFoundException(`Marketplace integration ${id} not found`);

    const mappings = (dto.mappings || []).map((m) => ({
      productId: m.productId,
      platformProductId: m.platformProductId,
      markup: m.markup ?? 0,
    }));

    integration.settings = { ...(integration.settings || {}), productMappings: mappings };
    await this.integrationRepo.save(integration);

    return { record: integration, mapped: mappings.length };
  }

  async listOrders(id: string, tenantId?: string): Promise<any> {
    const integration = await this.integrationRepo.findOne({ where: { id, tenantId } as any });
    if (!integration) throw new NotFoundException(`Marketplace integration ${id} not found`);

    return this.orderRepo.find({
      where: { integrationId: id },
      order: { createdAt: 'DESC' },
      take: 100,
    });
  }

  async create(dto: any, tenantId?: string, branchId?: string): Promise<any> {
    return this.connect(
      { platform: dto.platform || 'unknown', apiKey: dto.apiKey, apiSecret: dto.apiSecret, settings: dto.settings },
      tenantId,
      branchId,
    );
  }

  async update(id: string, dto: any, tenantId?: string): Promise<MarketplaceIntegration> {
    const integration = await this.integrationRepo.findOne({ where: { id, tenantId } as any });
    if (!integration) throw new NotFoundException(`Marketplace integration ${id} not found`);
    Object.assign(integration, dto);
    return this.integrationRepo.save(integration);
  }

  async remove(id: string, tenantId?: string): Promise<void> {
    const integration = await this.integrationRepo.findOne({ where: { id, tenantId } as any });
    if (!integration) throw new NotFoundException(`Marketplace integration ${id} not found`);
    await this.integrationRepo.remove(integration);
  }
}
