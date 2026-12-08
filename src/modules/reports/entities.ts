import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity('report_snapshots')
export class ReportSnapshot {
  @PrimaryGeneratedColumn('uuid')
  id: string;
  @Column({ type: 'uuid', nullable: true })
  tenantId?: string;
  @Column({ type: 'uuid', nullable: true })
  branchId?: string;
  @Column({ type: 'varchar', length: 255, nullable: true })
  name?: string;
  @Column({ type: 'varchar', length: 255, nullable: true })
  type?: string;
  @Column({ type: 'json', nullable: true })
  params?: any;
  @Column({ type: 'json', nullable: true })
  result?: any;
  @Column({ default: 'active' })
  status: string;
  @CreateDateColumn()
  createdAt: Date;
  @UpdateDateColumn()
  updatedAt: Date;
}

@Entity('report_schedules')
export class ReportSchedule {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  tenantId: string;

  @Column({ type: 'uuid', nullable: true })
  branchId?: string;

  @Column({ type: 'varchar', length: 255 })
  name: string;

  @Column({ type: 'varchar', length: 50 })
  reportType: string;

  @Column({ type: 'json' })
  recipients: string[];

  @Column({ type: 'varchar', length: 20 })
  recurrence: 'daily' | 'weekly' | 'monthly';

  @Column({ type: 'varchar', length: 100 })
  timezone: string;

  @Column({ type: 'varchar', length: 5 })
  localTime: string;

  @Column({ type: 'int', nullable: true })
  dayOfWeek?: number;

  @Column({ type: 'int', nullable: true })
  dayOfMonth?: number;

  @Column({ type: 'json', nullable: true })
  params?: Record<string, unknown>;

  @Column({ type: 'varchar', length: 20, default: 'configured' })
  status: 'configured' | 'paused';

  @Column({ type: 'varchar', length: 20, default: 'unavailable' })
  deliveryStatus: 'pending' | 'delivered' | 'failed' | 'unavailable';

  @Column({ type: 'timestamp', nullable: true })
  lastDeliveryAt?: Date;

  @Column({ type: 'text', nullable: true })
  lastDeliveryMessage?: string;

  @Column({ type: 'uuid', nullable: true })
  createdBy?: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
