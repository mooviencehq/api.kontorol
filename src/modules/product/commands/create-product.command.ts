/**
 * Product Module - CQRS Commands
 * 
 * Pattern: Commands mutate state, Queries read state.
 * Commands are handled by command handlers, emit events.
 * This follows the CQRS pattern the user requested.
 */

// ─── Create Product ─────────────────────────────────────────────────────

export class CreateProductCommand {
  constructor(
    public readonly tenantId: string = '',
    public readonly branchId?: string,
    public readonly sku: string = '',
    public readonly barcode?: string,
    public readonly name: string = '',
    public readonly description?: string,
    public readonly categoryId?: string,
    public readonly brandId?: string,
    public readonly unitId?: string,
    public readonly costPrice: number = 0,
    public readonly sellingPrice: number = 0,
    public readonly markup: number = 0,
    public readonly stockQty: number = 0,
    public readonly reorderPoint: number = 0,
    public readonly minStockQty: number = 0,
    public readonly maxStockQty: number = 0,
    public readonly isOnlineVisible: boolean = false,
    public readonly isOnlinePurchasable: boolean = false,
    public readonly isPrescriptionRequired: boolean = false,
    public readonly isFeatured: boolean = false,
    public readonly weight?: number,
    public readonly weightUnit?: string,
    public readonly dimensions?: { length: number; width: number; height: number },
    public readonly expiryDate?: Date,
    public readonly batchNumber?: string,
    public readonly serialNumber?: string,
    public readonly images: string[] = [],
    public readonly tags: string[] = [],
    public readonly attributes: Record<string, any> = {},
    public readonly variants: ProductVariant[] = [],
    public readonly bundles: ProductBundle[] = [],
    public readonly createdAt: Date = new Date(),
    public readonly createdBy?: string,
    public readonly isActive: boolean = true,
  ) {}
}

export interface ProductVariant {
  id: string;
  name: string;
  sku?: string;
  barcode?: string;
  costPrice: number;
  sellingPrice: number;
  stockQty: number;
  attributes: Record<string, any>;
}

export interface ProductBundle {
  id: string;
  productId: string;
  quantity: number;
  discount: number;
}

// ─── Update Product ─────────────────────────────────────────────────────

export class UpdateProductCommand {
  constructor(
    public readonly productId: string,
    public readonly tenantId: string,
    public readonly name?: string,
    public readonly description?: string,
    public readonly categoryId?: string,
    public readonly brandId?: string,
    public readonly unitId?: string,
    public readonly costPrice?: number,
    public readonly sellingPrice?: number,
    public readonly markup?: number,
    public readonly stockQty?: number,
    public readonly reorderPoint?: number,
    public readonly minStockQty?: number,
    public readonly maxStockQty?: number,
    public readonly isOnlineVisible?: boolean,
    public readonly isOnlinePurchasable?: boolean,
    public readonly isPrescriptionRequired?: boolean,
    public readonly isFeatured?: boolean,
    public readonly weight?: number,
    public readonly weightUnit?: string,
    public readonly dimensions?: { length: number; width: number; height: number },
    public readonly images?: string[],
    public readonly tags?: string[],
    public readonly attributes?: Record<string, any>,
    public readonly variants?: ProductVariant[],
    public readonly bundles?: ProductBundle[],
    public readonly expiryDate?: Date,
    public readonly batchNumber?: string,
    public readonly serialNumber?: string,
    public readonly updatedBy?: string,
    public readonly isActive?: boolean,
  ) {}
}

// ─── Stock In (Receive Stock) ──────────────────────────────────────────

export class StockInCommand {
  constructor(
    public readonly tenantId: string,
    public readonly productId: string,
    public readonly branchId: string,
    public readonly quantity: number,
    public readonly costPrice: number,
    public readonly supplierId?: string,
    public readonly purchaseOrderId?: string,
    public readonly batchNumber?: string,
    public readonly expiryDate?: Date,
    public readonly serialNumber?: string,
    public readonly reference?: string,
    public readonly receivedBy?: string,
    public readonly receivedAt: Date = new Date(),
    public readonly notes?: string,
  ) {}
}

// ─── Stock Out (Sell/Dispatch Stock) ────────────────────────────────────

