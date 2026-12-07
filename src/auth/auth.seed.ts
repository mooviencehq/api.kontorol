import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { User } from './entities/user.entity';
import { BusinessRole } from '../core/roles/roles.enum';
import { PermissionService } from '../core/permissions/permission.service';

@Injectable()
export class PlatformAdminSeedService implements OnApplicationBootstrap {
  private readonly logger = new Logger(PlatformAdminSeedService.name);

  constructor(
    @InjectRepository(User)
    private userRepo: Repository<User>,
    private permissionService: PermissionService,
  ) {}

  async onApplicationBootstrap() {
    const enabled =
      process.env.SEED_PLATFORM_ADMIN === 'true' ||
      process.env.NODE_ENV !== 'production';

    if (!enabled) return;

    const email = (process.env.SEED_ADMIN_EMAIL || 'admin@kontorol.com').toLowerCase().trim();
    const password = process.env.SEED_ADMIN_PASSWORD || 'Admin123!';
    const firstName = process.env.SEED_ADMIN_FIRST_NAME || 'Platform';
    const lastName = process.env.SEED_ADMIN_LAST_NAME || 'Admin';

    const existing = await this.userRepo.findOne({ where: { email } });
    if (existing) {
      this.logger.log(`Platform admin already exists: ${email}`);
      return;
    }

    const roles = [BusinessRole.PLATFORM_ADMIN];
    const user = this.userRepo.create({
      email,
      firstName,
      lastName,
      passwordHash: await bcrypt.hash(password, 12),
      roles,
      permissions: this.permissionService.getAllPermissionsForRoles(roles),
      emailVerified: true,
      mfaEnabled: false,
      suspended: false,
      tenantId: null,
    });

    await this.userRepo.save(user);
    this.logger.log('──────────────────────────────────────────────');
    this.logger.log('Seeded platform admin credential:');
    this.logger.log(`  Email:    ${email}`);
    this.logger.log(`  Password: ${password}`);
    this.logger.log('──────────────────────────────────────────────');
  }
}
