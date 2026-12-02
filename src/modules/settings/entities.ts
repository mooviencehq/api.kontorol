import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity('business_settings')
export class BusinessSettings {
  @PrimaryGeneratedColumn('uuid')
  id: string;
  @Column({ type: 'uuid', nullable: true })
  tenantId?: string;
  @Column({ type: 'uuid', nullable: true })
  branchId?: string;
  @Column({ type: 'varchar', length: 255, nullable: true, default: 'NGN' })
  currency?: string;
  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true, default: 0 })
  taxRate?: number;
  @Column({ type: 'text', nullable: true })
  receiptTemplate?: string;
  @Column({ type: 'varchar', length: 255, nullable: true })
  logoUrl?: string;
  @Column({ type: 'varchar', length: 255, nullable: true, default: 'Africa/Lagos' })
  timezone?: string;
  @Column({ type: 'varchar', length: 255, nullable: true, default: 'en' })
  language?: string;
  @Column({ type: 'text', nullable: true })
  receiptFooter?: string;
  @Column({ default: 'active' })
  status: string;
  @CreateDateColumn()
  createdAt: Date;
  @UpdateDateColumn()
  updatedAt: Date;
}
