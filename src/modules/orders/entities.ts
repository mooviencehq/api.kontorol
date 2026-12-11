import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, Index } from 'typeorm';

@Entity('orders')
@Index('idx_orders_tenant_branch_payment', ['tenantId', 'branchId', 'paymentStatus'])
export class Order {
  @PrimaryGeneratedColumn('uuid')
  id: string;
  @Column({ type: 'uuid', nullable: true })
  tenantId?: string;
  @Column({ type: 'uuid', nullable: true })
  branchId?: string;
  @Column({ type: 'varchar', length: 255, nullable: true })
  orderNumber?: string;
  @Column({ type: 'uuid', nullable: true })
  customerId?: string;
  @Column({ type: 'varchar', length: 255, nullable: true })
  customerName?: string;
  @Column({ type: 'varchar', length: 255, nullable: true, default: 'In-store' })
  channel?: string;
  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true, default: 0 })
  subtotal?: number;
  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true, default: 0 })
  tax?: number;
  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true, default: 0 })
  discount?: number;
  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true, default: 0 })
  total?: number;
  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true, default: 0 })
  deliveryFee?: number;
  @Column({ default: 'active' })
  status: string;
  @Column({ type: 'varchar', length: 255, nullable: true, default: 'unpaid' })
  paymentStatus?: string;
  @Column({ type: 'varchar', length: 255, nullable: true })
  paymentMethod?: string;
  @Column({ type: 'varchar', length: 255, nullable: true })
  paymentReference?: string;
  @Column({ type: 'varchar', length: 10, nullable: true })
  currency?: string;
  @Column({ type: 'text', nullable: true })
  notes?: string;
  @Column({ type: 'uuid', nullable: true })
  createdBy?: string;
  @CreateDateColumn()
  createdAt: Date;
  @UpdateDateColumn()
  updatedAt: Date;
}

@Entity('order_items')
export class OrderItem {
  @PrimaryGeneratedColumn('uuid')
  id: string;
  @Column({ type: 'uuid', nullable: true })
  tenantId?: string;
  @Column({ type: 'uuid', nullable: true })
  branchId?: string;
  @Column({ type: 'uuid', nullable: true })
  orderId?: string;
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
