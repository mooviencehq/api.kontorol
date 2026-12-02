import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { BusinessSettings } from './entities';
import { UpdateSettingsDto } from './settings.dto';

@Injectable()
export class SettingsService {
  constructor(
    @InjectRepository(BusinessSettings) private settingsRepo: Repository<BusinessSettings>,
  ) {}

  async getSettings(tenantId?: string, branchId?: string): Promise<BusinessSettings> {
    if (!tenantId) throw new BadRequestException('Tenant context is required');

    let rec = await this.settingsRepo.findOne({
      where: { tenantId, ...(branchId ? { branchId } : {}) } as any,
    });

    if (!rec) {
      rec = this.settingsRepo.create({
        id: uuidv4(),
        tenantId,
        branchId,
        currency: 'NGN',
        taxRate: 0,
        timezone: 'Africa/Lagos',
        language: 'en',
        status: 'active',
      });
      rec = await this.settingsRepo.save(rec);
    }
    return rec;
  }

  async updateSettings(dto: UpdateSettingsDto, tenantId?: string, branchId?: string): Promise<BusinessSettings> {
    const rec = await this.getSettings(tenantId, branchId);
    const editable = [
      'currency', 'taxRate', 'receiptTemplate', 'logoUrl', 'timezone', 'language', 'receiptFooter', 'status',
    ];
    for (const key of editable) {
      if ((dto as any)[key] !== undefined) (rec as any)[key] = (dto as any)[key];
    }
    return this.settingsRepo.save(rec);
  }

  async findOne(id: string, tenantId?: string): Promise<BusinessSettings> {
    const rec = await this.settingsRepo.findOne({ where: { id, tenantId } as any });
    if (!rec) throw new NotFoundException(`Settings ${id} not found`);
    return rec;
  }

  async remove(id: string, tenantId?: string): Promise<void> {
    const rec = await this.findOne(id, tenantId);
    await this.settingsRepo.remove(rec);
  }
}
