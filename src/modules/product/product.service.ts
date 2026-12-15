import { Branch } from '../../tenant/entities/tenant.entity';
import { ProductVariant } from './entities/product.entity';
import { Injectable, NotFoundException, ConflictException, ForbiddenException, BadRequestException } from '@nestjs/common';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In, Like, ILike, LessThanOrEqual, FindOptionsWhere, Not, IsNull } from 'typeorm';
import { Product } from './entities/product.entity';
import { ProductCategory } from './entities/product-category.entity';
import { ProductBrand } from './entities/product-brand.entity';
import { ProductUnit } from './entities/product-unit.entity';
import { StockTransaction } from './entities/stock-transaction.entity';
import { CreateProductCommand, UpdateProductCommand, StockInCommand, StockOutCommand, StockTransferCommand, StockAdjustmentCommand, RecordDamagedGoodsCommand, RecordExpiredProductsCommand, ProductCreatedEvent, ProductUpdatedEvent, StockInRecordedEvent, StockOutRecordedEvent, StockTransferredEvent, StockAdjustedEvent } from './commands/create-product.command';
import { GetProductsQuery, GetProductByIdQuery, SearchProductsQuery, GetLowStockProductsQuery, GetProductStockByBranchQuery, GetProductCategoriesQuery, GetProductBrandsQuery, GetProductUnitsQuery, GetProductsResult, GetProductByIdResult, SearchProductsResult, GetLowStockProductsResult, GetProductStockByBranchResult, GetProductCategoriesResult, GetProductBrandsResult, GetProductUnitsResult } from './queries/get-products.query';
import { v4 as uuidv4 } from 'uuid';
import { MissedSalesService } from '../missed-sales/missed-sales.service';

export const DEFAULT_UNITS: Array<{ name: string; abbreviation: string; type: ProductUnit['type'] }> = [
  { name: 'Piece', abbreviation: 'pcs', type: 'pieces' },
  { name: 'Pack', abbreviation: 'pack', type: 'pieces' },
  { name: 'Box', abbreviation: 'box', type: 'pieces' },
  { name: 'Carton', abbreviation: 'ctn', type: 'pieces' },
  { name: 'Dozen', abbreviation: 'doz', type: 'pieces' },
  { name: 'Pair', abbreviation: 'pr', type: 'pieces' },
  { name: 'Bottle', abbreviation: 'btl', type: 'pieces' },
  { name: 'Bag', abbreviation: 'bag', type: 'pieces' },
  { name: 'Roll', abbreviation: 'roll', type: 'pieces' },
  { name: 'Sachet', abbreviation: 'sachet', type: 'pieces' },
  { name: 'Tablet', abbreviation: 'tab', type: 'pieces' },
  { name: 'Kilogram', abbreviation: 'kg', type: 'weight' },
  { name: 'Gram', abbreviation: 'g', type: 'weight' },
  { name: 'Litre', abbreviation: 'L', type: 'volume' },
  { name: 'Millilitre', abbreviation: 'ml', type: 'volume' },
  { name: 'Metre', abbreviation: 'm', type: 'length' },
  { name: 'Yard', abbreviation: 'yd', type: 'length' },
]

@Injectable()
export class ProductService {
  constructor(
    private commandDispatcher: CommandBus,
    private queryDispatcher: QueryBus,
    @InjectRepository(Product)
    private productRepo: Repository<Product>,
    @InjectRepository(ProductCategory)
    private categoryRepo: Repository<ProductCategory>,
    @InjectRepository(ProductBrand)
    private brandRepo: Repository<ProductBrand>,
    @InjectRepository(ProductUnit)
    private unitRepo: Repository<ProductUnit>,
    @InjectRepository(StockTransaction)
    private stockTransactionRepo: Repository<StockTransaction>,
    private readonly missedSalesService: MissedSalesService,
  ) {}

  // ─── Product CRUD ──────────────────────────────────────────────────────

