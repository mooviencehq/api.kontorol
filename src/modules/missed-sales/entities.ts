import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity('missed_sales')
export class MissedSale {
  @PrimaryGeneratedColumn('uuid')
  id: string;
  @Column({ type: 'uuid', nullable: true })
  tenantId?: string;
  @Column({ type: 'uuid', nullable: true })
  branchId?: string;
  @Column({ type: 'uuid', nullable: true })
  productId?: string;
  @Column({ type: 'varchar', length: 255, nullable: true })
  productName?: string;
  @Column({ type: 'varchar', length: 255, nullable: true })
  searchTerm?: string;
  @Column({ type: 'varchar', length: 50, nullable: true })
  missType?: string;
  @Column({ type: 'int', nullable: false, default: 1 })
  occurrenceCount: number;
  @Column({ type: 'timestamp', nullable: true })
  lastSearchedAt?: Date;
  @Column({ type: 'int', nullable: true, default: 1 })
  quantity?: number;
  @Column({ type: 'varchar', length: 255, nullable: true })
  reason?: string;
  @Column({ type: 'boolean', nullable: true, default: false })
  matched?: boolean;
  @Column({ type: 'uuid', nullable: true })
  matchedOrderId?: string;
  @Column({ type: 'text', nullable: true })
  notes?: string;
  @Column({ default: 'active' })
  status: string;
  @CreateDateColumn()
  createdAt: Date;
  @UpdateDateColumn()
  updatedAt: Date;
}
