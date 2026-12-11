import { IsString, IsOptional, IsNumber, IsBoolean, IsArray, IsUUID, IsDateString, IsInt, Min } from 'class-validator';

export class ProductDto {
  [key: string]: any;
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsString() sku?: string;
  @IsOptional() @IsString() barcode?: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsUUID() categoryId?: string;
  @IsOptional() @IsUUID() brandId?: string;
  @IsOptional() @IsUUID() unitId?: string;
  @IsOptional() @IsNumber() costPrice?: number;
  @IsOptional() @IsNumber() sellingPrice?: number;
  @IsOptional() @IsNumber() quantity?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsString() tenantId?: string;
  @IsOptional() @IsString() branchId?: string;
  @IsOptional() @IsNumber() stockQty?: number;
  @IsOptional() @IsNumber() reorderPoint?: number;
  @IsOptional() @IsNumber() minStockQty?: number;
  @IsOptional() @IsNumber() maxStockQty?: number;
  @IsOptional() @IsNumber() markup?: number;
  @IsOptional() @IsBoolean() isOnlineVisible?: boolean;
  @IsOptional() @IsBoolean() isOnlinePurchasable?: boolean;
  @IsOptional() @IsBoolean() isPrescriptionRequired?: boolean;
  @IsOptional() @IsBoolean() isFeatured?: boolean;
  @IsOptional() @IsNumber() weight?: number;
  @IsOptional() @IsString() weightUnit?: string;
  @IsOptional() @IsString() dimensions?: any;
  @IsOptional() @IsDateString() expiryDate?: string;
  @IsOptional() @IsString() batchNumber?: string;
  @IsOptional() @IsString() serialNumber?: string;
  @IsOptional() @IsArray() images?: string[];
  @IsOptional() @IsArray() tags?: string[];
  @IsOptional() attributes?: Record<string, any>;
  @IsOptional() @IsArray() variants?: any[];
  @IsOptional() @IsArray() bundles?: any[];
}
export class UpdateProductDto extends ProductDto {}
export class StockInDto {
  [key: string]: any;
  @IsOptional() @IsNumber() quantity?: number;
  @IsOptional() @IsNumber() costPrice?: number;
  @IsOptional() @IsString() reference?: string;
  @IsOptional() @IsString() notes?: string;
  @IsOptional() @IsString() branchId?: string;
  @IsOptional() @IsString() productId?: string;
}
export class StockOutDto {
  [key: string]: any;
  @IsOptional() @IsNumber() quantity?: number;
  @IsOptional() @IsNumber() sellingPrice?: number;
  @IsOptional() @IsString() reference?: string;
  @IsOptional() @IsString() notes?: string;
  @IsOptional() @IsString() branchId?: string;
  @IsOptional() @IsString() productId?: string;
}
export class StockTransferDto {
  [key: string]: any;
  @IsOptional() @IsString() fromBranchId?: string;
  @IsOptional() @IsString() toBranchId?: string;
  @IsOptional() @IsNumber() quantity?: number;
  @IsOptional() @IsString() notes?: string;
  @IsOptional() @IsString() productId?: string;
}
export class StockAdjustmentDto {
  @IsNumber() quantityChange: number;
  @IsString() reason: string;
  @IsOptional() @IsString() notes?: string;
  @IsOptional() @IsUUID() branchId?: string;
}
export class RecordDamagedGoodsDto {
  @IsInt() @Min(1) quantity: number;
  @IsString() reason: string;
  @IsOptional() @IsString() notes?: string;
  @IsOptional() @IsUUID() branchId?: string;
}
export class RecordExpiredProductsDto {
  @IsInt() @Min(1) quantity: number;
  @IsDateString() expiryDate: string;
  @IsOptional() @IsString() notes?: string;
  @IsOptional() @IsUUID() branchId?: string;
}
export class CategoryDto {
  [key: string]: any;
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsString() slug?: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsUUID() parentId?: string;
  @IsOptional() @IsString() imageUrl?: string;
  @IsOptional() @IsInt() sortOrder?: number;
  @IsOptional() @IsUUID() tenantId?: string;
}

export class SearchProductsDto {
  [key: string]: any;
  @IsOptional() @IsString() query?: string;
  @IsOptional() @IsString() categoryId?: string;
  @IsOptional() @IsString() brandId?: string;
  @IsOptional() @IsNumber() page?: number;
  @IsOptional() @IsNumber() limit?: number;
}
export class GetLowStockDto {
  [key: string]: any;
  @IsOptional() @IsNumber() threshold?: number;
  @IsOptional() @IsString() branchId?: string;
}
