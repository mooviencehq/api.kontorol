import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * A plan purchase. The plan only changes once the provider confirms the
 * payment, and each reference can be applied once.
 */
@Entity('subscription_payments')
@Index('idx_subscription_payments_reference', ['reference'], { unique: true })
export class SubscriptionPayment {
  @PrimaryGeneratedColumn('uuid')
  id: string;
  @Column({ type: 'uuid' })
  tenantId: string;
  @Column({ type: 'varchar', length: 120 })
  reference: string;
  @Column({ type: 'varchar', length: 40 })
  plan: string;
  @Column({ type: 'decimal', precision: 12, scale: 2 })
  amount: number;
  @Column({ type: 'varchar', length: 10, default: 'NGN' })
  currency: string;
  @Column({ type: 'varchar', length: 20, default: 'paystack' })
  provider: string;
  /** pending | paid | failed */
  @Column({ type: 'varchar', length: 20, default: 'pending' })
  status: string;
  @Column({ type: 'uuid', nullable: true })
  requestedBy?: string;
  @Column({ type: 'timestamp', nullable: true })
  paidAt?: Date;
  @CreateDateColumn()
  createdAt: Date;
  @UpdateDateColumn()
  updatedAt: Date;
}