  async createProduct(command: CreateProductCommand) {
    const sku = command.sku?.trim() ||
      `${(command.name?.replace(/[^a-zA-Z0-9]/g, '').slice(0, 4).toUpperCase() || 'PRD')}-${uuidv4().replace(/-/g, '').slice(0, 8).toUpperCase()}`
    // Check SKU uniqueness
    // SKUs are unique per outlet: each outlet keeps its own stock row for a SKU.
    const existingSku = await this.productRepo.findOne({
      where: { sku, tenantId: command.tenantId, branchId: command.branchId ? command.branchId : IsNull() },
    });
    if (existingSku) {
      throw new ConflictException(`Product with SKU '${sku}' already exists in this outlet`);
    }

    const product = (this.productRepo as any).create({
      id: uuidv4(),
      tenantId: command.tenantId,
      branchId: command.branchId,
      sku,
      barcode: command.barcode,
      name: command.name,
      description: command.description,
      categoryId: command.categoryId,
      brandId: command.brandId,
      unitId: command.unitId,
      costPrice: command.costPrice,
      sellingPrice: command.sellingPrice,
      markup: command.markup,
      stockQty: command.stockQty,
      reorderPoint: command.reorderPoint,
      minStockQty: command.minStockQty,
      maxStockQty: command.maxStockQty,
      isActive: command.isActive,
      isOnlineVisible: command.isOnlineVisible,
      isOnlinePurchasable: command.isOnlinePurchasable,
      isPrescriptionRequired: command.isPrescriptionRequired,
      isFeatured: command.isFeatured,
      weight: command.weight,
      weightUnit: command.weightUnit,
      dimensions: command.dimensions ? JSON.stringify(command.dimensions) : null,
      expiryDate: command.expiryDate,
      batchNumber: command.batchNumber,
      serialNumber: command.serialNumber,
      images: command.images,
      tags: command.tags,
      attributes: command.attributes,
      bundles: command.bundles,
      createdBy: command.createdBy,
      createdAt: command.createdAt,
    });

    const saved = await this.productRepo.save(product);
    if (Array.isArray(command.variants)) {
      (saved as any).variants = await this.replaceVariants(saved, command.variants);
    }

    // Emit event
    this.emit(new ProductCreatedEvent(
      saved.id,
      saved.tenantId,
      saved.sku,
      saved.name,
      saved.categoryId,
      saved.brandId,
      saved.createdBy,
      saved.createdAt,
    ));

    return saved;
  }

  async updateProduct(command: UpdateProductCommand) {
    const product = await this.productRepo.findOne({ where: { id: command.productId, tenantId: command.tenantId } });
    if (!product) {
      throw new NotFoundException('Product not found');
    }
    const updates: Partial<Product> = {};

    if (command.name !== undefined) updates.name = command.name;
    if (command.description !== undefined) updates.description = command.description;
    if (command.categoryId !== undefined) updates.categoryId = command.categoryId;
    if (command.brandId !== undefined) updates.brandId = command.brandId;
    if (command.unitId !== undefined) updates.unitId = command.unitId;
    if (command.costPrice !== undefined) updates.costPrice = command.costPrice;
    if (command.sellingPrice !== undefined) updates.sellingPrice = command.sellingPrice;
    if (command.markup !== undefined) updates.markup = command.markup;
    if (command.stockQty !== undefined) updates.stockQty = command.stockQty;
    if (command.reorderPoint !== undefined) updates.reorderPoint = command.reorderPoint;
    if (command.minStockQty !== undefined) updates.minStockQty = command.minStockQty;
    if (command.maxStockQty !== undefined) updates.maxStockQty = command.maxStockQty;
    if (command.isActive !== undefined) updates.isActive = command.isActive;
    if (command.isOnlineVisible !== undefined) updates.isOnlineVisible = command.isOnlineVisible;
    if (command.isOnlinePurchasable !== undefined) updates.isOnlinePurchasable = command.isOnlinePurchasable;
    if (command.isPrescriptionRequired !== undefined) updates.isPrescriptionRequired = command.isPrescriptionRequired;
    if (command.isFeatured !== undefined) updates.isFeatured = command.isFeatured;
    if (command.weight !== undefined) updates.weight = command.weight;
    if (command.weightUnit !== undefined) updates.weightUnit = command.weightUnit;
    if (command.dimensions !== undefined) updates.dimensions = JSON.stringify(command.dimensions);
    if (command.images !== undefined) updates.images = command.images;
    if (command.tags !== undefined) updates.tags = command.tags;
    if (command.attributes !== undefined) updates.attributes = command.attributes;
    if (command.bundles !== undefined) updates.bundles = command.bundles;
    if (command.expiryDate !== undefined) updates.expiryDate = command.expiryDate;
    if (command.batchNumber !== undefined) updates.batchNumber = command.batchNumber;
    if (command.serialNumber !== undefined) updates.serialNumber = command.serialNumber;

    await this.productRepo.update(command.productId, updates);
    if (Array.isArray(command.variants)) await this.replaceVariants(product, command.variants);

    const updated = await this.productRepo.findOne({ where: { id: command.productId } });

    // Emit event
    this.emit(new ProductUpdatedEvent(updated.id, updated.tenantId, command.updatedBy, new Date()));

    return updated;
  }

