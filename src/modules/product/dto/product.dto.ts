import { IsString, IsOptional, IsNumber, IsBoolean, IsArray, IsUUID } from 'class-validator';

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
  @IsOptional() @IsString() tenantId?: string;
  @IsOptional() @IsString() branchId?: string;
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
  [key: string]: any;
  @IsOptional() @IsNumber() quantity?: number;
  @IsOptional() @IsString() reason?: string;
  @IsOptional() @IsString() notes?: string;
  @IsOptional() @IsString() branchId?: string;
  @IsOptional() @IsString() productId?: string;
}
export class RecordDamagedGoodsDto {
  [key: string]: any;
  @IsOptional() @IsNumber() quantity?: number;
  @IsOptional() @IsString() reason?: string;
  @IsOptional() @IsString() notes?: string;
  @IsOptional() @IsString() branchId?: string;
  @IsOptional() @IsString() productId?: string;
}
export class RecordExpiredProductsDto {
  [key: string]: any;
  @IsOptional() @IsNumber() quantity?: number;
  @IsOptional() @IsString() notes?: string;
  @IsOptional() @IsString() branchId?: string;
  @IsOptional() @IsString() productId?: string;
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