export class StockOutCommand {
  constructor(
    public readonly tenantId: string,
    public readonly productId: string,
    public readonly branchId: string,
    public readonly quantity: number,
    public readonly sellingPrice: number,
    public readonly saleId?: string,
    public readonly orderId?: string,
    public readonly transferredFromBranchId?: string,
    public readonly adjustedBy?: string,
    public readonly adjustedAt: Date = new Date(),
    public readonly reason?: string,
    public readonly notes?: string,
  ) {}
}

// ─── Stock Transfer ─────────────────────────────────────────────────────

export class StockTransferCommand {
  constructor(
    public readonly tenantId: string,
    public readonly productId: string,
    public readonly fromBranchId: string,
    public readonly toBranchId: string,
    public readonly quantity: number,
    public readonly costPrice: number,
    public readonly reference?: string,
    public readonly transferredBy?: string,
    public readonly transferredAt: Date = new Date(),
    public readonly notes?: string,
  ) {}
}

// ─── Stock Adjustment ───────────────────────────────────────────────────

export class StockAdjustmentCommand {
  constructor(
    public readonly tenantId: string,
    public readonly productId: string,
    public readonly branchId: string,
    public readonly quantityChange: number, // positive = add, negative = remove
    public readonly reason: string,
    public readonly adjustedBy?: string,
    public readonly adjustedAt: Date = new Date(),
    public readonly notes?: string,
  ) {}
}

// ─── Damaged Goods ──────────────────────────────────────────────────────

export class RecordDamagedGoodsCommand {
  constructor(
    public readonly tenantId: string,
    public readonly productId: string,
    public readonly branchId: string,
    public readonly quantity: number,
    public readonly reason: string,
    public readonly damagedBy?: string,
    public readonly damagedAt: Date = new Date(),
    public readonly notes?: string,
  ) {}
}

// ─── Expired Products ───────────────────────────────────────────────────

export class RecordExpiredProductsCommand {
  constructor(
    public readonly tenantId: string,
    public readonly productId: string,
    public readonly branchId: string,
    public readonly quantity: number,
    public readonly expiryDate: Date,
    public readonly recordedBy?: string,
    public readonly recordedAt: Date = new Date(),
    public readonly notes?: string,
  ) {}
}

// ─── Product Events ─────────────────────────────────────────────────────

export class ProductCreatedEvent {
  constructor(
    public readonly productId: string,
    public readonly tenantId: string,
    public readonly sku: string,
    public readonly name: string,
    public readonly categoryId?: string,
    public readonly brandId?: string,
    public readonly createdBy?: string,
    public readonly createdAt: Date = new Date(),
  ) {}
}

export class ProductUpdatedEvent {
  constructor(
    public readonly productId: string,
    public readonly tenantId: string,
    public readonly updatedBy?: string,
    public readonly updatedAt: Date = new Date(),
  ) {}
}

export class StockInRecordedEvent {
  constructor(
    public readonly productId: string,
    public readonly tenantId: string,
    public readonly branchId: string,
    public readonly quantity: number,
    public readonly costPrice: number,
    public readonly recordedBy?: string,
    public readonly recordedAt: Date = new Date(),
  ) {}
}

export class StockOutRecordedEvent {
  constructor(
    public readonly productId: string,
    public readonly tenantId: string,
    public readonly branchId: string,
    public readonly quantity: number,
    public readonly sellingPrice: number,
    public readonly reason?: string,
    public readonly recordedBy?: string,
    public readonly recordedAt: Date = new Date(),
  ) {}
}

export class StockTransferredEvent {
  constructor(
    public readonly productId: string,
    public readonly tenantId: string,
    public readonly fromBranchId: string,
    public readonly toBranchId: string,
    public readonly quantity: number,
    public readonly transferredBy?: string,
    public readonly transferredAt: Date = new Date(),
  ) {}
}

export class StockAdjustedEvent {
  constructor(
    public readonly productId: string,
    public readonly tenantId: string,
    public readonly branchId: string,
    public readonly quantityChange: number,
    public readonly reason: string,
    public readonly adjustedBy?: string,
    public readonly adjustedAt: Date = new Date(),
  ) {}
}
