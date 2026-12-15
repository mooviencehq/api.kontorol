import { invalidateUserAccess, invalidateTenantAccess } from '../../common/access-cache';
import { Injectable, NotFoundException, BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, In, Repository } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { User } from '../../auth/entities/user.entity';
import { Branch, Tenant } from '../../tenant/entities/tenant.entity';
import { getPlanDefinition } from '../../core/plans/plans';
import { EmailService } from '../../integrations/email/email.service';
import { buildInviteEmail } from '../../integrations/email/email-template';
import { PermissionService } from '../../core/permissions/permission.service';
import { BusinessRole, BUSINESS_ROLES } from '../../core/roles/roles.enum';
import { UserOutletAssignment } from './user-outlet-assignment.entity';
import {
  CreateTeamDto, UpdateTeamDto,
} from './team.dto';

export interface TeamActor {
  userId: string;
  branchId?: string;
  roles?: BusinessRole[];
  permissions?: string[];
  outletIds?: string[] | null;
  outletRestricted?: boolean;
}

@Injectable()
export class TeamService {
  constructor(
    @InjectRepository(User) private userRepo: Repository<User>,
    @InjectRepository(Tenant) private tenantRepo: Repository<Tenant>,
    @InjectRepository(Branch) private branchRepo: Repository<Branch>,
    @InjectRepository(UserOutletAssignment) private outletAssignmentRepo: Repository<UserOutletAssignment>,
    private emailService: EmailService,
    private permissionService: PermissionService,
  ) {}

  private tenantUsers(tenantId?: string) {
    if (!tenantId) throw new BadRequestException('Tenant context is required');
    return tenantId;
  }

  async findAll(query: any = {}, tenantId?: string, actor?: TeamActor): Promise<any> {
    const tid = this.tenantUsers(tenantId);
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 20;

    const qb = this.userRepo.createQueryBuilder('u').where('u.tenantId = :tenantId', { tenantId: tid });
    const managerOutlets = this.managerOutlets(actor);
    if (managerOutlets) {
      if (managerOutlets.length === 0) {
        qb.andWhere('1 = 0');
      } else {
        qb.andWhere(new Brackets((scoped) => {
          scoped
            .where(
              '(u.branchId IN (:...managerOutlets) OR EXISTS (SELECT 1 FROM team_user_outlets tuo WHERE tuo.tenantId = :tenantId AND tuo.userId = u.id AND tuo.branchId IN (:...managerOutlets))) AND NOT EXISTS (SELECT 1 FROM team_user_outlets outside_outlet WHERE outside_outlet.tenantId = :tenantId AND outside_outlet.userId = u.id AND outside_outlet.branchId NOT IN (:...managerOutlets))',
              { managerOutlets },
            );
        }));
      }
    }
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

  async findOne(id: string, tenantId?: string, actor?: TeamActor): Promise<User> {
    const tid = this.tenantUsers(tenantId);
    const user = await this.userRepo.findOne({ where: { id, tenantId: tid } as any });
    if (!user) throw new NotFoundException(`Team member ${id} not found`);
    await this.assertMemberInManagerScope(user, tenantId!, actor);
    return user;
  }

  async create(dto: CreateTeamDto, tenantId?: string, branchId?: string, actor?: TeamActor): Promise<User> {
    return this.invite(dto, tenantId, branchId, actor?.userId, actor);
  }

  async invite(dto: any, tenantId?: string, branchId?: string, invitedBy?: string, actor?: TeamActor): Promise<any> {
    const tid = this.tenantUsers(tenantId);
    await this.assertMutationActor(tid, actor);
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
    if (!BUSINESS_ROLES.includes(role)) {
      throw new BadRequestException(`Invalid role: ${dto.role}`);
    }
    this.assertRoleAssignmentAllowed(actor, [role]);
    const outletIds: string[] | undefined = dto.branchIds
      ? [...new Set<string>(dto.branchIds)]
      : (branchId ? [branchId] : undefined);
    if (outletIds?.length) {
      await this.validateOutletIds(outletIds, tid);
      this.assertManagerCanAssign(actor, outletIds);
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
      permissionOverrides: null,
      // The invite (with the temporary password) is delivered to this address,
      // so mailbox ownership is already established. Login no longer sends an
      // OTP, so leaving this false would lock invited members out.
      emailVerified: true,
      mfaEnabled: false,
      suspended: false,
      tenantId: tid,
      branchId: outletIds?.[0],
    });
    await this.userRepo.save(user);
    invalidateUserAccess(user.id);
    if (outletIds?.length) {
      await this.outletAssignmentRepo.save(
        outletIds.map((id: string) => this.outletAssignmentRepo.create({ tenantId: tid, userId: user.id, branchId: id })),
      );
    }

    try {
      const { subject, html, text } = buildInviteEmail(firstName, tempPassword);
      await this.emailService.send({ to: email, subject, html, text });
    } catch (error) {
      // Delivery failure should not block the invite; surface in logs only.
    }

    return { record: user, temporaryPassword: tempPassword };
  }

