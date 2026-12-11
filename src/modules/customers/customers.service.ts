import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In, Like, DataSource } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { Customer, CustomerLedger, CustomerGroup } from './entities';
import { Order } from '../orders/entities';
import {
  CreateCustomersDto,
  UpdateCustomersDto,
  AdjustCreditDto,
  CustomersQueryDto,
  CreateCustomerGroupDto,
  UpdateCustomerGroupDto,
} from './customers.dto';

@Injectable()
export class CustomersService {
  constructor(
    @InjectRepository(Customer) private customerRepo: Repository<Customer>,
    @InjectRepository(CustomerLedger) private ledgerRepo: Repository<CustomerLedger>,
    @InjectRepository(CustomerGroup) private groupRepo: Repository<CustomerGroup>,
    @InjectRepository(Order) private orderRepo: Repository<Order>,
    private dataSource: DataSource,
  ) {}

  async create(dto: CreateCustomersDto, tenantId?: string, branchId?: string): Promise<Customer> {
    if (!tenantId) throw new BadRequestException('Tenant context is required');

    if (dto.email) {
      const existing = await this.customerRepo.findOne({
        where: { tenantId, email: dto.email.toLowerCase().trim() } as any,
      });
      if (existing) {
        throw new ConflictException(`A customer with email ${dto.email} already exists`);
      }
    }

    const openingBalance = Number(dto.balance || 0);
    const group = dto.groupId ? await this.findGroupOrFail(dto.groupId, tenantId) : undefined;
    if (dto.creditLimit !== undefined && openingBalance > Number(dto.creditLimit)) {
      throw new BadRequestException('Opening balance exceeds the credit limit');
    }

    const customer = this.customerRepo.create({
      id: uuidv4(),
      tenantId,
      branchId,
      ...dto,
      groupId: group?.id,
      group: group?.name || dto.group,
      email: dto.email?.toLowerCase().trim(),
      creditLimit: Number(dto.creditLimit || 0),
      balance: openingBalance,
      loyaltyPoints: Number(dto.loyaltyPoints || 0),
      status: dto.status || 'active',
    });

    const saved = await this.customerRepo.save(customer);

    if (openingBalance !== 0) {
      await this.ledgerRepo.save(
        this.ledgerRepo.create({
          id: uuidv4(),
          tenantId,
          customerId: saved.id,
          type: 'adjustment',
          amount: openingBalance,
          balanceAfter: openingBalance,
          reason: 'Opening balance',
        }),
      );
    }

    return saved;
  }

