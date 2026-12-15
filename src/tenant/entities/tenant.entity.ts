import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { BusinessRole } from '../../core/roles/roles.enum';

/**
 * Tenant entity representing a business (customer) on the platform.
 * Each tenant has its own data isolation via tenantId on all related entities.
 * Multi-tenancy is enforced at the query level via filters.
 */
@Entity('tenants')
@Index('idx_tenants_slug', ['slug'], { unique: true })
@Index('idx_tenants_name', ['name'])
export class Tenant {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 255, unique: true })
  @Index()
  slug: string;

  @Column({ type: 'varchar', length: 255 })
  name: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  legalName: string;

  @Column({ type: 'text', nullable: true })
  description: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  email: string;

  @Column({ type: 'varchar', length: 20, nullable: true })
  phone: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  logoUrl: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  coverImageUrl: string;

  @Column({ type: 'varchar', length: 20, enum: ['Starter', 'Essentials', 'Growth', 'Enterprise'], default: 'Starter' })
  plan: string;

  @Column({ type: 'boolean', default: true })
  active: boolean = true;

  @Column({ type: 'boolean', default: true })
  onboardingCompleted: boolean = true;

  @Column({ type: 'boolean', default: false })
  trial: boolean = false;

  @Column({ type: 'timestamp', nullable: true })
  trialEndsAt: Date;

  @Column({ type: 'timestamp', nullable: true })
  subscriptionEndsAt: Date;

  @Column({ type: 'text', nullable: true })
  branding: string;

  @Column({ type: 'text', nullable: true })
  settings: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  subdomain: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  customDomain: string;

  @Column({ type: 'varchar', length: 50, nullable: true })
  currency: string;

  /** Wallet: withdrawable balance. */
  @Column({ type: 'decimal', precision: 14, scale: 2, default: 0 })
  balance: number;

  /** Wallet: requested withdrawals not yet paid out. */
  @Column({ type: 'decimal', precision: 14, scale: 2, default: 0 })
  pendingBalance: number;

  /** Wallet: online payments received but not yet cleared. */
  @Column({ type: 'decimal', precision: 14, scale: 2, default: 0 })
  clearingBalance: number;

  @Column({ type: 'text', nullable: true })
  tags: string;

  @Column({ type: 'varchar', length: 50, nullable: true })
  status: string;

  @Column({ type: 'uuid', nullable: true })
  ownerId: string | null;

  @ManyToOne('User', { nullable: true })
  @JoinColumn({ name: 'ownerId' })
  owner: any;

  @OneToMany('User', (user: any) => user.tenant)
  users: any[];

  @OneToMany(() => Branch, (branch) => branch.tenant)
  branches: Branch[];

  @OneToMany(() => AuditLog, (log) => log.tenant)
  auditLogs: AuditLog[];

  @OneToMany(() => Notification, (notif) => notif.tenant)
  notifications: Notification[];

  @CreateDateColumn({ type: 'timestamp' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp' })
  updatedAt: Date;
}

/**
 * Branch / Outlet entity - a physical location of a business.
 * Each branch belongs to a tenant and can have its own inventory, cash registers, etc.
 */
@Entity('branches')
@Index('idx_branches_tenant', ['tenantId'])
@Index('idx_branches_name', ['name'])
export class Branch {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  @Index()
  tenantId: string;

  @ManyToOne(() => Tenant, (tenant) => tenant.branches, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'tenantId' })
  tenant: Tenant;

  @Column({ type: 'varchar', length: 255 })
  name: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  code: string;

  @Column({ type: 'text', nullable: true })
  address: string;

  @Column({ type: 'varchar', length: 50, nullable: true })
  city: string;

  @Column({ type: 'varchar', length: 50, nullable: true })
  state: string;

  @Column({ type: 'varchar', length: 20, nullable: true })
  country: string;

  @Column({ type: 'varchar', length: 20, nullable: true })
  postalCode: string;

  @Column({ type: 'varchar', length: 50, nullable: true })
  phone: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  email: string;

  @Column({ type: 'boolean', default: true })
  active: boolean = true;

  @Column({ type: 'boolean', default: false })
  isPrimary: boolean = false;

  @Column({ type: 'boolean', default: false })
  fulfilmentOutlet: boolean = false;

  @Column({ type: 'varchar', length: 50, nullable: true })
  timezone: string;

  @Column({ type: 'text', nullable: true })
  metadata: string;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp' })
  updatedAt: Date;
}

