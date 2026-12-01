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
import { Tenant } from '../../tenant/entities/tenant.entity';

/**
 * User entity representing a person who can log into the platform.
 * Users belong to a tenant (multi-tenant architecture).
 * Roles and permissions determine what they can do.
 */
@Entity('users')
@Index('idx_users_email', ['email'])
@Index('idx_users_tenant', ['tenantId'])
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 255, unique: true })
  @Index()
  email: string;

  @Column({ type: 'varchar', length: 255 })
  firstName: string;

  @Column({ type: 'varchar', length: 255 })
  lastName: string;

  @Column({ type: 'varchar', length: 255, select: false })
  passwordHash: string;

  @Column({ type: 'varchar', length: 20, enum: BusinessRole, default: BusinessRole.BUSINESS_OWNER })
  roles: BusinessRole[];

  @Column({ type: 'text', nullable: true })
  permissions: string[];

  @Column({ type: 'boolean', default: false })
  emailVerified: boolean = false;

  @Column({ type: 'boolean', default: false })
  mfaEnabled: boolean = false;

  @Column({ type: 'varchar', length: 255, nullable: true })
  mfaSecret: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  mfaRecoveryCodes: string;

  @Column({ type: 'boolean', default: false })
  suspended: boolean = false;

  @Column({ type: 'varchar', length: 100, nullable: true })
  avatarUrl: string;

  @Column({ type: 'varchar', length: 50, nullable: true })
  phone: string;

  @Column({ type: 'text', nullable: true })
  metadata: string;

  @Column({ type: 'uuid', nullable: true })
  @Index()
  tenantId: string;

  @ManyToOne(() => Tenant, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'tenantId' })
  tenant: Tenant;

  @OneToMany(() => RefreshToken, (rt) => rt.user)
  refreshTokens: RefreshToken[];

  @CreateDateColumn({ type: 'timestamp' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp' })
  updatedAt: Date;

  @Column({ type: 'timestamp', nullable: true })
  lastLoginAt: Date;

  @Column({ type: 'varchar', length: 100, nullable: true })
  lastLoginIp: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  lastLoginDevice: string;
}

/**
 * Refresh token entity for tracking active sessions.
 * In production, consider using Redis or a dedicated store.
 */
@Entity('refresh_tokens')
@Index('idx_refresh_tokens_user', ['userId'])
@Index('idx_refresh_tokens_token', ['token'], { unique: true })
export class RefreshToken {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, (user) => user.refreshTokens, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  @Column({ type: 'varchar', length: 255, unique: true })
  token: string;

  @Column({ type: 'varchar', length: 255 })
  hashedToken: string;

  @Column({ type: 'timestamp' })
  expiresAt: Date;

  @Column({ type: 'varchar', length: 255, nullable: true })
  deviceId: string;

  @Column({ type: 'varchar', length: 45, nullable: true })
  ipAddress: string;

  @Column({ type: 'text', nullable: true })
  userAgent: string;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt: Date;
}

// Helper to convert DB row to entity
export function mapUserFromDatabase(row: Record<string, any>): User {
  return {
    id: row.id,
    email: row.email,
    firstName: row.firstName,
    lastName: row.lastName,
    passwordHash: row.passwordHash,
    roles: row.roles || [],
    permissions: row.permissions ? JSON.parse(row.permissions) : [],
    emailVerified: row.emailVerified,
    mfaEnabled: row.mfaEnabled,
    mfaSecret: row.mfaSecret,
    mfaRecoveryCodes: row.mfaRecoveryCodes,
    suspended: row.suspended,
    avatarUrl: row.avatarUrl,
    phone: row.phone,
    metadata: row.metadata,
    tenantId: row.tenantId,
    tenant: row.tenant ? JSON.parse(row.tenant) : undefined,
    refreshTokens: row.refreshTokens?.map((rt: any) => JSON.parse(rt)) || [],
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    lastLoginAt: row.lastLoginAt,
    lastLoginIp: row.lastLoginIp,
    lastLoginDevice: row.lastLoginDevice,
  };
}