  async findAll(query: CustomersQueryDto = {}, tenantId?: string): Promise<any> {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 20;

    const qb = this.customerRepo.createQueryBuilder('customer').where('customer.tenantId = :tenantId', { tenantId });

    if (query.status) qb.andWhere('customer.status = :status', { status: query.status });
    if (query.group) qb.andWhere('customer.group = :group', { group: query.group });
    if (query.branchId) qb.andWhere('(customer.branchId = :branchId OR customer.branchId IS NULL)', { branchId: query.branchId });
    if (query.search) {
      qb.andWhere(
        '(customer.name ILIKE :search OR customer.email ILIKE :search OR customer.phone ILIKE :search)',
        { search: `%${query.search}%` },
      );
    }

    const [items, total] = await qb
      .orderBy('customer.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return { items, total, page, limit, totalPages: Math.ceil(total / limit) || 1 };
  }

  async findOne(id: string, tenantId?: string): Promise<any> {
    const customer = await this.customerRepo.findOne({ where: { id, tenantId } as any });
    if (!customer) throw new NotFoundException(`Customer ${id} not found`);

    const [orderCount, ledgerCount, lastOrder] = await Promise.all([
      this.orderRepo.count({ where: { customerId: id, tenantId } as any }),
      this.ledgerRepo.count({ where: { customerId: id } }),
      this.orderRepo.findOne({ where: { customerId: id, tenantId } as any, order: { createdAt: 'DESC' } }),
    ]);

    return {
      ...customer,
      availableCredit: this.round(Number(customer.creditLimit || 0) - Number(customer.balance || 0)),
      orderCount,
      ledgerCount,
      lastOrderAt: lastOrder?.createdAt || null,
    };
  }

  async update(id: string, dto: UpdateCustomersDto, tenantId?: string): Promise<Customer> {
    const customer = await this.findCustomerOrFail(id, tenantId);

    if (dto.email && dto.email.toLowerCase().trim() !== customer.email) {
      const clash = await this.customerRepo.findOne({
        where: { tenantId, email: dto.email.toLowerCase().trim() } as any,
      });
      if (clash) throw new ConflictException(`A customer with email ${dto.email} already exists`);
      customer.email = dto.email.toLowerCase().trim();
    }

    if (dto.creditLimit !== undefined && Number(dto.balance ?? customer.balance) > Number(dto.creditLimit)) {
      throw new BadRequestException('Balance would exceed the new credit limit');
    }

    // Balance is only mutable through the credit ledger, never by direct edit.
    const { balance, groupId, ...safeDto } = dto as any;
    Object.assign(customer, safeDto);
    if (groupId !== undefined) {
      if (groupId === null) {
        customer.groupId = undefined;
      } else {
        const group = await this.findGroupOrFail(groupId, this.requireTenant(tenantId));
        customer.groupId = group.id;
        customer.group = group.name;
      }
    } else if (dto.group !== undefined) {
      customer.groupId = undefined;
    }

    return this.customerRepo.save(customer);
  }

  async remove(id: string, tenantId?: string): Promise<void> {
    const customer = await this.findCustomerOrFail(id, tenantId);
    if (Number(customer.balance || 0) !== 0) {
      throw new ConflictException(
        `Cannot delete a customer with an outstanding balance of ${customer.balance}`,
      );
    }

    const openOrders = await this.orderRepo.count({
      where: { customerId: id, tenantId, status: In(['pending', 'ready']) } as any,
    });
    if (openOrders > 0) {
      throw new ConflictException(`Customer has ${openOrders} open order(s)`);
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.delete(CustomerLedger, { customerId: id });
      await manager.remove(Customer, customer);
    });
  }

  // ─── Credit ───────────────────────────────────────────────────────────

  /**
   * Apply a credit movement. Positive amounts increase what the customer owes
   * and are refused when they would breach the credit limit.
   */
  async adjustCredit(id: string, dto: AdjustCreditDto, tenantId?: string, userId?: string): Promise<any> {
    const customer = await this.findCustomerOrFail(id, tenantId);
    const amount = this.round(Number(dto.amount || 0));
    if (!amount) throw new BadRequestException('Amount must be non-zero');

    const currentBalance = Number(customer.balance || 0);
    const newBalance = this.round(currentBalance + amount);
    const creditLimit = Number(customer.creditLimit || 0);

    if (newBalance > creditLimit && amount > 0) {
      throw new BadRequestException(
        `Credit limit of ${creditLimit} would be exceeded (balance would be ${newBalance})`,
      );
    }

    const entry = this.ledgerRepo.create({
      id: uuidv4(),
      tenantId: customer.tenantId,
      customerId: customer.id,
      type: dto.type || (amount > 0 ? 'sale' : 'payment'),
      amount,
      balanceAfter: newBalance,
      reason: dto.reason,
      reference: dto.reference,
      createdBy: userId,
    });

    await this.dataSource.transaction(async (manager) => {
      customer.balance = newBalance;
      await manager.save(customer);
      await manager.save(entry);
    });

    return {
      record: customer,
      adjustment: amount,
      previousBalance: currentBalance,
      balance: newBalance,
      reason: dto.reason,
      ledgerEntryId: entry.id,
    };
  }

