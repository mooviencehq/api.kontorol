import {
  Injectable, NotFoundException, BadRequestException, ConflictException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { PurchaseOrder, PurchaseItem } from './entities';
import { Product } from '../product/entities/product.entity';
import { StockTransaction } from '../product/entities/stock-transaction.entity';
import { Supplier } from '../suppliers/entities';
import { MissedSalesService } from '../missed-sales/missed-sales.service';
import {
  CreatePurchasesDto, UpdatePurchasesDto, ReceivePurchaseDto, PurchasesQueryDto,
} from './purchases.dto';

const RECEIVED_STATUSES = ['received', 'partially_received'];

@Injectable()
export class PurchasesService {
  constructor(
    @InjectRepository(PurchaseOrder) private poRepo: Repository<PurchaseOrder>,
    @InjectRepository(PurchaseItem) private itemRepo: Repository<PurchaseItem>,
    @InjectRepository(Product) private productRepo: Repository<Product>,
    @InjectRepository(Supplier) private supplierRepo: Repository<Supplier>,
    private dataSource: DataSource,
    private readonly missedSalesService: MissedSalesService,
  ) {}

  async create(dto: CreatePurchasesDto, tenantId?: string, branchId?: string, userId?: string): Promise<any> {
    if (!tenantId) throw new BadRequestException('Tenant context is required');

    const items = dto.items || [];
    let lines: { productId?: string; productName?: string; sku?: string; quantity: number; unitCost: number; total: number }[] = [];

    if (items.length) {
      const products = await this.productRepo.find({
        where: { tenantId, id: In(items.map((i) => i.productId)) } as any,
      });
      const byId = new Map(products.map((p) => [p.id, p]));
      lines = items.map((item) => {
        const product = byId.get(item.productId);
        if (!product) throw new NotFoundException(`Product ${item.productId} not found`);
        const unitCost = Number(item.unitCost ?? product.costPrice ?? 0);
        return {
          productId: product.id,
          productName: product.name || item.productName,
          sku: product.sku || item.sku,
          quantity: item.quantity,
          unitCost,
          total: this.round(unitCost * item.quantity),
        };
      });
    }

    const subtotal = lines.length ? this.round(lines.reduce((s, l) => s + l.total, 0)) : Number(dto.subtotal || 0);
    const tax = Number(dto.tax || 0);
    const poId = uuidv4();

    const po = this.poRepo.create({
      id: poId,
      tenantId,
      branchId,
      poNumber: dto.poNumber || (await this.nextPoNumber(tenantId)),
      supplierId: dto.supplierId,
      supplierName: dto.supplierName,
      subtotal,
      tax,
      total: this.round(subtotal + tax),
      status: dto.status || 'draft',
      expectedDate: dto.expectedDate ? new Date(dto.expectedDate) : undefined,
      notes: dto.notes,
      createdBy: dto.createdBy || userId,
    });

    await this.dataSource.transaction(async (manager) => {
      await manager.save(po);
      if (lines.length) {
        await manager.save(
          lines.map((l) =>
            manager.create(PurchaseItem, {
              id: uuidv4(),
              tenantId,
              branchId,
              purchaseOrderId: poId,
              productId: l.productId,
              productName: l.productName,
              sku: l.sku,
              quantity: l.quantity,
              unitCost: l.unitCost,
              receivedQty: 0,
              total: l.total,
              status: 'active',
            }),
          ),
        );
      }
    });

    return this.findOne(poId, tenantId);
  }

  async findAll(query: PurchasesQueryDto = {}, tenantId?: string): Promise<any> {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 20;

    const qb = this.poRepo.createQueryBuilder('po').where('po.tenantId = :tenantId', { tenantId });
    if (query.status) qb.andWhere('po.status = :status', { status: query.status });
    if (query.supplierId) qb.andWhere('po.supplierId = :supplierId', { supplierId: query.supplierId });
    if (query.search) {
      qb.andWhere('(po.poNumber ILIKE :search OR po.supplierName ILIKE :search)', { search: `%${query.search}%` });
    }

    const [items, total] = await qb
      .orderBy('po.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return { items, total, page, limit, totalPages: Math.ceil(total / limit) || 1 };
  }

  async findOne(id: string, tenantId?: string): Promise<any> {
    const po = await this.findOrFail(id, tenantId);
    const items = await this.itemRepo.find({ where: { purchaseOrderId: id } });
    return { ...po, items };
  }

  async update(id: string, dto: UpdatePurchasesDto, tenantId?: string): Promise<PurchaseOrder> {
    const po = await this.findOrFail(id, tenantId);
    if (RECEIVED_STATUSES.includes(po.status)) {
      throw new ConflictException('Cannot edit a received purchase order');
    }
    if (po.status === 'cancelled') throw new ConflictException('Cannot edit a cancelled purchase order');

    const editable = ['poNumber', 'supplierId', 'supplierName', 'tax', 'notes'];
    for (const key of editable) {
      if ((dto as any)[key] !== undefined) (po as any)[key] = (dto as any)[key];
    }
    if (dto.expectedDate !== undefined) po.expectedDate = new Date(dto.expectedDate);
    if (dto.tax !== undefined) po.total = this.round(Number(po.subtotal || 0) + Number(po.tax || 0));

    return this.poRepo.save(po);
  }

  async remove(id: string, tenantId?: string): Promise<void> {
    const po = await this.findOrFail(id, tenantId);
    if (RECEIVED_STATUSES.includes(po.status)) {
      throw new ConflictException('Cannot delete a received purchase order');
    }
    await this.dataSource.transaction(async (manager) => {
      await manager.delete(PurchaseItem, { purchaseOrderId: id });
      await manager.remove(PurchaseOrder, po);
    });
  }

  async approve(id: string, _dto: any = {}, tenantId?: string): Promise<any> {
    const po = await this.findOrFail(id, tenantId);
    if (po.status !== 'draft' && po.status !== 'pending') {
      throw new ConflictException(`Only draft purchase orders can be approved (current: ${po.status})`);
    }
    po.status = 'approved';
    return { record: await this.poRepo.save(po) };
  }

  async receive(id: string, dto: ReceivePurchaseDto, tenantId?: string, userId?: string): Promise<any> {
    const po = await this.findOrFail(id, tenantId);
    if (po.status === 'cancelled') throw new ConflictException('Cannot receive a cancelled purchase order');
    if (po.status === 'received') throw new ConflictException('Purchase order already fully received');

    const items = await this.itemRepo.find({ where: { purchaseOrderId: id } });
    if (!items.length) throw new BadRequestException('Purchase order has no items to receive');

    const receipts = dto.items?.length
      ? dto.items
      : items
          .filter((i) => Number(i.receivedQty || 0) < Number(i.quantity || 0))
          .map((i) => ({
            purchaseItemId: i.id,
            productId: i.productId,
            quantity: Number(i.quantity || 0) - Number(i.receivedQty || 0),
            unitCost: Number(i.unitCost || 0),
          }));

    if (!receipts.length) throw new ConflictException('Nothing left to receive');

    let receivedValue = 0;
    const receivedLines: { productId?: string; quantity: number; unitCost: number }[] = [];

    await this.dataSource.transaction(async (manager) => {
      for (const receipt of receipts) {
        const item = receipt.purchaseItemId
          ? items.find((i) => i.id === receipt.purchaseItemId)
          : items.find((i) => i.productId && i.productId === receipt.productId);

        if (!item) throw new NotFoundException(`Purchase item not found for product ${receipt.productId}`);

        const outstanding = Number(item.quantity || 0) - Number(item.receivedQty || 0);
        if (receipt.quantity > outstanding) {
          throw new BadRequestException(
            `Cannot receive ${receipt.quantity} of ${item.productName}; only ${outstanding} outstanding`,
          );
        }

        item.receivedQty = Number(item.receivedQty || 0) + receipt.quantity;
        await manager.save(item);

        const unitCost = Number(receipt.unitCost ?? item.unitCost ?? 0);
        receivedValue += unitCost * receipt.quantity;
        receivedLines.push({ productId: item.productId, quantity: receipt.quantity, unitCost });

        if (item.productId) {
          const product = await manager.findOne(Product, { where: { id: item.productId } });
          if (product) {
            product.stockQty += receipt.quantity;
            if (unitCost > 0) product.costPrice = unitCost;
            await manager.save(product);

            await manager.save(
              manager.create(StockTransaction, {
                id: uuidv4(),
                tenantId: po.tenantId,
                productId: product.id,
                branchId: po.branchId,
                type: 'stock_in',
                quantity: receipt.quantity,
                costPrice: unitCost,
                supplierId: po.supplierId,
                purchaseOrderId: po.id,
                userId: dto.receivedBy || userId,
                reference: po.poNumber,
              }),
            );
          }
        }
      }

      await this.syncStatus(manager, po);

      if (po.supplierId && receivedValue > 0) {
        const supplier = await manager.findOne(Supplier, { where: { id: po.supplierId } });
        if (supplier) {
          supplier.balance = this.round(Number(supplier.balance || 0) + receivedValue);
          await manager.save(supplier);
        }
      }

      po.receivedDate = new Date();
      if (dto.notes) po.notes = `${po.notes ? po.notes + ' | ' : ''}${dto.notes}`;
      await manager.save(po);
    });

    for (const receivedLine of receivedLines) {
      if (!receivedLine.productId) continue;
      const product = await this.productRepo.findOne({
        where: { id: receivedLine.productId, tenantId } as any,
      });
      if (product && tenantId && Number(product.stockQty) > 0) {
        await this.missedSalesService.resolveProductMisses(tenantId, po.branchId, product);
      }
    }

    const updated = await this.findOne(id, tenantId);
    return { record: updated, receivedValue: this.round(receivedValue), lines: receivedLines };
  }

  async cancel(id: string, _dto: any = {}, tenantId?: string): Promise<any> {
    const po = await this.findOrFail(id, tenantId);
    if (RECEIVED_STATUSES.includes(po.status)) {
      throw new ConflictException('Cannot cancel a purchase order that has received goods; use return instead');
    }
    po.status = 'cancelled';
    return { record: await this.poRepo.save(po) };
  }

  async returnGoods(id: string, dto: { notes?: string } = {}, tenantId?: string, userId?: string): Promise<any> {
    const po = await this.findOrFail(id, tenantId);
    if (!RECEIVED_STATUSES.includes(po.status) && po.status !== 'returned') {
      throw new ConflictException('Only received purchase orders can be returned');
    }

    const items = await this.itemRepo.find({ where: { purchaseOrderId: id } });
    let returnedValue = 0;

    await this.dataSource.transaction(async (manager) => {
      for (const item of items) {
        const qty = Number(item.receivedQty || 0);
        if (!qty || !item.productId) continue;

        const product = await manager.findOne(Product, { where: { id: item.productId } });
        if (product) {
          if (product.stockQty < qty) {
            throw new ConflictException(
              `Cannot return ${qty} of ${product.name}; only ${product.stockQty} in stock`,
            );
          }
          product.stockQty -= qty;
          await manager.save(product);

          await manager.save(
            manager.create(StockTransaction, {
              id: uuidv4(),
              tenantId: po.tenantId,
              productId: product.id,
              branchId: po.branchId,
              type: 'stock_out',
              quantity: qty,
              costPrice: Number(item.unitCost || 0),
              supplierId: po.supplierId,
              purchaseOrderId: po.id,
              userId,
              reference: `return:${po.poNumber}`,
            }),
          );
        }

        returnedValue += Number(item.unitCost || 0) * qty;
        item.receivedQty = 0;
        await manager.save(item);
      }

      if (po.supplierId && returnedValue > 0) {
        const supplier = await manager.findOne(Supplier, { where: { id: po.supplierId } });
        if (supplier) {
          supplier.balance = this.round(Math.max(0, Number(supplier.balance || 0) - returnedValue));
          await manager.save(supplier);
        }
      }

      po.status = 'returned';
      if (dto.notes) po.notes = `${po.notes ? po.notes + ' | ' : ''}${dto.notes}`;
      await manager.save(po);
    });

    return { record: await this.findOne(id, tenantId), returnedValue: this.round(returnedValue) };
  }

  private async syncStatus(manager: any, po: PurchaseOrder): Promise<void> {
    const items = await manager.find(PurchaseItem, { where: { purchaseOrderId: po.id } });
    const fullyReceived = items.every((i: PurchaseItem) => Number(i.receivedQty || 0) >= Number(i.quantity || 0));
    const anyReceived = items.some((i: PurchaseItem) => Number(i.receivedQty || 0) > 0);
    po.status = fullyReceived ? 'received' : anyReceived ? 'partially_received' : po.status;
    await manager.save(po);
  }

  private async findOrFail(id: string, tenantId?: string): Promise<PurchaseOrder> {
    const po = await this.poRepo.findOne({ where: { id, tenantId } as any });
    if (!po) throw new NotFoundException(`Purchase order ${id} not found`);
    return po;
  }

  private async nextPoNumber(tenantId: string): Promise<string> {
    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const count = await this.poRepo.count({ where: { tenantId } });
    return `PO-${stamp}-${String(count + 1).padStart(5, '0')}`;
  }

  private round(value: number): number {
    return Math.round((Number(value) || 0) * 100) / 100;
  }
}
