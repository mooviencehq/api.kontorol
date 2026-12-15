import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomInt } from 'crypto';
import { DataSource, EntityManager, IsNull, Repository } from 'typeorm';
import { ProductCategory } from './entities/product-category.entity';
import { ProductBrand } from './entities/product-brand.entity';
import { ProductUnit } from './entities/product-unit.entity';
import { Branch } from '../../tenant/entities/tenant.entity';
import { Product } from './entities/product.entity';
import { StockTransaction } from './entities/stock-transaction.entity';
import { InventoryCount, InventoryCountLine } from './entities/inventory-count.entity';
import { CreateInventoryCountDto, InventoryCountLineDto, ProductImportDto } from './dto/product-workflow.dto';

type UserScope = { tenantId?: string; branchId?: string; userId?: string };

/** Loose header names (lower-case, letters and digits only) → product field. */
const IMPORT_ALIASES: Record<string, string> = Object.fromEntries(Object.entries({
  name: ['name', 'productname', 'product', 'item', 'itemname', 'title', 'productTitle'],
  sku: ['sku', 'skucode', 'code', 'itemcode', 'productcode', 'stockcode', 'handle'],
  barcode: ['barcode', 'upc', 'ean', 'gtin', 'barcodeno', 'barcodenumber'],
  description: ['description', 'details', 'productdescription', 'bodyhtml', 'body'],
  costPrice: ['costprice', 'cost', 'unitcost', 'purchaseprice', 'buyingprice', 'costperitem'],
  sellingPrice: ['sellingprice', 'price', 'saleprice', 'retailprice', 'unitprice', 'sellprice', 'variantprice', 'amount'],
  stockQty: ['stockqty', 'stock', 'quantity', 'qty', 'qtyonhand', 'onhand', 'inventory', 'stocklevel', 'variantinventoryqty', 'openingstock'],
  reorderPoint: ['reorderpoint', 'reorderlevel', 'minstock', 'lowstockalert', 'reorderqty'],
  category: ['category', 'categoryname', 'productcategory', 'type', 'producttype', 'department', 'group'],
  brand: ['brand', 'brandname', 'vendor', 'manufacturer', 'make'],
  unit: ['unit', 'uom', 'unitofmeasure', 'unitofmeasurement', 'measure'],
  images: ['image', 'images', 'imageurl', 'imagesrc', 'photo', 'picture'],
  tags: ['tags', 'tag', 'keywords', 'labels'],
}).flatMap(([field, aliases]) => aliases.map((alias) => [alias.toLowerCase(), field])));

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

  /**
   * Imports a real-world product CSV (Excel / Google Sheets / other POS exports).
   * Headers are matched loosely ("Product Name", "Selling Price", "Qty"...), unknown
   * columns are ignored, a SKU is generated when missing, prices may contain
   * currency symbols and thousands separators, and Category / Brand / Unit are
   * matched by name and created when new. Validation is all-or-nothing.
   */
  async importCsv(dto: ProductImportDto, scope: UserScope): Promise<any> {
    const tenantId = this.requireTenant(scope.tenantId);
    const branchId = await this.resolveBranch(tenantId, scope.branchId, dto.branchId);
    const parsed = this.parseCsv(dto.csv);
    if (!parsed.headers.length) throw new BadRequestException('CSV must include a header row');

    const columnFor = parsed.headers.map((header) => IMPORT_ALIASES[this.normaliseHeader(header)] || null);
    const ignored = parsed.headers.filter((_, i) => !columnFor[i]);
    const errors: Array<{ row: number; field?: string; message: string }> = [];
    if (!columnFor.includes('name')) errors.push({ row: 1, field: 'name', message: "Missing a product name column (e.g. 'Name' or 'Product Name')" });
    if (!columnFor.includes('sellingPrice')) errors.push({ row: 1, field: 'sellingPrice', message: "Missing a selling price column (e.g. 'Price' or 'Selling Price')" });
    if (errors.length) return { imported: 0, errors, ignoredColumns: ignored };
    if (parsed.rows.length > 5000) throw new BadRequestException('Import at most 5,000 products per file');

    const money = (raw: string) => {
      const cleaned = String(raw ?? '').replace(/[^0-9.\-]/g, '');
      return cleaned === '' ? NaN : Number(cleaned);
    };
    const accepted: Array<Record<string, any> & { row: number }> = [];
    const seenSkus = new Set<string>();
    const seenBarcodes = new Set<string>();
    parsed.rows.forEach((values, index) => {
      const rowNumber = index + 2;
      if (values.every((value) => !String(value).trim())) return;
      const row: Record<string, any> = {};
      columnFor.forEach((field, column) => {
        if (field && row[field] === undefined) row[field] = String(values[column] ?? '').trim();
      });
      if (!row.name) errors.push({ row: rowNumber, field: 'name', message: 'Name is required' });
      if (!row.sku) row.sku = this.generateSku(row.name || 'item', rowNumber);
      const skuKey = String(row.sku).toLowerCase();
      if (seenSkus.has(skuKey)) errors.push({ row: rowNumber, field: 'sku', message: `Duplicate SKU '${row.sku}' in this file` });
      seenSkus.add(skuKey);
      if (row.barcode) {
        if (seenBarcodes.has(row.barcode)) errors.push({ row: rowNumber, field: 'barcode', message: `Duplicate barcode '${row.barcode}' in this file` });
        seenBarcodes.add(row.barcode);
      }
      const selling = money(row.sellingPrice);
      if (!Number.isFinite(selling) || selling < 0) errors.push({ row: rowNumber, field: 'sellingPrice', message: 'Selling price must be a number of 0 or more' });
      row.sellingPrice = selling;
      const cost = row.costPrice ? money(row.costPrice) : 0;
      if (!Number.isFinite(cost) || cost < 0) errors.push({ row: rowNumber, field: 'costPrice', message: 'Cost price must be a number of 0 or more' });
      row.costPrice = cost;
      for (const field of ['stockQty', 'reorderPoint']) {
        const n = row[field] ? money(row[field]) : 0;
        if (!Number.isFinite(n) || n < 0) errors.push({ row: rowNumber, field, message: 'Must be a whole number of 0 or more' });
        row[field] = Math.round(Number.isFinite(n) ? n : 0);
      }
      if (row.images) row.images = String(row.images).split(/[|;\s]+/).filter((url: string) => /^https?:\/\//i.test(url));
      if (row.tags) row.tags = String(row.tags).split(/[|;,]+/).map((t: string) => t.trim()).filter(Boolean);
      accepted.push({ ...row, row: rowNumber });
    });
    if (!accepted.length && !errors.length) errors.push({ row: 2, message: 'The file has no product rows' });

    // SKU and barcode are unique per outlet.
    const skus = accepted.map((row) => String(row.sku));
    const barcodes = accepted.map((row) => row.barcode).filter(Boolean);
    const conflicts = accepted.length ? await this.productRepo.createQueryBuilder('p')
      .where('p.tenantId = :tenantId AND p.branchId = :branchId', { tenantId, branchId })
      .andWhere('(LOWER(p.sku) IN (:...skus) OR p.barcode IN (:...barcodes))', {
        skus: skus.map((s) => s.toLowerCase()),
        barcodes: barcodes.length ? barcodes : [''],
      }).getMany() : [];
    for (const row of accepted) {
      if (conflicts.some((product) => product.sku.toLowerCase() === String(row.sku).toLowerCase())) {
        errors.push({ row: row.row, field: 'sku', message: `SKU '${row.sku}' already exists in this outlet` });
      }
      if (row.barcode && conflicts.some((product) => product.barcode === row.barcode)) {
        errors.push({ row: row.row, field: 'barcode', message: `Barcode '${row.barcode}' already exists in this outlet` });
      }
    }
    if (errors.length) return { imported: 0, errors: errors.slice(0, 200), totalErrors: errors.length, ignoredColumns: ignored };

    const created = { categories: 0, brands: 0, units: 0 };
    await this.dataSource.transaction(async (manager) => {
      const lookups = await this.lookupMaps(manager, tenantId);
      const resolve = async (kind: 'category' | 'brand' | 'unit', raw?: string): Promise<string | undefined> => {
        const label = String(raw || '').trim();
        if (!label) return undefined;
        const key = label.toLowerCase();
        const map = lookups[kind];
        if (map.has(key)) return map.get(key);
        let id: string;
        if (kind === 'unit') {
          const saved = await manager.save(ProductUnit, manager.create(ProductUnit, { tenantId, name: label, abbreviation: label.slice(0, 20), type: 'custom' }));
          id = saved.id; created.units += 1;
        } else {
          const entity = kind === 'category' ? ProductCategory : ProductBrand;
          const slug = this.slugify(label) || `item-${Date.now()}`;
          const repo = manager.getRepository<any>(entity);
          const saved: any = await repo.save(repo.create({ tenantId, name: label, slug }));
          id = saved.id; created[kind === 'category' ? 'categories' : 'brands'] += 1;
        }
        map.set(key, id);
        return id;
      };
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
          reorderPoint: Number(row.reorderPoint) || 0,
          categoryId: await resolve('category', row.category),
          brandId: await resolve('brand', row.brand),
          unitId: await resolve('unit', row.unit),
          images: row.images || [],
          tags: row.tags || [],
          createdBy: scope.userId,
        } as any);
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
    return { imported: accepted.length, errors: [], ignoredColumns: ignored, created };
  }

  private normaliseHeader(header: string): string {
    return header.toLowerCase().replace(/^\uFEFF/, '').replace(/\(.*?\)/g, '').replace(/[^a-z0-9]/g, '');
  }

  private slugify(value: string): string {
    return value.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }

  private generateSku(name: string, row: number): string {
    const stem = name.toUpperCase().replace(/[^A-Z0-9]+/g, '').slice(0, 6) || 'ITEM';
    return `${stem}-${Date.now().toString(36).slice(-4).toUpperCase()}${String(row).padStart(4, '0')}`;
  }

  private async lookupMaps(manager: EntityManager, tenantId: string) {
    const [categories, brands, units] = await Promise.all([
      manager.find(ProductCategory, { where: { tenantId } }),
      manager.find(ProductBrand, { where: { tenantId } }),
      manager.find(ProductUnit, { where: { tenantId } }),
    ]);
    const toMap = (items: Array<{ id: string; name: string; slug?: string; abbreviation?: string }>) => {
      const map = new Map<string, string>();
      for (const item of items) {
        map.set(item.name.toLowerCase(), item.id);
        if (item.slug) map.set(item.slug.toLowerCase(), item.id);
        if (item.abbreviation) map.set(item.abbreviation.toLowerCase(), item.id);
      }
      return map;
    };
    return { category: toMap(categories), brand: toMap(brands), unit: toMap(units) };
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
    const firstLine = csv.split(/\r?\n/, 1)[0] || '';
    const count = (ch: string) => firstLine.split(ch).length - 1;
    const delimiter = count('\t') > count(',') && count('\t') >= count(';') ? '\t' : count(';') > count(',') ? ';' : ',';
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
      } else if (char === delimiter && !quoted) {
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
