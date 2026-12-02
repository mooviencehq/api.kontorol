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
