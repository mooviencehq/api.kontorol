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

  @Column({ type: 'simple-array', default: BusinessRole.BUSINESS_OWNER })
  roles: BusinessRole[];

  @Column({ type: 'simple-array', nullable: true })
  permissions: string[];

  /** When set, this list replaces role permissions and may only narrow them. */
  @Column({ type: 'simple-array', nullable: true })
  permissionOverrides: string[] | null;

  @Column({ type: 'boolean', default: false })
  emailVerified: boolean = false;

  @Column({ type: 'boolean', default: false })
  mfaEnabled: boolean = false;

  /** Set for invited users and anyone whose password was issued by an admin. */
  @Column({ type: 'boolean', default: false })
  mustChangePassword: boolean = false;

  @Column({ type: 'varchar', length: 255, nullable: true })
  mfaSecret: string;

  @Column({ type: 'simple-array', nullable: true })
  mfaRecoveryCodes: string[];

  @Column({ type: 'boolean', default: false })
  suspended: boolean = false;

  @Column({ type: 'varchar', length: 255, nullable: true })
  avatarUrl: string;

  @Column({ type: 'varchar', length: 50, nullable: true })
  phone: string;

  @Column({ type: 'text', nullable: true })
  metadata: string;

  @Column({ type: 'uuid', nullable: true })
  @Index()
  tenantId: string;

  /** Outlet this user works from. Null means access to every outlet. */
  @Column({ type: 'uuid', nullable: true })
  @Index('idx_users_branch')
  branchId: string;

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

  /** SHA-256 of the raw token, used for constant-time lookup. */
  @Column({ type: 'varchar', length: 255, unique: true })
  token: string;

  /** bcrypt hash of the raw token. */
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

/**
 * One-time codes (password reset, email verification).
 * Rows are single-use and expire; the plain code is only ever emailed to the user.
 */
@Entity('verification_codes')
@Index('idx_verification_code', ['code'])
@Index('idx_verification_email_purpose', ['email', 'purpose'])
export class VerificationCode {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 255 })
  email: string;

  @Column({ type: 'varchar', length: 50 })
  purpose: 'password_reset' | 'email_verification' | 'login';

  @Column({ type: 'varchar', length: 10 })
  code: string;

  @Column({ type: 'timestamp' })
  expiresAt: Date;

  @Column({ type: 'timestamp', nullable: true })
  consumedAt: Date;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt: Date;
}
