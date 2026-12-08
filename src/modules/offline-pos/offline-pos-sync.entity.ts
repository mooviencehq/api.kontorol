import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity('offline_pos_syncs')
@Index('uq_offline_pos_sync_tenant_key', ['tenantId', 'idempotencyKey'], { unique: true })
export class OfflinePosSync {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  tenantId: string;

  @Column({ type: 'varchar', length: 100 })
  idempotencyKey: string;

  @Column({ type: 'varchar', length: 64 })
  payloadHash: string;

  @Column({ type: 'uuid' })
  saleId: string;

  @Column({ type: 'jsonb' })
  response: Record<string, any>;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt: Date;
}
