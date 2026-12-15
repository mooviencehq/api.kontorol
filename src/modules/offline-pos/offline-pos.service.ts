import { computeTotals, resolveTaxRate } from '../../common/pricing';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash } from 'crypto';
import { DataSource, Repository } from 'typeorm';
import { Branch, Tenant } from '../../tenant/entities/tenant.entity';
import { Product } from '../product/entities/product.entity';
import { StockTransaction } from '../product/entities/stock-transaction.entity';
import { Sale, SaleItem } from '../pos/entities';
import { OfflinePosSyncDto } from './offline-pos.dto';
import { OfflinePosSync } from './offline-pos-sync.entity';
import { v4 as uuidv4 } from 'uuid';

interface OfflineUser {
  userId: string;
  tenantId?: string;
  branchId?: string;
}

@Injectable()
export class OfflinePosService {
  constructor(
    @InjectRepository(Branch) private readonly branchRepo: Repository<Branch>,
    @InjectRepository(Tenant) private readonly tenantRepo: Repository<Tenant>,
    @InjectRepository(Product) private readonly productRepo: Repository<Product>,
    @InjectRepository(OfflinePosSync) private readonly syncRepo: Repository<OfflinePosSync>,
    private readonly dataSource: DataSource,
  ) {}

  async catalog(tenantId: string | undefined, requestedBranchId: string, user: OfflineUser) {
    const branchId = await this.validateOutlet(tenantId, requestedBranchId, user.branchId);
    const [branch, tenant, products] = await Promise.all([
      this.branchRepo.findOne({ where: { id: branchId, tenantId, active: true } }),
      this.tenantRepo.findOne({ where: { id: tenantId } }),
      this.productRepo.find({ where: { tenantId } as any }),
    ]);

    if (!branch) throw new NotFoundException('Outlet not found or inactive');

    const byId = new Map<string, Product>();
    for (const product of products) {
      if (product.branchId && product.branchId !== branchId) continue;
      const current = byId.get(product.id);
      if (!current || product.branchId === branchId) byId.set(product.id, product);
    }

    const taxRate = await resolveTaxRate(this.dataSource.manager, tenantId!, branchId);
    return {
      outlet: { id: branch.id, name: branch.name },
      currency: tenant?.currency || 'NGN',
      taxRate,
      products: [...byId.values()].map((product) => ({
        id: product.id,
        sku: product.sku,
        barcode: product.barcode,
        name: product.name,
        sellingPrice: Number(product.sellingPrice || 0),
        stockQty: Number(product.stockQty || 0),
        branchId: product.branchId,
        updatedAt: product.updatedAt,
      })),
      generatedAt: new Date().toISOString(),
    };
  }

