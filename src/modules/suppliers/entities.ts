import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, Index } from 'typeorm';

@Entity('suppliers')
export class Supplier {
  @PrimaryGeneratedColumn('uuid')
  id: string;
  @Column({ type: 'uuid', nullable: true })
  tenantId?: string;
  @Column({ type: 'uuid', nullable: true })
  branchId?: string;
  @Column({ type: 'varchar', length: 255, nullable: true })
  name?: string;
  @Column({ type: 'varchar', length: 255, nullable: true })
  contactPerson?: string;
  @Column({ type: 'varchar', length: 255, nullable: true })
  email?: string;
  @Column({ type: 'varchar', length: 255, nullable: true })
  phone?: string;
  @Column({ type: 'text', nullable: true })
  address?: string;
  @Column({ type: 'varchar', length: 255, nullable: true })
  paymentTerms?: string;
  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true, default: 0 })
  balance?: number;
  @Column({ default: 'active' })
  status: string;
  @CreateDateColumn()
  createdAt: Date;
  @UpdateDateColumn()
  updatedAt: Date;
}

@Entity('supplier_payments')
@Index('idx_supplier_payments_supplier', ['supplierId'])
export class SupplierPayment {
  @PrimaryGeneratedColumn('uuid')
  id: string;
  @Column({ type: 'uuid', nullable: true })
  tenantId?: string;
  @Column({ type: 'uuid' })
  supplierId: string;
  @Column({ type: 'decimal', precision: 12, scale: 2, default: 0 })
  amount: number;
  @Column({ type: 'decimal', precision: 12, scale: 2, default: 0 })
  balanceAfter: number;
  @Column({ type: 'varchar', length: 255, nullable: true })
  reference?: string;
  @Column({ type: 'varchar', length: 255, nullable: true })
  method?: string;
  @Column({ type: 'text', nullable: true })
  notes?: string;
  @Column({ type: 'uuid', nullable: true })
  createdBy?: string;
  @CreateDateColumn()
  createdAt: Date;
  @UpdateDateColumn()
  updatedAt: Date;
}
