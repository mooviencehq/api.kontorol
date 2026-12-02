import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity('team_members')
export class TeamMember {
  @PrimaryGeneratedColumn('uuid')
  id: string;
  @Column({ type: 'uuid', nullable: true })
  tenantId?: string;
  @Column({ type: 'uuid', nullable: true })
  branchId?: string;
  @Column({ type: 'uuid', nullable: true })
  userId?: string;
  @Column({ type: 'varchar', length: 255, nullable: true })
  userName?: string;
  @Column({ type: 'varchar', length: 255, nullable: true })
  email?: string;
  @Column({ type: 'varchar', length: 255, nullable: true })
  role?: string;
  @Column({ default: 'active' })
  status: string;
  @Column({ type: 'timestamp', nullable: true })
  invitedAt?: Date;
  @Column({ type: 'timestamp', nullable: true })
  joinedAt?: Date;
  @CreateDateColumn()
  createdAt: Date;
  @UpdateDateColumn()
  updatedAt: Date;
}
