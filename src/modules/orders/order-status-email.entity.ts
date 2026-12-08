import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, Index } from 'typeorm';

@Entity('order_status_email_outbox')
@Index('uq_order_status_email_outbox_order_status', ['orderId', 'orderStatus'], { unique: true })
@Index('idx_order_status_email_outbox_tenant_state', ['tenantId', 'deliveryStatus'])
export class OrderStatusEmailOutbox {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  orderId: string;

  @Column({ type: 'uuid', nullable: true })
  tenantId?: string;

  @Column({ type: 'varchar', length: 32 })
  orderStatus: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  recipientEmail?: string;

  @Column({ type: 'varchar', length: 32, default: 'pending' })
  deliveryStatus: string;

  @Column({ type: 'varchar', length: 64, nullable: true })
  provider?: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  providerMessageId?: string;

  @Column({ type: 'text', nullable: true })
  lastError?: string;

  @Column({ type: 'int', default: 0 })
  attemptCount: number;

  @Column({ type: 'timestamp', nullable: true })
  lastAttemptAt?: Date;

  @Column({ type: 'timestamp', nullable: true })
  deliveredAt?: Date;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
