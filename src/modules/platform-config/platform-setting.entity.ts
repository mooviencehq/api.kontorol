import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

/** Platform-wide settings editable by platform admins. Secrets are encrypted at rest. */
@Entity('platform_settings')
export class PlatformSetting {
  @PrimaryColumn({ type: 'varchar', length: 120 })
  key: string;
  @Column({ type: 'text', nullable: true })
  value: string | null;
  @Column({ type: 'varchar', length: 60, default: 'general' })
  category: string;
  @Column({ type: 'boolean', default: false })
  secret: boolean;
  @Column({ type: 'uuid', nullable: true })
  updatedBy?: string;
  @UpdateDateColumn()
  updatedAt: Date;
}
