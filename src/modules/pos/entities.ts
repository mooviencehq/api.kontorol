import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, Index } from 'typeorm';

@Entity('sales')
@Index('idx_sales_tenant_order_unique', ['tenantId', 'orderId'], { unique: true, where: '"orderId" IS NOT NULL' })
export class Sale {
  @PrimaryGeneratedColumn('uuid')
  id: string;
  @Column({ type: 'uuid', nullable: true })
  tenantId?: string;
  @Column({ type: 'uuid', nullable: true })
  branchId?: string;
  @Column({ type: 'uuid', nullable: true })
  orderId?: string;
  @Column({ type: 'varchar', length: 255, nullable: true })
  receiptNumber?: string;
  @Column({ type: 'uuid', nullable: true })
  customerId?: string;
  @Column({ type: 'varchar', length: 255, nullable: true })
  customerName?: string;
  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true, default: 0 })
  subtotal?: number;
  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true, default: 0 })
  tax?: number;
  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true, default: 0 })
  discount?: number;
  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true, default: 0 })
  total?: number;
  @Column({ type: 'varchar', length: 255, nullable: true })
  paymentMethod?: string;
  @Column({ type: 'varchar', length: 255, nullable: true })
  paymentReference?: string;
  @Column({ default: 'active' })
  status: string;
  @Column({ type: 'uuid', nullable: true })
  cashierId?: string;
  @Column({ type: 'varchar', length: 255, nullable: true })
  cashierName?: string;
  @Column({ type: 'timestamp', nullable: true })
  heldAt?: Date;
  @Column({ type: 'timestamp', nullable: true })
  refundedAt?: Date;
  @Column({ type: 'text', nullable: true })
  notes?: string;
  @CreateDateColumn()
  createdAt: Date;
  @UpdateDateColumn()
  updatedAt: Date;
}

@Entity('sale_items')
export class SaleItem {
  @PrimaryGeneratedColumn('uuid')
  id: string;
  @Column({ type: 'uuid', nullable: true })
  tenantId?: string;
  @Column({ type: 'uuid', nullable: true })
  branchId?: string;
  @Column({ type: 'uuid', nullable: true })
  saleId?: string;
  @Column({ type: 'uuid', nullable: true })
  productId?: string;
  @Column({ type: 'varchar', length: 255, nullable: true })
  productName?: string;
  @Column({ type: 'varchar', length: 255, nullable: true })
  sku?: string;
  @Column({ type: 'int', nullable: true, default: 1 })
  quantity?: number;
  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true, default: 0 })
  unitPrice?: number;
  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true, default: 0 })
  discount?: number;
  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true, default: 0 })
  total?: number;
  @Column({ default: 'active' })
  status: string;
  @CreateDateColumn()
  createdAt: Date;
  @UpdateDateColumn()
  updatedAt: Date;
}
