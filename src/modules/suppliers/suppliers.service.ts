import {
  Injectable, NotFoundException, BadRequestException, ConflictException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { Supplier, SupplierPayment } from './entities';
import { PurchaseOrder } from '../purchases/entities';
import {
  CreateSuppliersDto, UpdateSuppliersDto, RecordSupplierPaymentDto, SuppliersQueryDto,
} from './suppliers.dto';

@Injectable()
export class SuppliersService {
  constructor(
    @InjectRepository(Supplier) private supplierRepo: Repository<Supplier>,
    @InjectRepository(SupplierPayment) private paymentRepo: Repository<SupplierPayment>,
    @InjectRepository(PurchaseOrder) private purchaseRepo: Repository<PurchaseOrder>,
    private dataSource: DataSource,
  ) {}

  async create(dto: CreateSuppliersDto, tenantId?: string, branchId?: string): Promise<Supplier> {
    if (!tenantId) throw new BadRequestException('Tenant context is required');

    if (dto.email) {
      const existing = await this.supplierRepo.findOne({
        where: { tenantId, email: dto.email.toLowerCase().trim() } as any,
      });
      if (existing) throw new ConflictException(`Supplier with email ${dto.email} already exists`);
    }

    const supplier = this.supplierRepo.create({
      id: uuidv4(),
      tenantId,
      branchId,
      ...dto,
      email: dto.email?.toLowerCase().trim(),
      balance: Number(dto.balance || 0),
      status: dto.status || 'active',
    });

    return this.supplierRepo.save(supplier);
  }

  async findAll(query: SuppliersQueryDto = {}, tenantId?: string): Promise<any> {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 20;

    const qb = this.supplierRepo.createQueryBuilder('supplier').where('supplier.tenantId = :tenantId', { tenantId });
    if (query.status) qb.andWhere('supplier.status = :status', { status: query.status });
    if (query.search) {
      qb.andWhere('(supplier.name ILIKE :search OR supplier.email ILIKE :search OR supplier.contactPerson ILIKE :search)', {
        search: `%${query.search}%`,
      });
    }

    const [items, total] = await qb
      .orderBy('supplier.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return { items, total, page, limit, totalPages: Math.ceil(total / limit) || 1 };
  }

  async findOne(id: string, tenantId?: string): Promise<any> {
    const supplier = await this.findOrFail(id, tenantId);
    const [openOrders, totalOrders] = await Promise.all([
      this.purchaseRepo.count({ where: { supplierId: id, tenantId, status: 'approved' } as any }),
      this.purchaseRepo.count({ where: { supplierId: id, tenantId } as any }),
    ]);
    return { ...supplier, openOrders, totalOrders };
  }

  async update(id: string, dto: UpdateSuppliersDto, tenantId?: string): Promise<Supplier> {
    const supplier = await this.findOrFail(id, tenantId);
    if (dto.email && dto.email.toLowerCase().trim() !== supplier.email) {
      const clash = await this.supplierRepo.findOne({
        where: { tenantId, email: dto.email.toLowerCase().trim() } as any,
      });
      if (clash) throw new ConflictException(`Supplier with email ${dto.email} already exists`);
      supplier.email = dto.email.toLowerCase().trim();
    }
    // Balance moves only via payments and received purchase orders.
    Object.assign(supplier, dto);
    return this.supplierRepo.save(supplier);
  }

  async remove(id: string, tenantId?: string): Promise<void> {
    const supplier = await this.findOrFail(id, tenantId);
    if (Number(supplier.balance || 0) !== 0) {
      throw new ConflictException(`Cannot delete a supplier with an outstanding balance of ${supplier.balance}`);
    }
    const pending = await this.purchaseRepo.count({
      where: { supplierId: id, tenantId, status: 'approved' } as any,
    });
    if (pending > 0) throw new ConflictException(`Supplier has ${pending} approved purchase order(s)`);

    await this.dataSource.transaction(async (manager) => {
      await manager.delete(SupplierPayment, { supplierId: id });
      await manager.remove(Supplier, supplier);
    });
  }

  // ─── Payments ─────────────────────────────────────────────────────────

  async recordPayment(id: string, dto: RecordSupplierPaymentDto, tenantId?: string, userId?: string): Promise<any> {
    const supplier = await this.findOrFail(id, tenantId);
    const amount = this.round(Number(dto.amount || 0));
    if (amount <= 0) throw new BadRequestException('Payment amount must be greater than zero');

    const current = Number(supplier.balance || 0);
    if (amount > current) {
      throw new BadRequestException(`Payment of ${amount} exceeds outstanding balance of ${current}`);
    }

    const newBalance = this.round(current - amount);
    const payment = this.paymentRepo.create({
      id: uuidv4(),
      tenantId: supplier.tenantId,
      supplierId: supplier.id,
      amount,
      balanceAfter: newBalance,
      reference: dto.reference,
      method: dto.method,
      notes: dto.notes,
      createdBy: userId,
    });

    await this.dataSource.transaction(async (manager) => {
      supplier.balance = newBalance;
      await manager.save(supplier);
      await manager.save(payment);
    });

    return {
      record: supplier,
      payment: amount,
      previousBalance: current,
      balance: newBalance,
      reference: dto.reference,
      paymentId: payment.id,
    };
  }

  async getStatement(id: string, tenantId?: string): Promise<any> {
    const supplier = await this.findOrFail(id, tenantId);

    const [payments, orders] = await Promise.all([
      this.paymentRepo.find({ where: { supplierId: id }, order: { createdAt: 'DESC' }, take: 100 }),
      this.purchaseRepo.find({ where: { supplierId: id, tenantId } as any, order: { createdAt: 'DESC' }, take: 100 }),
    ]);

    const totalPurchased = orders
      .filter((o) => o.status === 'received')
      .reduce((sum, o) => sum + Number(o.total || 0), 0);
    const totalPaid = payments.reduce((sum, p) => sum + Number(p.amount || 0), 0);

    return {
      supplier: {
        id: supplier.id,
        name: supplier.name,
        email: supplier.email,
        contactPerson: supplier.contactPerson,
        paymentTerms: supplier.paymentTerms,
      },
      balance: Number(supplier.balance || 0),
      totalPurchased: this.round(totalPurchased),
      totalPaid: this.round(totalPaid),
      payments,
      purchaseOrders: orders.map((o) => ({
        id: o.id,
        poNumber: o.poNumber,
        status: o.status,
        total: o.total,
        expectedDate: o.expectedDate,
        receivedDate: o.receivedDate,
        createdAt: o.createdAt,
      })),
      generatedAt: new Date().toISOString(),
    };
  }

  async getBalance(id: string, tenantId?: string): Promise<any> {
    const supplier = await this.findOrFail(id, tenantId);
    const approved = await this.purchaseRepo
      .createQueryBuilder('po')
      .select('COALESCE(SUM(po.total), 0)', 'total')
      .where('po.supplierId = :id', { id })
      .andWhere('po.status IN (:...statuses)', { statuses: ['approved'] })
      .getRawOne();

    return {
      supplierId: id,
      balance: Number(supplier.balance || 0),
      committedOnOrders: this.round(Number(approved?.total || 0)),
      generatedAt: new Date().toISOString(),
    };
  }

  private async findOrFail(id: string, tenantId?: string): Promise<Supplier> {
    const supplier = await this.supplierRepo.findOne({ where: { id, tenantId } as any });
    if (!supplier) throw new NotFoundException(`Supplier ${id} not found`);
    return supplier;
  }

  private round(value: number): number {
    return Math.round((Number(value) || 0) * 100) / 100;
  }
}