  async getStatement(id: string, tenantId?: string, limit = 100): Promise<any> {
    const customer = await this.findCustomerOrFail(id, tenantId);

    const [ledger, orders] = await Promise.all([
      this.ledgerRepo.find({
        where: { customerId: id },
        order: { createdAt: 'DESC' },
        take: limit,
      }),
      this.orderRepo.find({
        where: { customerId: id, tenantId } as any,
        order: { createdAt: 'DESC' },
        take: limit,
      }),
    ]);

    const totalInvoiced = orders.reduce((sum, o) => sum + Number(o.total || 0), 0);
    const totalPaid = ledger
      .filter((e) => Number(e.amount) < 0)
      .reduce((sum, e) => sum + Math.abs(Number(e.amount)), 0);

    return {
      customer: {
        id: customer.id,
        name: customer.name,
        email: customer.email,
        phone: customer.phone,
      },
      balance: Number(customer.balance || 0),
      creditLimit: Number(customer.creditLimit || 0),
      availableCredit: this.round(Number(customer.creditLimit || 0) - Number(customer.balance || 0)),
      totalInvoiced: this.round(totalInvoiced),
      totalPaid: this.round(totalPaid),
      loyaltyPoints: Number(customer.loyaltyPoints || 0),
      ledger,
      orders: orders.map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
        status: o.status,
        paymentStatus: o.paymentStatus,
        total: o.total,
        createdAt: o.createdAt,
      })),
      generatedAt: new Date().toISOString(),
    };
  }

  // ─── Helpers ──────────────────────────────────────────────────────────

  private async findCustomerOrFail(id: string, tenantId?: string): Promise<Customer> {
    const customer = await this.customerRepo.findOne({ where: { id, tenantId } as any });
    if (!customer) throw new NotFoundException(`Customer ${id} not found`);
    return customer;
  }

  async createGroup(dto: CreateCustomerGroupDto, tenantId?: string): Promise<CustomerGroup> {
    const tenant = this.requireTenant(tenantId);
    const name = dto.name.trim();
    if (!name) throw new BadRequestException('Group name is required');
    const existing = await this.groupRepo.findOne({ where: { tenantId: tenant, name } });
    if (existing) throw new ConflictException(`Customer group '${name}' already exists`);
    return this.groupRepo.save(this.groupRepo.create({ tenantId: tenant, name, description: dto.description }));
  }

  async listGroups(tenantId?: string): Promise<CustomerGroup[]> {
    return this.groupRepo.find({ where: { tenantId: this.requireTenant(tenantId) }, order: { name: 'ASC' } });
  }

  async updateGroup(id: string, dto: UpdateCustomerGroupDto, tenantId?: string): Promise<CustomerGroup> {
    const group = await this.findGroupOrFail(id, this.requireTenant(tenantId));
    if (dto.name !== undefined) {
      const name = dto.name.trim();
      if (!name) throw new BadRequestException('Group name is required');
      const duplicate = await this.groupRepo.findOne({ where: { tenantId: group.tenantId, name } });
      if (duplicate && duplicate.id !== group.id) throw new ConflictException(`Customer group '${name}' already exists`);
      group.name = name;
      await this.customerRepo.update({ tenantId: group.tenantId, groupId: group.id }, { group: name });
    }
    if (dto.description !== undefined) group.description = dto.description;
    return this.groupRepo.save(group);
  }

  async deleteGroup(id: string, tenantId?: string): Promise<void> {
    const tenant = this.requireTenant(tenantId);
    const group = await this.findGroupOrFail(id, tenant);
    const assigned = await this.customerRepo.count({ where: { tenantId: tenant, groupId: group.id } });
    if (assigned) throw new ConflictException('Customer group is assigned to customers; reassign them before deleting it');
    await this.groupRepo.remove(group);
  }

  private async findGroupOrFail(id: string, tenantId: string): Promise<CustomerGroup> {
    const group = await this.groupRepo.findOne({ where: { id, tenantId } });
    if (!group) throw new NotFoundException('Customer group not found');
    return group;
  }

  private requireTenant(tenantId?: string): string {
    if (!tenantId) throw new BadRequestException('Tenant context is required');
    return tenantId;
  }

  private round(value: number): number {
    return Math.round((Number(value) || 0) * 100) / 100;
  }
}
