import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';

/**
 * Stock transaction - immutable ledger of all inventory movements
 * Each entry records a change in stock (in, out, transfer, adjustment, damage, expiry)
 * This provides full audit trail and FIFO/LIFO valuation support
 */
@Entity('stock_transactions')
@Index('idx_stock_tenant', ['tenantId'])
@Index('idx_stock_product', ['productId'])
@Index('idx_stock_branch', ['branchId'])
@Index('idx_stock_type', ['type'])
@Index('idx_stock_created_at', ['createdAt'])
export class StockTransaction {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  @Index()
  tenantId: string;

  @Column({ type: 'uuid' })
  @Index()
  productId: string;

  @ManyToOne('Product', (product: any) => product.stockTransactions, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'productId' })
  product?: any;

  @Column({ type: 'uuid', nullable: true })
  @Index()
  branchId?: string;

  @Column({ type: 'varchar', length: 50 })
  @Index()
  type: 'stock_in' | 'stock_out' | 'transfer_in' | 'transfer_out' | 'adjustment' | 'damaged' | 'expired';

  @Column({ type: 'int' })
  quantity: number;

  @Column({ type: 'decimal', precision: 10, scale: 2, nullable: true })
  costPrice?: number;

  @Column({ type: 'decimal', precision: 10, scale: 2, nullable: true })
  sellingPrice?: number;

  @Column({ type: 'uuid', nullable: true })
  supplierId?: string;

  @Column({ type: 'uuid', nullable: true })
  purchaseOrderId?: string;

  @Column({ type: 'uuid', nullable: true })
  saleId?: string;

  @Column({ type: 'uuid', nullable: true })
  orderId?: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  reference?: string;

  @Column({ type: 'uuid', nullable: true })
  userId?: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  batchNumber?: string;

  @Column({ type: 'date', nullable: true })
  expiryDate?: Date;

  @Column({ type: 'varchar', length: 100, nullable: true })
  serialNumber?: string;

  @Column({ type: 'uuid', nullable: true })
  fromBranchId?: string;

  @Column({ type: 'uuid', nullable: true })
  toBranchId?: string;

  @Column({ type: 'text', nullable: true })
  notes?: string;

  @CreateDateColumn({ type: 'timestamp' })
  @Index()
  createdAt: Date;
}