  async updateRole(id: string, dto: any, tenantId?: string, actor?: TeamActor): Promise<any> {
    const user = await this.findOne(id, tenantId, actor);
    await this.assertMutationActor(this.tenantUsers(tenantId), actor);
    const role = (dto.role as BusinessRole) || (dto.roles && dto.roles[0]);
    if (role && !BUSINESS_ROLES.includes(role)) {
      throw new BadRequestException(`Invalid role: ${role}`);
    }
    if (role) {
      this.assertRoleAssignmentAllowed(actor, [role]);
      user.roles = [role];
      user.permissions = this.permissionService.getAllPermissionsForRoles([role]);
      user.permissionOverrides = null;
    }
    if (Array.isArray(dto.roles)) {
      if (dto.roles.some((item) => !BUSINESS_ROLES.includes(item))) {
        throw new BadRequestException('Invalid role in roles');
      }
      this.assertRoleAssignmentAllowed(actor, dto.roles);
      user.roles = dto.roles;
      user.permissions = this.permissionService.getAllPermissionsForRoles(dto.roles);
      user.permissionOverrides = null;
    }
    const saved = await this.userRepo.save(user);
    invalidateUserAccess(user.id);
    return { record: saved };
  }

  async suspend(id: string, tenantId?: string, actor?: TeamActor): Promise<any> {
    const user = await this.findOne(id, tenantId, actor);
    await this.assertMutationActor(this.tenantUsers(tenantId), actor);
    user.suspended = true;
    const saved = await this.userRepo.save(user);
    invalidateUserAccess(user.id);
    return { record: saved };
  }

  async reactivate(id: string, tenantId?: string, actor?: TeamActor): Promise<any> {
    const user = await this.findOne(id, tenantId, actor);
    await this.assertMutationActor(this.tenantUsers(tenantId), actor);
    user.suspended = false;
    const saved = await this.userRepo.save(user);
    invalidateUserAccess(user.id);
    return { record: saved };
  }

