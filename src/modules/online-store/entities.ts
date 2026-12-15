import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity('online_store_configs')
export class OnlineStoreConfig {
  @PrimaryGeneratedColumn('uuid')
  id: string;
  @Column({ type: 'uuid', nullable: true })
  tenantId?: string;
  @Column({ type: 'uuid', nullable: true })
  branchId?: string;
  @Column({ type: 'uuid', nullable: true })
  fulfilmentBranchId?: string;
  @Column({ type: 'varchar', length: 255, nullable: true })
  storeName?: string;
  @Column({ type: 'varchar', length: 255, nullable: true })
  domain?: string;
  /** Custom domains only serve the store after a DNS TXT check proves ownership. */
  @Column({ type: 'boolean', default: false })
  domainVerified?: boolean;
  @Column({ type: 'varchar', length: 64, nullable: true })
  domainVerificationToken?: string;
  @Column({ type: 'timestamp', nullable: true })
  domainVerifiedAt?: Date;
  @Column({ type: 'text', nullable: true })
  description?: string;
  @Column({ type: 'varchar', length: 255, nullable: true })
  heroTitle?: string;
  @Column({ type: 'varchar', length: 32, nullable: true, default: '#7042c2' })
  themeColor?: string;
  @Column({ type: 'text', nullable: true })
  logoUrl?: string;
  @Column({ type: 'text', nullable: true })
  coverImageUrl?: string;
  @Column({ type: 'varchar', length: 32, nullable: true })
  accentColor?: string;
  @Column({ type: 'varchar', length: 64, nullable: true })
  fontFamily?: string;
  @Column({ type: 'json', nullable: true })
  cms?: any;
  @Column({ type: 'varchar', length: 255, nullable: true, default: 'NGN' })
  currency?: string;
  @Column({ type: 'json', nullable: true })
  deliveryZones?: any;
  @Column({ type: 'json', nullable: true })
  paymentMethods?: any;
  @Column({ default: 'active' })
  status: string;
  @CreateDateColumn()
  createdAt: Date;
  @UpdateDateColumn()
  updatedAt: Date;
}

@Entity('online_products')
export class OnlineProduct {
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
  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true, default: 0 })
  onlinePrice?: number;
  @Column({ type: 'boolean', nullable: true, default: false })
  isVisible?: boolean;
  @Column({ type: 'boolean', nullable: true, default: false })
  isPurchasable?: boolean;
  @Column({ type: 'boolean', nullable: true, default: true })
  stockSync?: boolean;
  @Column({ default: 'active' })
  status: string;
  @CreateDateColumn()
  createdAt: Date;
  @UpdateDateColumn()
  updatedAt: Date;
}