  async deleteProduct(productId: string, tenantId: string) {
    const product = await this.productRepo.findOne({ where: { id: productId, tenantId } });
    if (!product) {
      throw new NotFoundException('Product not found');
    }

    await this.productRepo.delete(productId);
  }

  // ─── Stock Operations ───────────────────────────────────────────────────

  async recordStockIn(command: StockInCommand) {
    const product = await this.productRepo.findOne({ where: { id: command.productId, tenantId: command.tenantId, branchId: command.branchId } });
    if (!product) {
      throw new NotFoundException('Product not found');
    }

    const transaction = (this.stockTransactionRepo as any).create({
      id: uuidv4(),
      tenantId: command.tenantId,
      productId: command.productId,
      branchId: command.branchId,
      type: 'stock_in',
      quantity: command.quantity,
      costPrice: command.costPrice,
      supplierId: command.supplierId,
      purchaseOrderId: command.purchaseOrderId,
      batchNumber: command.batchNumber,
      expiryDate: command.expiryDate,
      serialNumber: command.serialNumber,
      reference: command.reference,
      userId: command.receivedBy,
      notes: command.notes,
      createdAt: command.receivedAt,
    });

    await this.stockTransactionRepo.save(transaction);

    // Update product stock
    product.stockQty += command.quantity;
    product.costPrice = command.costPrice; // Update to latest cost (FIFO/LIFO logic can be added)
    await this.productRepo.save(product);
    if (product.stockQty > 0) {
      await this.missedSalesService.resolveProductMisses(command.tenantId, command.branchId, product);
    }

    // Emit event
    this.emit(new StockInRecordedEvent(
      command.productId,
      command.tenantId,
      command.branchId,
      command.quantity,
      command.costPrice,
      command.receivedBy,
      command.receivedAt,
    ));

    return { productId: command.productId, quantity: command.quantity, newStockQty: product.stockQty };
  }

  async recordStockOut(command: StockOutCommand) {
    const product = await this.productRepo.findOne({ where: { id: command.productId, tenantId: command.tenantId, branchId: command.branchId } });
    if (!product) {
      throw new NotFoundException('Product not found');
    }

    if (product.stockQty < command.quantity) {
      throw new ConflictException(`Insufficient stock. Available: ${product.stockQty}, Requested: ${command.quantity}`);
    }

    const transaction = (this.stockTransactionRepo as any).create({
      id: uuidv4(),
      tenantId: command.tenantId,
      productId: command.productId,
      branchId: command.branchId,
      type: 'stock_out',
      quantity: command.quantity,
      sellingPrice: command.sellingPrice,
      saleId: command.saleId,
      orderId: command.orderId,
      userId: command.adjustedBy,
      notes: command.notes,
      createdAt: new Date(),
    });

    await this.stockTransactionRepo.save(transaction);

    product.stockQty -= command.quantity;
    await this.productRepo.save(product);

    // Emit event
    this.emit(new StockOutRecordedEvent(
      command.productId,
      command.tenantId,
      command.branchId,
      command.quantity,
      command.sellingPrice,
      command.reason,
      command.adjustedBy,
      new Date(),
    ));

    return { productId: command.productId, quantity: command.quantity, newStockQty: product.stockQty };
  }

  /**
   * Variants live in their own table. Accepts the shapes the UI sends
   * ({ name, price, quantity } or { name, sellingPrice, stockQty, ... }); a
   * variant without its own price inherits the product's price.
   */
  private async replaceVariants(product: Product, variants: any[]) {
    const repo = this.productRepo.manager.getRepository(ProductVariant);
    await repo.delete({ productId: product.id });
    const rows = variants
      .filter((v) => v && String(v.name || v.label || '').trim())
      .map((v) => {
        const sellingPrice = Number(v.sellingPrice ?? v.price ?? product.sellingPrice ?? 0);
        const costPrice = Number(v.costPrice ?? v.cost ?? product.costPrice ?? 0);
        const stockQty = Math.max(0, Math.floor(Number(v.stockQty ?? v.quantity ?? v.stock ?? 0)));
        if (!Number.isFinite(sellingPrice) || sellingPrice < 0) throw new BadRequestException(`Invalid price for variant ${v.name}`);
        return repo.create({
          productId: product.id,
          name: String(v.name || v.label).trim().slice(0, 255),
          sku: v.sku ? String(v.sku).slice(0, 100) : undefined,
          barcode: v.barcode ? String(v.barcode).slice(0, 100) : undefined,
          sellingPrice,
          costPrice: Number.isFinite(costPrice) ? costPrice : 0,
          stockQty,
          attributes: v.attributes && typeof v.attributes === 'object' ? v.attributes : {},
        });
      });
    return rows.length ? repo.save(rows) : [];
  }