  async sync(dto: OfflinePosSyncDto, user: OfflineUser) {
    if (!user.tenantId) throw new BadRequestException('Tenant context is required');
    if (dto.paymentMethod !== 'cash') {
      throw new BadRequestException('Offline POS sync only accepts cash sales');
    }
    if (dto.cashierId && dto.cashierId !== user.userId) {
      throw new ForbiddenException('Log in as the cashier who recorded this offline sale to sync it');
    }

    const items = dto.items
      .map((item) => ({
        productId: item.productId,
        quantity: Number(item.quantity),
        unitPrice: this.round(Number(item.unitPrice)),
      }))
      .sort((a, b) => a.productId.localeCompare(b.productId));
    const payloadHash = createHash('sha256')
      .update(JSON.stringify({ branchId: dto.branchId, paymentMethod: dto.paymentMethod, items, discount: Number(dto.discount || 0) }))
      .digest('hex');
    const existing = await this.syncRepo.findOne({
      where: { tenantId: user.tenantId, idempotencyKey: dto.idempotencyKey },
    });
    if (existing) return this.replayOrReject(existing, payloadHash);

    const branchId = await this.validateOutlet(user.tenantId, dto.branchId, user.branchId);
    const saleId = uuidv4();

    try {
      return await this.dataSource.transaction(async (manager) => {
        const branch = await manager.findOne(Branch, {
          where: { id: branchId, tenantId: user.tenantId, active: true },
        });
        if (!branch) throw new NotFoundException('Outlet not found or inactive');

        const products = await manager
          .createQueryBuilder(Product, 'product')
          .setLock('pessimistic_write')
          .where('product.tenantId = :tenantId', { tenantId: user.tenantId })
          .getMany();
        const available = new Map<string, Product>();
        for (const product of products) {
          if (product.branchId && product.branchId !== branchId) continue;
          const current = available.get(product.id);
          if (!current || product.branchId === branchId) available.set(product.id, product);
        }

        const quantities = new Map<string, number>();
        const lines = items.map((item) => {
          const product = available.get(item.productId);
          if (!product) {
            throw new ConflictException(`Product ${item.productId} is no longer available at this outlet`);
          }
          const currentPrice = this.round(Number(product.sellingPrice || 0));
          if (currentPrice !== item.unitPrice) {
            throw new ConflictException(
              `Price changed for ${product.name}; current price is ${currentPrice}`,
            );
          }
          quantities.set(item.productId, (quantities.get(item.productId) || 0) + item.quantity);
          return {
            product,
            quantity: item.quantity,
            unitPrice: currentPrice,
            total: this.round(currentPrice * item.quantity),
          };
        });

        for (const [productId, quantity] of quantities) {
          const product = available.get(productId)!;
          if (product.stockQty < quantity) {
            throw new ConflictException(
              `Insufficient stock for ${product.name}; available ${product.stockQty}, requested ${quantity}`,
            );
          }
        }

        const taxRate = await resolveTaxRate(manager, user.tenantId!, branchId);
        const totals = computeTotals(lines.map((line) => line.total), dto.discount, taxRate);
        const subtotal = totals.subtotal;
        const sale = manager.create(Sale, {
          id: saleId,
          tenantId: user.tenantId,
          branchId,
          receiptNumber: `OFF-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${saleId.slice(0, 8).toUpperCase()}`,
          subtotal,
          tax: totals.tax,
          discount: totals.discount,
          total: totals.total,
          paymentMethod: 'cash',
          status: 'completed',
          cashierId: dto.cashierId || user.userId,
          notes: `Recorded offline at ${dto.createdAt || 'unknown time'}`,
        });
        await manager.save(sale);

        const saleItems = lines.map((line) => manager.create(SaleItem, {
          id: uuidv4(),
          tenantId: user.tenantId,
          branchId,
          saleId,
          productId: line.product.id,
          productName: line.product.name,
          sku: line.product.sku,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          discount: 0,
          total: line.total,
          status: 'active',
        }));
        await manager.save(saleItems);

        for (const [productId, quantity] of quantities) {
          const product = available.get(productId)!;
          product.stockQty -= quantity;
          await manager.save(product);
          await manager.save(manager.create(StockTransaction, {
            id: uuidv4(),
            tenantId: user.tenantId,
            productId,
            branchId,
            type: 'stock_out',
            quantity,
            sellingPrice: product.sellingPrice,
            saleId,
            userId: user.userId,
            reference: 'offline-pos-sale',
          }));
        }

        const result = { ...sale, items: saleItems };
        await manager.save(manager.create(OfflinePosSync, {
          id: uuidv4(),
          tenantId: user.tenantId,
          idempotencyKey: dto.idempotencyKey,
          payloadHash,
          saleId,
          response: result,
        }));
        return result;
      });
    } catch (error) {
      if (this.isUniqueViolation(error)) {
        const duplicate = await this.syncRepo.findOne({
          where: { tenantId: user.tenantId, idempotencyKey: dto.idempotencyKey },
        });
        if (duplicate) return this.replayOrReject(duplicate, payloadHash);
      }
      throw error;
    }
  }

  private async validateOutlet(tenantId: string | undefined, branchId: string, userBranchId?: string) {
    if (!tenantId) throw new BadRequestException('Tenant context is required');
    if (!branchId) throw new BadRequestException('Outlet is required');
    if (userBranchId && userBranchId !== branchId) {
      throw new ForbiddenException('You can only sync sales for your assigned outlet');
    }
    const branch = await this.branchRepo.findOne({ where: { id: branchId, tenantId, active: true } });
    if (!branch) throw new NotFoundException('Outlet not found or inactive');
    return branch.id;
  }

  private replayOrReject(record: OfflinePosSync, payloadHash: string) {
    if (record.payloadHash !== payloadHash) {
      throw new ConflictException('Idempotency key was already used for a different sale');
    }
    return record.response;
  }

  private isUniqueViolation(error: any) {
    return error?.code === '23505' || error?.driverError?.code === '23505';
  }

  private round(value: number) {
    return Math.round((Number(value) || 0) * 100) / 100;
  }
}
