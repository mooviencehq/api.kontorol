import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, Index } from 'typeorm';

@Entity('cash_sessions')
export class CashSession {
  @PrimaryGeneratedColumn('uuid')
  id: string;
  @Column({ type: 'uuid', nullable: true })
  tenantId?: string;
  @Column({ type: 'uuid', nullable: true })
  branchId?: string;
  @Column({ type: 'uuid', nullable: true })
  openedBy?: string;
  @Column({ type: 'varchar', length: 255, nullable: true })
  openedByName?: string;
  @Column({ type: 'timestamp', nullable: true })
  openedAt?: Date;
  @Column({ type: 'timestamp', nullable: true })
  closedAt?: Date;
  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true, default: 0 })
  openingBalance?: number;
  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true, default: 0 })
  closingBalance?: number;
  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true, default: 0 })
  expectedBalance?: number;
  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true, default: 0 })
  variance?: number;
  @Column({ default: 'active' })
  status: string;
  @Column({ type: 'text', nullable: true })
  notes?: string;
  @CreateDateColumn()
  createdAt: Date;
  @UpdateDateColumn()
  updatedAt: Date;
}

@Entity('cash_movements')
@Index('idx_cash_movements_tenant_session', ['tenantId', 'sessionId'])
@Index('idx_cash_movements_branch', ['branchId'])
export class CashMovement {
  @PrimaryGeneratedColumn('uuid')
  id: string;
  @Column({ type: 'uuid' })
  tenantId: string;
  @Column({ type: 'uuid' })
  branchId: string;
  @Column({ type: 'uuid' })
  sessionId: string;
  @Column({ type: 'varchar', length: 20 })
  type: 'deposit' | 'withdrawal';
  @Column({ type: 'decimal', precision: 12, scale: 2 })
  amount: number;
  @Column({ type: 'text' })
  reason: string;
  @Column({ type: 'uuid' })
  actorId: string;
  @CreateDateColumn()
  createdAt: Date;
}
