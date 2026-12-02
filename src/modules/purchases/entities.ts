import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity('purchase_orders')
export class PurchaseOrder {
  @PrimaryGeneratedColumn('uuid')
  id: string;
  @Column({ type: 'uuid', nullable: true })
  tenantId?: string;
  @Column({ type: 'uuid', nullable: true })
  branchId?: string;
  @Column({ type: 'varchar', length: 255, nullable: true })
  poNumber?: string;
  @Column({ type: 'uuid', nullable: true })
  supplierId?: string;
  @Column({ type: 'varchar', length: 255, nullable: true })
  supplierName?: string;
  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true, default: 0 })
  subtotal?: number;
  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true, default: 0 })
  tax?: number;
  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true, default: 0 })
  total?: number;
  @Column({ default: 'active' })
  status: string;
  @Column({ type: 'timestamp', nullable: true })
  expectedDate?: Date;
  @Column({ type: 'timestamp', nullable: true })
  receivedDate?: Date;
  @Column({ type: 'text', nullable: true })
  notes?: string;
  @Column({ type: 'uuid', nullable: true })
  createdBy?: string;
  @CreateDateColumn()
  createdAt: Date;
  @UpdateDateColumn()
  updatedAt: Date;
}

@Entity('purchase_items')
export class PurchaseItem {
  @PrimaryGeneratedColumn('uuid')
  id: string;
  @Column({ type: 'uuid', nullable: true })
  tenantId?: string;
  @Column({ type: 'uuid', nullable: true })
  branchId?: string;
  @Column({ type: 'uuid', nullable: true })
  purchaseOrderId?: string;
  @Column({ type: 'uuid', nullable: true })
  productId?: string;
  @Column({ type: 'varchar', length: 255, nullable: true })
  productName?: string;
  @Column({ type: 'varchar', length: 255, nullable: true })
  sku?: string;
  @Column({ type: 'int', nullable: true, default: 1 })
  quantity?: number;
  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true, default: 0 })
  unitCost?: number;
  @Column({ type: 'int', nullable: true, default: 0 })
  receivedQty?: number;
  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true, default: 0 })
  total?: number;
  @Column({ default: 'active' })
  status: string;
  @CreateDateColumn()
  createdAt: Date;
  @UpdateDateColumn()
  updatedAt: Date;
}
