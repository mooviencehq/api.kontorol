import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomInt } from 'crypto';
import { DataSource, IsNull, Repository } from 'typeorm';
import { Branch } from '../../tenant/entities/tenant.entity';
import { Product } from './entities/product.entity';
import { StockTransaction } from './entities/stock-transaction.entity';
import { InventoryCount, InventoryCountLine } from './entities/inventory-count.entity';
import { CreateInventoryCountDto, InventoryCountLineDto, ProductImportDto } from './dto/product-workflow.dto';

type UserScope = { tenantId?: string; branchId?: string; userId?: string };

@Injectable()
export class ProductWorkflowService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Product) private readonly productRepo: Repository<Product>,
    @InjectRepository(StockTransaction) private readonly stockRepo: Repository<StockTransaction>,
    @InjectRepository(InventoryCount) private readonly countRepo: Repository<InventoryCount>,
    @InjectRepository(InventoryCountLine) private readonly lineRepo: Repository<InventoryCountLine>,
    @InjectRepository(Branch) private readonly branchRepo: Repository<Branch>,
  ) {}

  async createCount(dto: CreateInventoryCountDto, scope: UserScope): Promise<InventoryCount> {
    const tenantId = this.requireTenant(scope.tenantId);
    const branchId = await this.resolveBranch(tenantId, scope.branchId, dto.branchId);
    return this.countRepo.save(this.countRepo.create({
      tenantId,
      branchId,
      status: dto.status || 'draft',
      notes: dto.notes,
      createdBy: scope.userId,
    }));
  }

  async openCount(id: string, scope: UserScope): Promise<InventoryCount> {
    const tenantId = this.requireTenant(scope.tenantId);
    return this.dataSource.transaction(async (manager) => {
      const count = await manager.findOne(InventoryCount, {
        where: { id, tenantId, ...(scope.branchId ? { branchId: scope.branchId } : {}) },
        lock: { mode: 'pessimistic_write' },
      });
      if (!count) throw new NotFoundException('Inventory count not found');
      if (count.status !== 'draft') throw new ConflictException('Only a draft inventory count can be opened');
      count.status = 'open';
      return manager.save(count);
    });
  }

  async addCountLines(id: string, lines: InventoryCountLineDto[], scope: UserScope): Promise<InventoryCountLine[]> {
    if (!lines.length) throw new BadRequestException('At least one count line is required');
    const tenantId = this.requireTenant(scope.tenantId);
    return this.dataSource.transaction(async (manager) => {
      const count = await manager.findOne(InventoryCount, {
        where: { id, tenantId, ...(scope.branchId ? { branchId: scope.branchId } : {}) },
        lock: { mode: 'pessimistic_write' },
      });
      if (!count) throw new NotFoundException('Inventory count not found');
      if (count.status !== 'open') throw new ConflictException('Count lines can only be recorded on an open count');

      const productIds = lines.map((line) => line.productId);
      if (new Set(productIds).size !== productIds.length) throw new BadRequestException('A product may appear only once per request');
      const saved: InventoryCountLine[] = [];
      for (const line of lines) {
        const product = await manager.findOne(Product, { where: { id: line.productId, tenantId, branchId: count.branchId } });
        if (!product) throw new BadRequestException(`Product ${line.productId} is not available at this outlet`);
        let record = await manager.findOne(InventoryCountLine, { where: { countId: count.id, productId: product.id } });
        if (record) {
          record.countedQuantity = line.countedQuantity;
          record.countedBy = scope.userId;
        } else {
          record = manager.create(InventoryCountLine, {
            countId: count.id,
            tenantId,
            branchId: count.branchId,
            productId: product.id,
            countedQuantity: line.countedQuantity,
            countedBy: scope.userId,
          });
        }
        saved.push(await manager.save(record));
      }
      return saved;
    });
  }

  async getCount(id: string, scope: UserScope): Promise<any> {
    const tenantId = this.requireTenant(scope.tenantId);
    const count = await this.countRepo.findOne({
      where: { id, tenantId, ...(scope.branchId ? { branchId: scope.branchId } : {}) },
    });
    if (!count) throw new NotFoundException('Inventory count not found');
    const lines = await this.lineRepo.find({ where: { countId: count.id, tenantId }, order: { createdAt: 'ASC' } });
    return { ...count, lines };
  }

  async listCounts(scope: UserScope): Promise<InventoryCount[]> {
    const tenantId = this.requireTenant(scope.tenantId);
    return this.countRepo.find({
      where: { tenantId, ...(scope.branchId ? { branchId: scope.branchId } : {}) },
      order: { createdAt: 'DESC' },
    });
  }

  async completeCount(id: string, scope: UserScope): Promise<any> {
    const tenantId = this.requireTenant(scope.tenantId);
    if (!scope.userId) throw new ForbiddenException('User context is required');
    return this.dataSource.transaction(async (manager) => {
      const count = await manager.findOne(InventoryCount, {
        where: { id, tenantId, ...(scope.branchId ? { branchId: scope.branchId } : {}) },
        lock: { mode: 'pessimistic_write' },
      });
      if (!count) throw new NotFoundException('Inventory count not found');
      if (count.status !== 'open') throw new ConflictException('Only an open inventory count can be completed');
      const lines = await manager.find(InventoryCountLine, { where: { countId: id, tenantId } });
      if (!lines.length) throw new BadRequestException('An inventory count must contain at least one line');

      const reconciled = [];
      for (const line of lines) {
        const product = await manager.findOne(Product, {
          where: { id: line.productId, tenantId, branchId: count.branchId },
          lock: { mode: 'pessimistic_write' },
        });
        if (!product) throw new BadRequestException(`Product ${line.productId} is not available at this outlet`);
        const systemQuantity = Number(product.stockQty || 0);
        const variance = line.countedQuantity - systemQuantity;
        if (variance !== 0) {
          product.stockQty = line.countedQuantity;
          await manager.save(product);
          await manager.save(StockTransaction, manager.create(StockTransaction, {
            tenantId,
            productId: product.id,
            branchId: count.branchId,
            type: 'adjustment',
            quantity: variance,
            userId: scope.userId,
            reference: count.id,
            notes: `Physical stock count reconciliation${count.notes ? `: ${count.notes}` : ''}`,
          }));
        }
        line.systemQuantity = systemQuantity;
        line.variance = variance;
        reconciled.push(await manager.save(line));
      }
      count.status = 'completed';
      count.completedBy = scope.userId;
      count.completedAt = new Date();
      const savedCount = await manager.save(count);
      return { ...savedCount, lines: reconciled };
    });
  }

  async generateBarcode(productId: string, scope: UserScope): Promise<{ productId: string; barcode: string }> {
    const tenantId = this.requireTenant(scope.tenantId);
    return this.dataSource.transaction(async (manager) => {
      const product = await manager.findOne(Product, {
        where: { id: productId, tenantId, ...(scope.branchId ? { branchId: scope.branchId } : {}) },
        lock: { mode: 'pessimistic_write' },
      });
      if (!product) throw new NotFoundException('Product not found');
      if (product.barcode) {
        const duplicate = await manager.findOne(Product, { where: { tenantId, barcode: product.barcode } });
        if (duplicate && duplicate.id !== product.id) throw new ConflictException('Product barcode is not unique');
        return { productId, barcode: product.barcode };
      }

      for (let attempt = 0; attempt < 5; attempt += 1) {
        const barcode = this.generateEan13();
        const existing = await manager.findOne(Product, { where: { tenantId, barcode } });
        if (existing) continue;
        product.barcode = barcode;
        const saved = await manager.save(product);
        if (saved.barcode !== barcode) throw new ConflictException('Product barcode could not be persisted');
        return { productId, barcode: saved.barcode };
      }
      throw new ConflictException('Could not generate a unique barcode');
    });
  }

  async importCsv(dto: ProductImportDto, scope: UserScope): Promise<any> {
    const tenantId = this.requireTenant(scope.tenantId);
    const branchId = await this.resolveBranch(tenantId, scope.branchId, dto.branchId);
    const parsed = this.parseCsv(dto.csv);
    if (!parsed.headers.length) throw new BadRequestException('CSV must include a header row');

    const required = ['name', 'sku', 'sellingPrice'];
    const errors: Array<{ row: number; field?: string; message: string }> = [];
    for (const field of required) {
      if (!parsed.headers.includes(field)) errors.push({ row: 1, field, message: `Missing required column '${field}'` });
    }
    const allowed = new Set(['name', 'sku', 'barcode', 'description', 'costPrice', 'sellingPrice', 'stockQty']);
    parsed.headers.forEach((field) => {
      if (!allowed.has(field)) errors.push({ row: 1, field, message: `Unsupported column '${field}'` });
    });

    const accepted: Array<Partial<Product> & { row: number }> = [];
    const seenSkus = new Set<string>();
    const seenBarcodes = new Set<string>();
    parsed.rows.forEach((values, index) => {
      const rowNumber = index + 2;
      if (values.every((value) => !value.trim())) return;
      const row: any = {};
      parsed.headers.forEach((header, column) => { row[header] = (values[column] || '').trim(); });
      if (!row.name) errors.push({ row: rowNumber, field: 'name', message: 'Name is required' });
      if (!row.sku) errors.push({ row: rowNumber, field: 'sku', message: 'SKU is required' });
      if (row.sku) {
        const sku = row.sku.toLowerCase();
        if (seenSkus.has(sku)) errors.push({ row: rowNumber, field: 'sku', message: 'Duplicate SKU in import file' });
        seenSkus.add(sku);
      }
      if (row.barcode) {
        if (seenBarcodes.has(row.barcode)) errors.push({ row: rowNumber, field: 'barcode', message: 'Duplicate barcode in import file' });
        seenBarcodes.add(row.barcode);
      }
      for (const field of ['costPrice', 'sellingPrice']) {
        const value = row[field] === undefined || row[field] === '' ? (field === 'sellingPrice' ? NaN : 0) : Number(row[field]);
        if (!Number.isFinite(value) || value < 0) errors.push({ row: rowNumber, field, message: 'Must be a non-negative number' });
        else row[field] = value;
      }
      const stockQty = row.stockQty === undefined || row.stockQty === '' ? 0 : Number(row.stockQty);
      if (!Number.isInteger(stockQty) || stockQty < 0) errors.push({ row: rowNumber, field: 'stockQty', message: 'Must be a non-negative integer' });
      row.stockQty = stockQty;
      accepted.push({ ...row, row: rowNumber });
    });

    const skus = accepted.map((row) => row.sku).filter(Boolean);
    const barcodes = accepted.map((row) => row.barcode).filter(Boolean);
    const conflicts = await this.productRepo.createQueryBuilder('p')
      .where('p.tenantId = :tenantId', { tenantId })
      .andWhere('(p.sku IN (:...skus) OR p.barcode IN (:...barcodes))', {
        skus: skus.length ? skus : [''],
        barcodes: barcodes.length ? barcodes : [''],
      }).getMany();
    for (const row of accepted) {
      if (conflicts.some((product) => product.sku.toLowerCase() === String(row.sku).toLowerCase())) {
        errors.push({ row: row.row, field: 'sku', message: 'SKU already exists in this tenant' });
      }
      if (row.barcode && conflicts.some((product) => product.barcode === row.barcode)) {
        errors.push({ row: row.row, field: 'barcode', message: 'Barcode already exists in this tenant' });
      }
    }
    if (errors.length) return { imported: 0, errors };

    await this.dataSource.transaction(async (manager) => {
      for (const row of accepted) {
        const product = manager.create(Product, {
          tenantId,
          branchId,
          sku: String(row.sku).trim(),
          barcode: row.barcode || undefined,
          name: String(row.name).trim(),
          description: row.description || undefined,
          costPrice: Number(row.costPrice),
          sellingPrice: Number(row.sellingPrice),
          stockQty: Number(row.stockQty),
          createdBy: scope.userId,
        });
        const saved = await manager.save(product);
        if (Number(saved.stockQty) > 0) {
          await manager.save(StockTransaction, manager.create(StockTransaction, {
            tenantId,
            productId: saved.id,
            branchId,
            type: 'stock_in',
            quantity: saved.stockQty,
            costPrice: saved.costPrice,
            userId: scope.userId,
            reference: 'product_import',
            notes: 'Initial stock from product import',
          }));
        }
      }
    });
    return { imported: accepted.length, errors: [] };
  }

  private requireTenant(tenantId?: string): string {
    if (!tenantId) throw new ForbiddenException('Business tenant context is required');
    return tenantId;
  }

  private async resolveBranch(tenantId: string, userBranchId?: string, requestedBranchId?: string): Promise<string> {
    if (userBranchId && requestedBranchId && userBranchId !== requestedBranchId) {
      throw new ForbiddenException('Branch context does not match the requested outlet');
    }
    const branchId = userBranchId || requestedBranchId;
    if (!branchId) throw new BadRequestException('Outlet context is required');
    const branch = await this.branchRepo.findOne({ where: { id: branchId, tenantId, active: true } });
    if (!branch) throw new BadRequestException('Outlet does not belong to this tenant or is inactive');
    return branchId;
  }

  private generateEan13(): string {
    const body = String(randomInt(0, 1000000000000)).padStart(12, '0');
    const sum = body.split('').reduce((total, digit, index) => total + Number(digit) * (index % 2 === 0 ? 1 : 3), 0);
    return `${body}${(10 - (sum % 10)) % 10}`;
  }

  private parseCsv(csv: string): { headers: string[]; rows: string[][] } {
    if (!csv.trim()) throw new BadRequestException('CSV content is required');
    const records: string[][] = [];
    let row: string[] = [];
    let value = '';
    let quoted = false;
    for (let index = 0; index < csv.length; index += 1) {
      const char = csv[index];
      if (char === '"' && quoted && csv[index + 1] === '"') {
        value += '"';
        index += 1;
      } else if (char === '"') {
        quoted = !quoted;
      } else if (char === ',' && !quoted) {
        row.push(value);
        value = '';
      } else if ((char === '\n' || char === '\r') && !quoted) {
        if (char === '\r' && csv[index + 1] === '\n') index += 1;
        row.push(value);
        records.push(row);
        row = [];
        value = '';
      } else {
        value += char;
      }
    }
    if (quoted) throw new BadRequestException('CSV contains an unterminated quoted field');
    if (value.length || row.length) {
      row.push(value);
      records.push(row);
    }
    const headers = (records.shift() || []).map((header) => header.trim().replace(/^\uFEFF/, ''));
    if (headers.some((header) => !header) || new Set(headers).size !== headers.length) {
      throw new BadRequestException('CSV headers must be non-empty and unique');
    }
    const rows = records.filter((record) => record.some((field) => field.trim()));
    rows.forEach((record, index) => {
      if (record.length > headers.length) throw new BadRequestException(`CSV row ${index + 2} has more fields than the header`);
    });
    return { headers, rows };
  }
}
