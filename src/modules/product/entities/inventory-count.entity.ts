import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

@Entity('inventory_counts')
@Index('idx_inventory_counts_tenant_branch', ['tenantId', 'branchId'])
export class InventoryCount {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  tenantId: string;

  @Column({ type: 'uuid' })
  branchId: string;

  @Column({ type: 'varchar', length: 20, default: 'draft' })
  status: 'draft' | 'open' | 'completed';

  @Column({ type: 'text', nullable: true })
  notes?: string;

  @Column({ type: 'uuid', nullable: true })
  createdBy?: string;

  @Column({ type: 'uuid', nullable: true })
  completedBy?: string;

  @Column({ type: 'timestamp', nullable: true })
  completedAt?: Date;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}

@Entity('inventory_count_lines')
@Index('idx_inventory_count_lines_count_product', ['countId', 'productId'], { unique: true })
export class InventoryCountLine {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  countId: string;

  @Column({ type: 'uuid' })
  tenantId: string;

  @Column({ type: 'uuid' })
  branchId: string;

  @Column({ type: 'uuid' })
  productId: string;

  @Column({ type: 'int' })
  countedQuantity: number;

  @Column({ type: 'int', nullable: true })
  systemQuantity?: number;

  @Column({ type: 'int', nullable: true })
  variance?: number;

  @Column({ type: 'uuid', nullable: true })
  countedBy?: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
