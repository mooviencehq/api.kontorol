/**
 * Product Module - CQRS Queries
 */

// ─── Get Products ────────────────────────────────────────────────────────

export class GetProductsQuery {
  constructor(
    public readonly tenantId: string,
    public readonly branchId?: string,
    public readonly categoryId?: string,
    public readonly brandId?: string,
    public readonly search?: string,
    public readonly page: number = 1,
    public readonly limit: number = 50,
    public readonly sortBy: 'name' | 'sku' | 'createdAt' | 'stockQty' | 'sellingPrice' = 'name',
    public readonly sortOrder: 'asc' | 'desc' = 'asc',
    public readonly includeVariants: boolean = false,
    public readonly includeStock: boolean = true,
    public readonly onlyOnlineVisible: boolean = false,
    public readonly onlyAvailable: boolean = false,
    public readonly onlyActive: boolean = false,
  ) {}
}

export interface GetProductsResult {
  products: ProductListItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface ProductListItem {
  id: string;
  tenantId: string;
  branchId?: string;
  sku: string;
  barcode?: string;
  name: string;
  description?: string;
  categoryId?: string;
  categoryName?: string;
  brandId?: string;
  brandName?: string;
  unitId?: string;
  unitName?: string;
  costPrice: number;
  sellingPrice: number;
  markup: number;
  stockQty: number;
  reorderPoint: number;
  minStockQty: number;
  maxStockQty: number;
  isActive: boolean;
  isOnlineVisible: boolean;
  isOnlinePurchasable: boolean;
  isPrescriptionRequired: boolean;
  isFeatured: boolean;
  weight?: number;
  weightUnit?: string;
  images: string[];
  tags: string[];
  attributes: Record<string, any>;
  createdAt: Date;
  updatedAt: Date;
  stockValue?: number;
  lowStock?: boolean;
}

// ─── Get Product by ID ───────────────────────────────────────────────────

export class GetProductByIdQuery {
  constructor(
    public readonly productId: string,
    public readonly tenantId: string,
    public readonly includeVariants: boolean = true,
    public readonly includeStockHistory: boolean = false,
  ) {}
}

export interface GetProductByIdResult {
  id: string;
  tenantId: string;
  branchId?: string;
  sku: string;
  barcode?: string;
  name: string;
  description?: string;
  categoryId?: string;
  categoryName?: string;
  brandId?: string;
  brandName?: string;
  unitId?: string;
  unitName?: string;
  costPrice: number;
  sellingPrice: number;
  markup: number;
  stockQty: number;
  reorderPoint: number;
  minStockQty: number;
  maxStockQty: number;
  isActive: boolean;
  isOnlineVisible: boolean;
  isOnlinePurchasable: boolean;
  isPrescriptionRequired: boolean;
  isFeatured: boolean;
  weight?: number;
  weightUnit?: string;
  dimensions?: { length: number; width: number; height: number };
  expiryDate?: Date;
  batchNumber?: string;
  serialNumber?: string;
  images: string[];
  tags: string[];
  attributes: Record<string, any>;
  variants: ProductVariantInfo[];
  bundles: ProductBundleInfo[];
  stockHistory: StockHistoryEntry[];
  createdAt: Date;
  updatedAt: Date;
}

export interface ProductVariantInfo {
  id: string;
  name: string;
  sku?: string;
  barcode?: string;
  costPrice: number;
  sellingPrice: number;
  stockQty: number;
  attributes: Record<string, any>;
}

export interface ProductBundleInfo {
  id: string;
  productId: string;
  name: string;
  quantity: number;
  discount: number;
}

export interface StockHistoryEntry {
  id: string;
  type: 'stock_in' | 'stock_out' | 'transfer' | 'adjustment' | 'damaged' | 'expired';
  quantity: number;
  costPrice?: number;
  sellingPrice?: number;
  reference?: string;
  branchId?: string;
  fromBranchId?: string;
  toBranchId?: string;
  userId?: string;
  createdAt: Date;
  notes?: string;
}

// ─── Search Products ──────────────────────────────────────────────────────

export class SearchProductsQuery {
  constructor(
    public readonly tenantId: string,
    public readonly query: string,
    public readonly branchId?: string,
    public readonly limit: number = 20,
  ) {}
}

export interface SearchProductsResult {
  products: ProductSearchResult[];
  total: number;
}

export interface ProductSearchResult {
  id: string;
  sku: string;
  name: string;
  barcode?: string;
  sellingPrice: number;
  stockQty: number;
  isActive: boolean;
  isOnlineVisible: boolean;
  matchScore: number;
}

// ─── Get Low Stock Products ───────────────────────────────────────────────

export class GetLowStockProductsQuery {
  constructor(
    public readonly tenantId: string,
    public readonly branchId?: string,
    public readonly includeOutOfStock: boolean = true,
    public readonly threshold?: number,
  ) {}
}

export interface GetLowStockProductsResult {
  products: LowStockProduct[];
  total: number;
}

export interface LowStockProduct {
  id: string;
  sku: string;
  name: string;
  branchId?: string;
  stockQty: number;
  reorderPoint: number;
  isLowStock: boolean;
  isOutOfStock: boolean;
  daysUntilStockout?: number;
}

// ─── Get Product Stock by Branch ─────────────────────────────────────────

export class GetProductStockByBranchQuery {
  constructor(
    public readonly productId: string,
    public readonly tenantId: string,
  ) {}
}

export interface GetProductStockByBranchResult {
  branches: ProductBranchStock[];
  totalStock: number;
}

export interface ProductBranchStock {
  branchId: string;
  branchName?: string;
  stockQty: number;
  costPrice: number;
  sellingPrice: number;
  lastUpdated: Date;
}

// ─── Get Product Categories ───────────────────────────────────────────────

export class GetProductCategoriesQuery {
  constructor(
    public readonly tenantId: string,
    public readonly parentCategoryId?: string,
    public readonly page: number = 1,
    public readonly limit: number = 100,
  ) {}
}

export interface GetProductCategoriesResult {
  categories: ProductCategory[];
  total: number;
  page: number;
  limit: number;
}

export interface ProductCategory {
  id: string;
  tenantId: string;
  parentId?: string;
  name: string;
  slug: string;
  description?: string;
  imageUrl?: string;
  sortOrder: number;
  productCount: number;
  childrenCount: number;
  createdAt: Date;
}

// ─── Get Product Brands ───────────────────────────────────────────────────

export class GetProductBrandsQuery {
  constructor(
    public readonly tenantId: string,
    public readonly page: number = 1,
    public readonly limit: number = 100,
  ) {}
}

export interface GetProductBrandsResult {
  brands: ProductBrand[];
  total: number;
  page: number;
  limit: number;
}

export interface ProductBrand {
  id: string;
  tenantId: string;
  name: string;
  slug: string;
  description?: string;
  logoUrl?: string;
  website?: string;
  productCount: number;
  createdAt: Date;
}

// ─── Get Product Units ────────────────────────────────────────────────────

export class GetProductUnitsQuery {
  constructor(
    public readonly tenantId: string,
  ) {}
}

export interface GetProductUnitsResult {
  units: ProductUnit[];
}

export interface ProductUnit {
  id: string;
  tenantId: string;
  name: string;
  abbreviation: string;
  type: 'weight' | 'volume' | 'length' | 'area' | 'pieces' | 'custom';
  conversionFactor?: number;
  baseUnitId?: string;
  createdAt: Date;
}