  async recordStockTransfer(command: StockTransferCommand) {
    if (!command.toBranchId) throw new BadRequestException('Choose the outlet to transfer stock to');
    if (!command.fromBranchId) throw new BadRequestException('Choose the outlet to transfer stock from');
    if (command.toBranchId === command.fromBranchId) throw new BadRequestException('Source and destination outlets must be different');
    const quantity = Number(command.quantity);
    if (!Number.isInteger(quantity) || quantity < 1) throw new BadRequestException('Transfer quantity must be a positive whole number');

    await this.productRepo.manager.transaction(async (manager) => {
      const destination = await manager.getRepository(Branch).findOne({ where: { id: command.toBranchId, tenantId: command.tenantId } });
      if (!destination) throw new BadRequestException('Destination outlet does not belong to this business');
      if ((destination as any).active === false) throw new BadRequestException('Destination outlet is inactive');

      const products = manager.getRepository(Product);
      const fromProduct = await products.findOne({
        where: { id: command.productId, tenantId: command.tenantId, branchId: command.fromBranchId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!fromProduct) throw new NotFoundException('Product not found in source outlet');
      if (fromProduct.stockQty < quantity) {
        throw new ConflictException(`Insufficient stock in source outlet. Available: ${fromProduct.stockQty}, Requested: ${quantity}`);
      }

      // The same item at another outlet is a separate product row with the same SKU.
      let toProduct = fromProduct.sku
        ? await products.findOne({
            where: { tenantId: command.tenantId, branchId: command.toBranchId, sku: fromProduct.sku },
            lock: { mode: 'pessimistic_write' },
          })
        : null;
      if (!toProduct) {
        const { id: _id, createdAt: _c, updatedAt: _u, ...copy } = fromProduct as any;
        toProduct = products.create({ ...copy, id: uuidv4(), branchId: command.toBranchId, stockQty: 0 }) as unknown as Product;
      }

      fromProduct.stockQty -= quantity;
      toProduct.stockQty = Number(toProduct.stockQty || 0) + quantity;
      await products.save([fromProduct, toProduct]);

      const costPrice = command.costPrice ?? fromProduct.costPrice;
      const tx = manager.getRepository(StockTransaction);
      await tx.save(<StockTransaction[]>[
        tx.create({
          id: uuidv4(), tenantId: command.tenantId, productId: fromProduct.id, branchId: command.fromBranchId,
          type: 'transfer_out', quantity, costPrice, reference: command.reference, userId: command.transferredBy,
          notes: command.notes, createdAt: command.transferredAt,
        } as any) as unknown as StockTransaction,
        tx.create({
          id: uuidv4(), tenantId: command.tenantId, productId: toProduct.id, branchId: command.toBranchId,
          type: 'transfer_in', quantity, costPrice, reference: command.reference, userId: command.transferredBy,
          notes: command.notes, createdAt: command.transferredAt,
        } as any) as unknown as StockTransaction,
      ]);
    });

    // Emit event
    this.emit(new StockTransferredEvent(
      command.productId,
      command.tenantId,
      command.fromBranchId,
      command.toBranchId,
      command.quantity,
      command.transferredBy,
      command.transferredAt,
    ));

    return { productId: command.productId, fromBranchId: command.fromBranchId, toBranchId: command.toBranchId, quantity: command.quantity };
  }

  async recordStockAdjustment(command: StockAdjustmentCommand) {
    const product = await this.productRepo.findOne({ where: { id: command.productId, tenantId: command.tenantId, branchId: command.branchId } });
    if (!product) {
      throw new NotFoundException('Product not found');
    }
    if (Number(product.stockQty) + command.quantityChange < 0) {
      throw new ConflictException('Stock adjustment cannot reduce inventory below zero');
    }

    const transaction = (this.stockTransactionRepo as any).create({
      id: uuidv4(),
      tenantId: command.tenantId,
      productId: command.productId,
      branchId: command.branchId,
      type: 'adjustment',
      quantity: command.quantityChange,
      userId: command.adjustedBy,
      notes: command.notes,
      createdAt: new Date(),
    });

    await this.stockTransactionRepo.save(transaction);

    product.stockQty += command.quantityChange;
    await this.productRepo.save(product);
    if (product.stockQty > 0) {
      await this.missedSalesService.resolveProductMisses(command.tenantId, command.branchId, product);
    }

    // Emit event
    this.emit(new StockAdjustedEvent(
      command.productId,
      command.tenantId,
      command.branchId,
      command.quantityChange,
      command.reason,
      command.adjustedBy,
      new Date(),
    ));

    return { productId: command.productId, quantityChange: command.quantityChange, newStockQty: product.stockQty };
  }

  async recordDamagedGoods(command: RecordDamagedGoodsCommand) {
    return this.recordStockAdjustment(new StockAdjustmentCommand(
      command.tenantId,
      command.productId,
      command.branchId,
      -command.quantity,
      `Damaged: ${command.reason}`,
      command.damagedBy,
      new Date(),
      command.notes,
    ));
  }

  async recordExpiredProducts(command: RecordExpiredProductsCommand) {
    return this.recordStockAdjustment(new StockAdjustmentCommand(
      command.tenantId,
      command.productId,
      command.branchId,
      -command.quantity,
      `Expired: ${command.expiryDate}`,
      command.recordedBy,
      new Date(),
      command.notes,
    ));
  }

  // ─── Queries ────────────────────────────────────────────────────────────

  async getProducts(query: GetProductsQuery): Promise<GetProductsResult> {
    const base: FindOptionsWhere<Product> = { tenantId: query.tenantId };

    if (query.categoryId) {
      base.categoryId = query.categoryId;
    }

    if (query.brandId) {
      base.brandId = query.brandId;
    }

    if (query.search) {
      base.name = Like(`%${query.search}%`);
    }

    if (query.onlyOnlineVisible) {
      base.isOnlineVisible = true;
    }

    if (query.onlyAvailable) {
      base.stockQty = Not(0);
    }
    if (String(query.onlyActive).toLowerCase() === 'true') {
      base.isActive = true;
    }

    let where: FindOptionsWhere<Product> | FindOptionsWhere<Product>[];
    if (query.branchId) {
      where = [{ ...base, branchId: query.branchId }, { ...base, branchId: IsNull() }];
    } else {
      where = base;
    }

    const order = {};
    if (query.sortBy === 'name') order['name'] = query.sortOrder === 'asc' ? 'ASC' : 'DESC';
    else if (query.sortBy === 'sku') order['sku'] = query.sortOrder === 'asc' ? 'ASC' : 'DESC';
    else if (query.sortBy === 'createdAt') order['createdAt'] = query.sortOrder === 'asc' ? 'ASC' : 'DESC';
    else if (query.sortBy === 'stockQty') order['stockQty'] = query.sortOrder === 'asc' ? 'ASC' : 'DESC';
    else if (query.sortBy === 'sellingPrice') order['sellingPrice'] = query.sortOrder === 'asc' ? 'ASC' : 'DESC';

    const [products, total] = await this.productRepo.findAndCount({
      where,
      order,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      relations: query.includeVariants ? ['variants'] : [],
    });

    const items = products.map(p => ({
      id: p.id,
      tenantId: p.tenantId,
      branchId: p.branchId,
      sku: p.sku,
      barcode: p.barcode,
      name: p.name,
      description: p.description,
      categoryId: p.categoryId,
      brandId: p.brandId,
      unitId: p.unitId,
      costPrice: p.costPrice,
      sellingPrice: p.sellingPrice,
      markup: p.markup,
      stockQty: p.stockQty,
      reorderPoint: p.reorderPoint,
      minStockQty: p.minStockQty,
      maxStockQty: p.maxStockQty,
      isActive: p.isActive,
      isOnlineVisible: p.isOnlineVisible,
      isOnlinePurchasable: p.isOnlinePurchasable,
      isPrescriptionRequired: p.isPrescriptionRequired,
      isFeatured: p.isFeatured,
      weight: p.weight,
      weightUnit: p.weightUnit,
      images: p.images,
      tags: p.tags,
      attributes: p.attributes,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
      stockValue: p.stockQty * p.costPrice,
      lowStock: p.stockQty <= p.reorderPoint,
    }));

    return {
      products: items,
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.ceil(total / query.limit),
    };
  }

  async getProductById(query: GetProductByIdQuery): Promise<GetProductByIdResult> {
    const product = await this.productRepo.findOne({
      where: { id: query.productId, tenantId: query.tenantId },
      relations: query.includeVariants ? ['variants'] : [],
    });

    if (!product) {
      throw new NotFoundException('Product not found');
    }

    // Get stock history if requested
    let stockHistory: StockTransaction[] = [];
    if (query.includeStockHistory) {
      stockHistory = await this.stockTransactionRepo.find({
        where: { productId: query.productId },
        order: { createdAt: 'DESC' },
      });
    }

    return {
      id: product.id,
      tenantId: product.tenantId,
      branchId: product.branchId,
      sku: product.sku,
      barcode: product.barcode,
      name: product.name,
      description: product.description,
      categoryId: product.categoryId,
      brandId: product.brandId,
      unitId: product.unitId,
      costPrice: product.costPrice,
      sellingPrice: product.sellingPrice,
      markup: product.markup,
      stockQty: product.stockQty,
      reorderPoint: product.reorderPoint,
      minStockQty: product.minStockQty,
      maxStockQty: product.maxStockQty,
      isActive: product.isActive,
      isOnlineVisible: product.isOnlineVisible,
      isOnlinePurchasable: product.isOnlinePurchasable,
      isPrescriptionRequired: product.isPrescriptionRequired,
      isFeatured: product.isFeatured,
      weight: product.weight,
      weightUnit: product.weightUnit,
      dimensions: product.dimensions ? JSON.parse(product.dimensions) : undefined,
      expiryDate: product.expiryDate,
      batchNumber: product.batchNumber,
      serialNumber: product.serialNumber,
      images: product.images,
      tags: product.tags,
      attributes: product.attributes,
      variants: product.variants || [],
      bundles: product.bundles || [],
      stockHistory: stockHistory.map(t => ({
        id: t.id,
        type: t.type,
        quantity: t.quantity,
        costPrice: t.costPrice,
        sellingPrice: t.sellingPrice,
        reference: t.reference,
        branchId: t.branchId,
        fromBranchId: t.fromBranchId,
        toBranchId: t.toBranchId,
        userId: t.userId,
        createdAt: t.createdAt,
        notes: t.notes,
      })) as any,
      createdAt: product.createdAt,
      updatedAt: product.updatedAt,
    };
  }

  async searchProducts(query: SearchProductsQuery): Promise<SearchProductsResult> {
    const where: FindOptionsWhere<Product> = { tenantId: query.tenantId };
    const term = String(query.query ?? '').trim();
    query = { ...query, query: term } as SearchProductsQuery;

    if (query.branchId) {
      where.branchId = query.branchId;
    }

    // Case-insensitive match on name, SKU or barcode; an empty term lists products.
    const [products, total] = await this.productRepo.findAndCount({
      where: term
        ? [
            { ...where, name: ILike(`%${term}%`) },
            { ...where, sku: ILike(`%${term}%`) },
            { ...where, barcode: ILike(`%${term}%`) },
          ]
        : where,
      order: { stockQty: 'DESC' },
      take: query.limit,
    });

    if (query.query.trim()) {
      const branchId = query.branchId;
      if (products.length === 0) {
        await this.missedSalesService.recordSearch(query.tenantId, branchId, query.query, 'Not stocked');
      } else if (products.every((product) => Number(product.stockQty) <= 0)) {
        await this.missedSalesService.recordSearch(query.tenantId, branchId, query.query, 'Out of stock', products[0]);
      } else {
        await this.missedSalesService.resolveSearch(query.tenantId, branchId, query.query);
      }
    }

    return {
      products: products.map(p => ({
        id: p.id,
        sku: p.sku,
        name: p.name,
        barcode: p.barcode,
        sellingPrice: p.sellingPrice,
        stockQty: p.stockQty,
        isActive: p.isActive,
        isOnlineVisible: p.isOnlineVisible,
        matchScore: this.calculateMatchScore(p.name, query.query),
      })),
      total,
    };
  }

  private calculateMatchScore(productName: string, searchTerm: string): number {
    if (!searchTerm) return 0;
    const name = String(productName || '').toLowerCase();
    const term = searchTerm.toLowerCase();

    if (name === term) return 100;
    if (name.startsWith(term)) return 80;
    if (name.includes(term)) return 60;

    // Word matching
    const words = term.split(' ');
    let matchCount = 0;
    for (const word of words) {
      if (name.includes(word)) matchCount++;
    }

    return Math.min(40, (matchCount / words.length) * 40);
  }

  async getLowStockProducts(query: GetLowStockProductsQuery): Promise<GetLowStockProductsResult> {
    // Low = at or below the product's own reorder point (or min stock, or the
    // requested threshold, whichever is highest).
    const qb = this.productRepo.createQueryBuilder('p')
      .where('p.tenantId = :tenantId', { tenantId: query.tenantId })
      .andWhere('p.isActive = true')
      .andWhere('p.stockQty <= GREATEST(COALESCE(p.reorderPoint, 0), COALESCE(p.minStockQty, 0), :threshold)', { threshold: Number(query.threshold) || 0 })
      .orderBy('p.stockQty', 'ASC');
    if (query.branchId) qb.andWhere('p.branchId = :branchId', { branchId: query.branchId });
    if (query.includeOutOfStock === false) qb.andWhere('p.stockQty > 0');
    const [products, total] = await qb.getManyAndCount();

    // Average daily units sold over the last 30 days, for a stock-out estimate.
    const velocity = new Map<string, number>();
    if (products.length) {
      const rows = await this.productRepo.manager.query(
        `SELECT si."productId" AS id, SUM(si.quantity)::float / 30 AS daily
           FROM sale_items si JOIN sales s ON s.id = si."saleId"
          WHERE s."tenantId" = $1 AND s.status IN ('completed', 'active')
            AND s."createdAt" >= NOW() - INTERVAL '30 days' AND si."productId" = ANY($2)
          GROUP BY si."productId"`,
        [query.tenantId, products.map((p) => p.id)],
      ).catch(() => []);
      for (const r of rows) velocity.set(r.id, Number(r.daily) || 0);
    }

    return {
      products: products.map((p) => {
        const qty = Number(p.stockQty) || 0;
        const daily = velocity.get(p.id) || 0;
        return {
          id: p.id,
          sku: p.sku,
          name: p.name,
          branchId: p.branchId,
          stockQty: qty,
          reorderPoint: Number(p.reorderPoint) || 0,
          isLowStock: qty > 0,
          isOutOfStock: qty <= 0,
          daysUntilStockout: qty > 0 && daily > 0 ? Math.floor(qty / daily) : undefined,
        };
      }),
      total,
    };
  }

  async getProductStockByBranch(query: GetProductStockByBranchQuery): Promise<GetProductStockByBranchResult> {
    const products = await this.productRepo.find({
      where: { id: query.productId, tenantId: query.tenantId },
      order: { name: 'ASC' },
    });

    return {
      branches: products.map(p => ({
        branchId: p.branchId || 'main',
        branchName: p.branchId ? this.getBranchName(p.branchId) : 'Main Branch',
        stockQty: p.stockQty,
        costPrice: p.costPrice,
        sellingPrice: p.sellingPrice,
        lastUpdated: p.updatedAt,
      })),
      totalStock: products.reduce((sum, p) => sum + p.stockQty, 0),
    };
  }

  private getBranchName(branchId: string): string {
    // Placeholder: fetch from branch repository
    return 'Branch';
  }

  async getProductCategories(query: GetProductCategoriesQuery): Promise<GetProductCategoriesResult> {
    const where: FindOptionsWhere<ProductCategory> = { tenantId: query.tenantId };

    if (query.parentCategoryId) {
      where.parentId = query.parentCategoryId;
    }

    const [categories, total] = await this.categoryRepo.findAndCount({
      where,
      order: { sortOrder: 'ASC' },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    });

    // Add product counts
    const items = await Promise.all(categories.map(async c => {
      const productCount = await this.productRepo.count({ where: { categoryId: c.id } });
      const childrenCount = await this.categoryRepo.count({ where: { parentId: c.id } });
      return {
        id: c.id,
        tenantId: c.tenantId,
        parentId: c.parentId,
        name: c.name,
        slug: c.slug,
        description: c.description,
        imageUrl: c.imageUrl,
        sortOrder: c.sortOrder,
        productCount,
        childrenCount,
        createdAt: c.createdAt,
      };
    }));

    return { categories: items, total, page: query.page, limit: query.limit };
  }

  async getProductBrands(query: GetProductBrandsQuery): Promise<GetProductBrandsResult> {
    const [brands, total] = await this.brandRepo.findAndCount({
      where: { tenantId: query.tenantId },
      order: { name: 'ASC' },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    });

    // Add product counts
    const items = await Promise.all(brands.map(async b => {
      const productCount = await this.productRepo.count({ where: { brandId: b.id } });
      return {
        id: b.id,
        tenantId: b.tenantId,
        name: b.name,
        slug: b.slug,
        description: b.description,
        logoUrl: b.logoUrl,
        website: b.website,
        productCount,
        createdAt: b.createdAt,
      };
    }));

    return { brands: items, total, page: query.page, limit: query.limit };
  }

  /** Every business gets the common retail units without having to create them. */
  async ensureDefaultUnits(tenantId: string): Promise<void> {
    if (!tenantId) return;
    const count = await this.unitRepo.count({ where: { tenantId } });
    if (count > 0) return;
    await this.unitRepo.createQueryBuilder().insert().into(ProductUnit)
      .values(DEFAULT_UNITS.map((unit) => ({ ...unit, tenantId })) as any)
      .orIgnore().execute();
  }

  async getProductUnits(query: GetProductUnitsQuery): Promise<GetProductUnitsResult> {
    await this.ensureDefaultUnits(query.tenantId);
    const units = await this.unitRepo.find({
      where: { tenantId: query.tenantId },
      order: { name: 'ASC' },
    });

    return { units: units.map(u => ({
      id: u.id,
      tenantId: u.tenantId,
      name: u.name,
      abbreviation: u.abbreviation,
      type: u.type,
      conversionFactor: u.conversionFactor,
      baseUnitId: u.baseUnitId,
      createdAt: u.createdAt,
    })) };
  }

  // ─── Category CRUD ─────────────────────────────────────────────────────

  private slugify(value: string): string {
    return value
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
  }

  async createCategory(tenantId: string, dto: any): Promise<ProductCategory> {
    if (!tenantId) throw new ForbiddenException('Business tenant context is required');
    const name = String(dto?.name ?? '').trim();
    if (!name) throw new ForbiddenException('Category name is required');
    const slug = (dto?.slug ? String(dto.slug).trim() : this.slugify(name)) || this.slugify(name);
    const existing = await this.categoryRepo.findOne({ where: { tenantId, slug } });
    if (existing) throw new ConflictException(`Category with slug '${slug}' already exists`);
    const category = this.categoryRepo.create({
      tenantId,
      name,
      slug,
      description: dto?.description,
      parentId: dto?.parentId,
      imageUrl: dto?.imageUrl,
      sortOrder: Number(dto?.sortOrder ?? 0),
    });
    return this.categoryRepo.save(category);
  }

  async updateCategory(id: string, tenantId: string, dto: any): Promise<ProductCategory> {
    const category = await this.categoryRepo.findOne({ where: { id, tenantId } });
    if (!category) throw new NotFoundException('Category not found');
    if (dto?.name !== undefined) category.name = String(dto.name).trim();
    if (dto?.slug !== undefined) category.slug = String(dto.slug).trim();
    if (dto?.description !== undefined) category.description = dto.description;
    if (dto?.parentId !== undefined) category.parentId = dto.parentId;
    if (dto?.imageUrl !== undefined) category.imageUrl = dto.imageUrl;
    if (dto?.sortOrder !== undefined) category.sortOrder = Number(dto.sortOrder);
    return this.categoryRepo.save(category);
  }

  async deleteCategory(id: string, tenantId: string): Promise<void> {
    const category = await this.categoryRepo.findOne({ where: { id, tenantId } });
    if (!category) throw new NotFoundException('Category not found');
    const productCount = await this.productRepo.count({ where: { categoryId: id } });
    if (productCount > 0) throw new ConflictException('Remove or reassign products in this category before deleting it');
    const childCount = await this.categoryRepo.count({ where: { parentId: id } });
    if (childCount > 0) throw new ConflictException('Delete child categories before deleting this category');
    await this.categoryRepo.delete(id);
  }

  async createBrand(tenantId: string, dto: any): Promise<ProductBrand> {
    if (!tenantId) throw new ForbiddenException('Business tenant context is required');
    const name = String(dto?.name || '').trim();
    if (!name) throw new ForbiddenException('Brand name is required');
    const slug = String(dto?.slug || this.slugify(name)).trim() || this.slugify(name);
    const existing = await this.brandRepo.findOne({ where: { tenantId, slug } });
    if (existing) throw new ConflictException(`Brand '${name}' already exists`);
    return this.brandRepo.save(this.brandRepo.create({
      tenantId,
      name,
      slug,
      description: dto?.description,
      logoUrl: dto?.logoUrl,
      website: dto?.website,
    }));
  }

  async createUnit(tenantId: string, dto: any): Promise<ProductUnit> {
    if (!tenantId) throw new ForbiddenException('Business tenant context is required');
    const name = String(dto?.name || '').trim();
    const abbreviation = String(dto?.abbreviation || '').trim();
    if (!name || !abbreviation) throw new ForbiddenException('Unit name and abbreviation are required');
    const existing = await this.unitRepo.findOne({ where: { tenantId, abbreviation } });
    if (existing) throw new ConflictException(`Unit '${abbreviation}' already exists`);
    return this.unitRepo.save(this.unitRepo.create({
      tenantId,
      name,
      abbreviation,
      type: dto?.type || 'pieces',
      conversionFactor: dto?.conversionFactor,
      baseUnitId: dto?.baseUnitId,
    }));
  }

  // ─── Event Emission ────────────────────────────────────────────────────

  private emit(event: any): void {
    // In production, emit via CQRS event bus to registered handlers
    console.log(`[Event] ${event.constructor.name}: ${JSON.stringify(event)}`);
  }
}
