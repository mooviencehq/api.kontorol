import { Injectable, NotFoundException, BadRequestException, ConflictException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { User } from '../../auth/entities/user.entity';
import { Tenant } from '../../tenant/entities/tenant.entity';
import { getPlanDefinition } from '../../core/plans/plans';
import { EmailService } from '../../integrations/email/email.service';
import { buildInviteEmail } from '../../integrations/email/email-template';
import { PermissionService } from '../../core/permissions/permission.service';
import { BusinessRole } from '../../core/roles/roles.enum';
import {
  CreateTeamDto, UpdateTeamDto,
} from './team.dto';

@Injectable()
export class TeamService {
  constructor(
    @InjectRepository(User) private userRepo: Repository<User>,
    @InjectRepository(Tenant) private tenantRepo: Repository<Tenant>,
    private emailService: EmailService,
    private permissionService: PermissionService,
  ) {}

  private tenantUsers(tenantId?: string) {
    if (!tenantId) throw new BadRequestException('Tenant context is required');
    return tenantId;
  }

  async findAll(query: any = {}, tenantId?: string): Promise<any> {
    const tid = this.tenantUsers(tenantId);
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 20;

    const qb = this.userRepo.createQueryBuilder('u').where('u.tenantId = :tenantId', { tenantId: tid });
    if (query.role) qb.andWhere(':role = ANY(u.roles)', { role: query.role });
    if (query.status === 'suspended') qb.andWhere('u.suspended = true');
    if (query.status === 'active') qb.andWhere('u.suspended = false');
    if (query.search) {
      qb.andWhere('(LOWER(u.firstName) LIKE :s OR LOWER(u.lastName) LIKE :s OR LOWER(u.email) LIKE :s)', {
        s: `%${String(query.search).toLowerCase()}%`,
      });
    }

    const [items, total] = await qb
      .orderBy('u.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return { items, total, page, limit, totalPages: Math.ceil(total / limit) || 1 };
  }

  async findOne(id: string, tenantId?: string): Promise<User> {
    const tid = this.tenantUsers(tenantId);
    const user = await this.userRepo.findOne({ where: { id, tenantId: tid } as any });
    if (!user) throw new NotFoundException(`Team member ${id} not found`);
    return user;
  }

  async create(dto: CreateTeamDto, tenantId?: string, branchId?: string): Promise<User> {
    return this.invite(dto, tenantId, branchId);
  }

  async invite(dto: any, tenantId?: string, branchId?: string, invitedBy?: string): Promise<any> {
    const tid = this.tenantUsers(tenantId);
    const email = String(dto.email || '').toLowerCase().trim();
    if (!email) throw new BadRequestException('Email is required');

    const existing = await this.userRepo.findOne({ where: { email } });
    if (existing) throw new ConflictException('A user with this email already exists');

    const tenant = await this.tenantRepo.findOne({ where: { id: tid } });
    if (!tenant) throw new NotFoundException('Business not found');
    const plan = getPlanDefinition(tenant.plan);
    if (plan.limits.users !== null) {
      const memberCount = await this.userRepo.count({ where: { tenantId: tid } as any });
      if (memberCount >= plan.limits.users) {
        throw new BadRequestException(
          `The ${plan.name} plan allows ${plan.limits.users} team members. Upgrade your plan to invite more.`,
        );
      }
    }

    const role = (dto.role as BusinessRole) || BusinessRole.CASHIER;
    if (!Object.values(BusinessRole).includes(role)) {
      throw new BadRequestException(`Invalid role: ${dto.role}`);
    }

    let firstName = dto.firstName;
    let lastName = dto.lastName;
    if (!firstName && dto.userName) {
      const parts = String(dto.userName).trim().split(/\s+/);
      firstName = parts[0] || 'Team';
      lastName = parts.slice(1).join(' ') || 'Member';
    }
    firstName = firstName || 'Team';
    lastName = lastName || 'Member';

    const tempPassword = uuidv4().replace(/-/g, '').slice(0, 12);
    const passwordHash = await bcrypt.hash(tempPassword, 12);

    const user = this.userRepo.create({
      id: uuidv4(),
      email,
      firstName,
      lastName,
      passwordHash,
      roles: [role],
      permissions: this.permissionService.getAllPermissionsForRoles([role]),
      emailVerified: false,
      mfaEnabled: false,
      suspended: false,
      tenantId: tid,
    });
    await this.userRepo.save(user);

    try {
      const { subject, html, text } = buildInviteEmail(firstName, tempPassword);
      await this.emailService.send({ to: email, subject, html, text });
    } catch (error) {
      // Delivery failure should not block the invite; surface in logs only.
    }

    return { record: user, temporaryPassword: tempPassword };
  }

  async updateRole(id: string, dto: any, tenantId?: string): Promise<any> {
    const user = await this.findOne(id, tenantId);
    const role = (dto.role as BusinessRole) || (dto.roles && dto.roles[0]);
    if (role && !Object.values(BusinessRole).includes(role)) {
      throw new BadRequestException(`Invalid role: ${role}`);
    }
    if (role) {
      user.roles = [role];
      user.permissions = this.permissionService.getAllPermissionsForRoles([role]);
    }
    if (Array.isArray(dto.roles)) {
      user.roles = dto.roles;
      user.permissions = this.permissionService.getAllPermissionsForRoles(dto.roles);
    }
    const saved = await this.userRepo.save(user);
    return { record: saved };
  }

  async suspend(id: string, tenantId?: string): Promise<any> {
    const user = await this.findOne(id, tenantId);
    user.suspended = true;
    const saved = await this.userRepo.save(user);
    return { record: saved };
  }

  async reactivate(id: string, tenantId?: string): Promise<any> {
    const user = await this.findOne(id, tenantId);
    user.suspended = false;
    const saved = await this.userRepo.save(user);
    return { record: saved };
  }

  async update(id: string, dto: any, tenantId?: string): Promise<User> {
    const user = await this.findOne(id, tenantId);
    const editable = ['firstName', 'lastName', 'email', 'phone', 'avatarUrl', 'status'];
    for (const key of editable) {
      if (dto[key] !== undefined) (user as any)[key] = dto[key];
    }
    if (dto.userName) {
      const parts = String(dto.userName).trim().split(/\s+/);
      user.firstName = parts[0] || user.firstName;
      user.lastName = parts.slice(1).join(' ') || user.lastName;
    }
    if (dto.role) {
      await this.updateRole(id, { role: dto.role }, tenantId);
    }
    return this.userRepo.save(user);
  }

  async remove(id: string, tenantId?: string): Promise<void> {
    const user = await this.findOne(id, tenantId);
    await this.userRepo.remove(user);
  }
}
