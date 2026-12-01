import { Injectable, NotFoundException } from '@nestjs/common';
import { v4 as uuidv4 } from 'uuid';

export interface PlatformAdminRecord {
  id: string;
  tenantId?: string;
  branchId?: string;
  name: string;
  description?: string;
  status: string;
  createdAt: string;
  updatedAt: string;
}

@Injectable()
export class PlatformAdminService {
  private store: PlatformAdminRecord[] = [];

  async create(dto: any): Promise<PlatformAdminRecord> {
    const now = new Date().toISOString();
    const rec: PlatformAdminRecord = {
      id: uuidv4(),
      tenantId: dto.tenantId,
      branchId: dto.branchId,
      name: dto.name,
      description: dto.description,
      status: dto.status || 'active',
      createdAt: now,
      updatedAt: now,
    };
    this.store.push(rec);
    return rec;
  }

  async findAll(query: any = {}): Promise<{ items: PlatformAdminRecord[]; total: number; page: number; limit: number; totalPages: number }> {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 20;
    let items = [...this.store];
    if (query.tenantId) items = items.filter((i) => i.tenantId === query.tenantId);
    if (query.search) items = items.filter((i) => i.name.toLowerCase().includes(String(query.search).toLowerCase()));
    const total = items.length;
    const start = (page - 1) * limit;
    const paged = items.slice(start, start + limit);
    return { items: paged, total, page, limit, totalPages: Math.ceil(total / limit) || 1 };
  }

  async findOne(id: string): Promise<PlatformAdminRecord> {
    const rec = this.store.find((i) => i.id === id);
    if (!rec) throw new NotFoundException(`Platform admin ${id} not found`);
    return rec;
  }

  async update(id: string, dto: any): Promise<PlatformAdminRecord> {
    const rec = await this.findOne(id);
    if (dto.name !== undefined) rec.name = dto.name;
    if (dto.description !== undefined) rec.description = dto.description;
    if (dto.status !== undefined) rec.status = dto.status;
    rec.updatedAt = new Date().toISOString();
    return rec;
  }

  async remove(id: string): Promise<void> {
    const idx = this.store.findIndex((i) => i.id === id);
    if (idx === -1) throw new NotFoundException(`Platform admin ${id} not found`);
    this.store.splice(idx, 1);
  }

  async stats(): Promise<any> {
    return { total: this.store.length, active: this.store.filter((i) => i.status === 'active').length };
  }
}
