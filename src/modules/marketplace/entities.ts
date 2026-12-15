import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, Index } from 'typeorm';

@Entity('marketplace_integrations')
export class MarketplaceIntegration {
  @PrimaryGeneratedColumn('uuid')
  id: string;
  @Column({ type: 'uuid', nullable: true })
  tenantId?: string;
  @Column({ type: 'uuid', nullable: true })
  branchId?: string;
  @Column({ type: 'varchar', length: 255, nullable: true })
  platform?: string;
  /** Encrypted at rest (see common/secret-box); never returned by the API. */
  @Column({ type: 'text', nullable: true })
  apiKey?: string;
  /** Encrypted at rest; never returned by the API. */
  @Column({ type: 'text', nullable: true })
  apiSecret?: string;
  /** Encrypted HMAC secret the marketplace signs inbound webhooks with. */
  @Column({ type: 'text', nullable: true })
  webhookSecret?: string;
  @Column({ type: 'text', nullable: true })
  lastError?: string;
  @Column({ default: 'active' })
  status: string;
  @Column({ type: 'timestamp', nullable: true })
  lastSyncAt?: Date;
  @Column({ type: 'json', nullable: true })
  settings?: any;
  @CreateDateColumn()
  createdAt: Date;
  @UpdateDateColumn()
  updatedAt: Date;
}

@Entity('marketplace_orders')
@Index('idx_marketplace_orders_integration', ['integrationId'])
export class MarketplaceOrder {
  @PrimaryGeneratedColumn('uuid')
  id: string;
  @Column({ type: 'uuid', nullable: true })
  tenantId?: string;
  @Column({ type: 'uuid' })
  integrationId: string;
  @Column({ type: 'varchar', length: 255, nullable: true })
  platformOrderId?: string;
  @Column({ type: 'varchar', length: 255, nullable: true })
  buyerName?: string;
  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true, default: 0 })
  total?: number;
  @Column({ type: 'varchar', length: 50, default: 'pending' })
  status?: string;
  @Column({ type: 'json', nullable: true })
  items?: any;
  @Column({ type: 'timestamp', nullable: true })
  placedAt?: Date;
  /** The Kontorol order created from this marketplace order. */
  @Column({ type: 'uuid', nullable: true })
  orderId?: string;
  @CreateDateColumn()
  createdAt: Date;
  @UpdateDateColumn()
  updatedAt: Date;
}
