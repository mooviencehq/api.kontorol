import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity('team_user_outlets')
@Index('uq_team_user_outlet', ['tenantId', 'userId', 'branchId'], { unique: true })
@Index('idx_team_user_outlets_user', ['tenantId', 'userId'])
@Index('idx_team_user_outlets_branch', ['tenantId', 'branchId'])
export class UserOutletAssignment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  tenantId: string;

  @Column({ type: 'uuid' })
  userId: string;

  @Column({ type: 'uuid' })
  branchId: string;
}