/**
 * Audit log for tracking all actions within a tenant.
 */
@Entity('audit_logs')
@Index('idx_audit_logs_tenant', ['tenantId'])
@Index('idx_audit_logs_user', ['userId'])
@Index('idx_audit_logs_action', ['action'])
@Index('idx_audit_logs_created_at', ['createdAt'])
export class AuditLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', nullable: true })
  @Index()
  tenantId: string;

  @ManyToOne(() => Tenant, (tenant) => tenant.auditLogs, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'tenantId' })
  tenant: Tenant;

  @Column({ type: 'uuid' })
  @Index()
  userId: string;

  @ManyToOne('User', { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'userId' })
  user: any;

  @Column({ type: 'varchar', length: 100 })
  @Index()
  action: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  entityType: string;

  @Column({ type: 'uuid', nullable: true })
  entityId: string;

  @Column({ type: 'text', nullable: true })
  description: string;

  @Column({ type: 'jsonb', nullable: true })
  changes: string | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  ipAddress: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  userAgent: string | null;

  @Column({ type: 'boolean', default: true })
  success: boolean = true;

  @CreateDateColumn({ type: 'timestamp' })
  @Index()
  createdAt: Date;
}

/**
 * Notification entity for tenant-specific notifications.
 */
@Entity('notifications')
@Index('idx_notifications_tenant', ['tenantId'])
@Index('idx_notifications_user', ['userId'])
@Index('idx_notifications_read', ['read'])
export class Notification {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  @Index()
  tenantId: string;

  @ManyToOne(() => Tenant, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'tenantId' })
  tenant: Tenant;

  @Column({ type: 'uuid', nullable: true })
  @Index()
  userId: string;

  @ManyToOne('User', { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'userId' })
  user: any;

  @Column({ type: 'varchar', length: 100 })
  type: string;

  @Column({ type: 'varchar', length: 255 })
  title: string;

  @Column({ type: 'text' })
  message: string;

  @Column({ type: 'jsonb', nullable: true })
  data: string | null;

  @Column({ type: 'boolean', default: false })
  @Index()
  read: boolean = false;

  @Column({ type: 'boolean', default: true })
  sendEmail: boolean = true;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt: Date;
}

// Helper to convert DB row to entity
export function mapTenantFromDatabase(row: Record<string, any>): Tenant {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    legalName: row.legalName,
    description: row.description,
    email: row.email,
    phone: row.phone,
    logoUrl: row.logoUrl,
    coverImageUrl: row.coverImageUrl,
    plan: row.plan,
    active: row.active,
    onboardingCompleted: row.onboardingCompleted ?? true,
    trial: row.trial,
    trialEndsAt: row.trialEndsAt,
    subscriptionEndsAt: row.subscriptionEndsAt,
    branding: row.branding ? JSON.parse(row.branding) : undefined,
    settings: row.settings ? JSON.parse(row.settings) : undefined,
    subdomain: row.subdomain,
    customDomain: row.customDomain,
    currency: row.currency,
    balance: row.balance,
    pendingBalance: row.pendingBalance,
    clearingBalance: row.clearingBalance ?? 0,
    tags: row.tags ? JSON.parse(row.tags) : undefined,
    status: row.status,
    ownerId: row.ownerId,
    owner: row.owner ? JSON.parse(row.owner) : undefined,
    users: row.users?.map((u: any) => JSON.parse(u)) || [],
    branches: row.branches?.map((b: any) => JSON.parse(b)) || [],
    auditLogs: row.auditLogs?.map((l: any) => JSON.parse(l)) || [],
    notifications: row.notifications?.map((n: any) => JSON.parse(n)) || [],
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
