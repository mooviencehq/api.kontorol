import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, Index } from 'typeorm';

@Entity('customers')
export class Customer {
  @PrimaryGeneratedColumn('uuid')
  id: string;
  @Column({ type: 'uuid', nullable: true })
  tenantId?: string;
  @Column({ type: 'uuid', nullable: true })
  branchId?: string;
  @Column({ type: 'varchar', length: 255, nullable: true })
  name?: string;
  @Column({ type: 'varchar', length: 255, nullable: true })
  email?: string;
  @Column({ type: 'varchar', length: 255, nullable: true })
  phone?: string;
  @Column({ type: 'text', nullable: true })
  address?: string;
  @Column({ type: 'varchar', length: 255, nullable: true })
  group?: string;
  @Column({ type: 'uuid', nullable: true })
  groupId?: string;
  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true, default: 0 })
  creditLimit?: number;
  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true, default: 0 })
  balance?: number;
  @Column({ type: 'int', nullable: true, default: 0 })
  loyaltyPoints?: number;
  @Column({ type: 'text', nullable: true })
  notes?: string;
  @Column({ default: 'active' })
  status: string;
  @CreateDateColumn()
  createdAt: Date;
  @UpdateDateColumn()
  updatedAt: Date;
}

@Entity('customer_groups')
@Index('idx_customer_groups_tenant_name', ['tenantId', 'name'], { unique: true })
export class CustomerGroup {
  @PrimaryGeneratedColumn('uuid')
  id: string;
  @Column({ type: 'uuid' })
  tenantId: string;
  @Column({ type: 'varchar', length: 100 })
  name: string;
  @Column({ type: 'text', nullable: true })
  description?: string;
  @CreateDateColumn()
  createdAt: Date;
  @UpdateDateColumn()
  updatedAt: Date;
}

@Entity('customer_ledger')
@Index('idx_customer_ledger_customer', ['customerId'])
export class CustomerLedger {
  @PrimaryGeneratedColumn('uuid')
  id: string;
  @Column({ type: 'uuid', nullable: true })
  tenantId?: string;
  @Column({ type: 'uuid' })
  customerId: string;
  @Column({ type: 'varchar', length: 50, default: 'adjustment' })
  type: string;
  @Column({ type: 'decimal', precision: 12, scale: 2, default: 0 })
  amount: number;
  @Column({ type: 'decimal', precision: 12, scale: 2, default: 0 })
  balanceAfter: number;
  @Column({ type: 'text', nullable: true })
  reason?: string;
  @Column({ type: 'varchar', length: 255, nullable: true })
  reference?: string;
  @Column({ type: 'uuid', nullable: true })
  createdBy?: string;
  @CreateDateColumn()
  createdAt: Date;
  @UpdateDateColumn()
  updatedAt: Date;
}