  async update(id: string, dto: any, tenantId?: string, actor?: TeamActor): Promise<User> {
    const user = await this.findOne(id, tenantId, actor);
    await this.assertMutationActor(this.tenantUsers(tenantId), actor);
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
      if (!BUSINESS_ROLES.includes(dto.role)) throw new BadRequestException(`Invalid role: ${dto.role}`);
      this.assertRoleAssignmentAllowed(actor, [dto.role]);
      user.roles = [dto.role];
      user.permissions = this.permissionService.getAllPermissionsForRoles(user.roles);
      user.permissionOverrides = null;
    }
    if (dto.branchIds) await this.replaceOutlets(user.id, dto.branchIds, this.tenantUsers(tenantId), actor);
    if (dto.branchIds?.length) user.branchId = dto.branchIds[0];
    invalidateUserAccess(user.id);
    return this.userRepo.save(user);
  }

  async remove(id: string, tenantId?: string, actor?: TeamActor): Promise<void> {
    const user = await this.findOne(id, tenantId, actor);
    await this.assertMutationActor(this.tenantUsers(tenantId), actor);
    await this.userRepo.remove(user);
  }

  async getOutlets(id: string, tenantId?: string, actor?: TeamActor) {
    const user = await this.findOne(id, tenantId, actor);
    const assignments = await this.outletAssignmentRepo.find({
      where: { tenantId: this.tenantUsers(tenantId), userId: user.id },
    });
    const branchIds = assignments.length
      ? assignments.map((assignment) => assignment.branchId)
      : user.branchId
        ? [user.branchId]
        : [];
    return { branchIds, allOutlets: branchIds.length === 0 };
  }

  async replaceOutlets(id: string, branchIds: string[], tenantId?: string, actor?: TeamActor) {
    const tid = this.tenantUsers(tenantId);
    const user = await this.findOne(id, tid, actor);
    await this.assertMutationActor(tid, actor);
    const uniqueIds = [...new Set(branchIds || [])];
    if (uniqueIds.length === 0) throw new BadRequestException('At least one outlet is required');
    await this.validateOutletIds(uniqueIds, tid);
    this.assertManagerCanAssign(actor, uniqueIds);

    await this.userRepo.manager.transaction(async (manager) => {
      const users = manager.getRepository(User);
      const assignments = manager.getRepository(UserOutletAssignment);
      await assignments.delete({ tenantId: tid, userId: user.id });
      await assignments.save(uniqueIds.map((branchId) => assignments.create({ tenantId: tid, userId: user.id, branchId })));
      user.branchId = uniqueIds[0];
      await users.save(user);
      invalidateUserAccess(user.id);
    });

    return { branchIds: uniqueIds, allOutlets: false };
  }

  async getPermissions(id: string, tenantId?: string, actor?: TeamActor) {
    const user = await this.findOne(id, tenantId, actor);
    return {
      rolePermissions: this.permissionService.getAllPermissionsForRoles(user.roles),
      permissionOverrides: user.permissionOverrides,
      permissions: user.permissionOverrides ?? user.permissions ?? [],
    };
  }

  async replacePermissions(id: string, permissions: string[], tenantId?: string, actor?: TeamActor) {
    const tid = this.tenantUsers(tenantId);
    const user = await this.findOne(id, tid, actor);
    await this.assertMutationActor(tid, actor);
    const allowed = this.permissionService.getAllowedPermissionsForRoles(user.roles);
    const allowedSet = new Set(allowed);
    const unique = [...new Set(permissions || [])];
    if (this.permissionService.getAllPermissionsForRoles(user.roles).includes('*')) {
      allowedSet.add('*');
    }
    const invalid = unique.filter((permission) => !allowedSet.has(permission));
    if (invalid.length) {
      throw new BadRequestException(`Permissions exceed the member's role: ${invalid.join(', ')}`);
    }
    if (actor?.userId === user.id
      && actor.roles?.includes(BusinessRole.BUSINESS_OWNER)
      && !unique.includes('team.permissions')) {
      throw new BadRequestException('The business owner must retain team.permissions to manage permission overrides');
    }

    user.permissionOverrides = unique;
    await this.userRepo.save(user);
    invalidateUserAccess(user.id);
    return { rolePermissions: this.permissionService.getAllPermissionsForRoles(user.roles), permissionOverrides: unique, permissions: unique };
  }

  private managerOutlets(actor?: TeamActor): string[] | null {
    if (!actor?.roles?.includes(BusinessRole.BRANCH_MANAGER) || !actor.outletRestricted) return null;
    return actor.outletIds || (actor.branchId ? [actor.branchId] : []);
  }

  private async assertMemberInManagerScope(user: User, tenantId: string, actor?: TeamActor): Promise<void> {
    const managerOutlets = this.managerOutlets(actor);
    if (actor?.roles?.includes(BusinessRole.BRANCH_MANAGER)
      && user.roles?.some((role) => role === BusinessRole.BUSINESS_OWNER || role === BusinessRole.BRANCH_MANAGER)) {
      throw new ForbiddenException('Managers cannot manage owners or other managers');
    }
    if (!managerOutlets) return;
    if (managerOutlets.length === 0) throw new ForbiddenException('No outlet access is assigned');

    const assignments = await this.outletAssignmentRepo.find({
      where: { tenantId, userId: user.id },
    });
    const targetOutlets = assignments.length
      ? assignments.map((assignment) => assignment.branchId)
      : user.branchId
        ? [user.branchId]
        : [];
    if (!targetOutlets.length || targetOutlets.some((branchId) => !managerOutlets.includes(branchId))) {
      throw new ForbiddenException('Team member is outside your outlet scope');
    }
  }

  private async assertMutationActor(tenantId: string, actor?: TeamActor): Promise<void> {
    if (!actor) throw new ForbiddenException('Team management requires an authenticated actor');
    const tenant = await this.tenantRepo.findOne({ where: { id: tenantId } });
    if (!tenant) throw new NotFoundException('Business not found');
    if (actor.roles?.includes(BusinessRole.BUSINESS_OWNER)) {
      if (tenant.ownerId && tenant.ownerId !== actor.userId) {
        throw new ForbiddenException('Only the business owner can manage this team');
      }
      return;
    }
    if (!actor.roles?.includes(BusinessRole.BRANCH_MANAGER)) {
      throw new ForbiddenException('Only the business owner or an authorized manager can manage the team');
    }
  }

  private assertManagerCanAssign(actor: TeamActor | undefined, branchIds: string[]): void {
    const managerOutlets = this.managerOutlets(actor);
    if (managerOutlets && branchIds.some((branchId) => !managerOutlets.includes(branchId))) {
      throw new ForbiddenException('Managers can only assign outlets within their own scope');
    }
  }

  private assertRoleAssignmentAllowed(actor: TeamActor | undefined, roles: BusinessRole[]): void {
    if (actor?.roles?.includes(BusinessRole.BRANCH_MANAGER)
      && roles.some((role) => role === BusinessRole.BUSINESS_OWNER || role === BusinessRole.BRANCH_MANAGER)) {
      throw new ForbiddenException('Managers cannot assign owner or manager roles');
    }
  }

  private async validateOutletIds(branchIds: string[], tenantId: string): Promise<void> {
    const ids = [...new Set(branchIds)];
    const branches = await this.branchRepo.find({ where: { id: In(ids), tenantId } as any });
    if (branches.length !== ids.length) {
      throw new BadRequestException('Every assigned outlet must belong to this business');
    }
  }
}
