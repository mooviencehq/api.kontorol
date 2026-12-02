import { IsString, IsOptional, IsUUID, IsNumber, IsInt, IsArray, ValidateNested, Min, IsDateString } from 'class-validator';
import { Type } from 'class-transformer';

export class PurchaseItemInputDto {
  @IsUUID()
  productId: string;

  @IsOptional()
  @IsString()
  productName?: string;

  @IsOptional()
  @IsString()
  sku?: string;

  @IsInt()
  @Min(1)
  quantity: number;

  @IsOptional()
  @IsNumber()
  unitCost?: number;
}

export class CreatePurchasesDto {
  @IsOptional()
  @IsString()
  poNumber?: string;
  @IsOptional()
  @IsUUID()
  supplierId?: string;
  @IsOptional()
  @IsString()
  supplierName?: string;
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PurchaseItemInputDto)
  items?: PurchaseItemInputDto[];
  @IsOptional()
  @IsNumber()
  subtotal?: number;
  @IsOptional()
  @IsNumber()
  tax?: number;
  @IsOptional()
  @IsNumber()
  total?: number;
  @IsOptional()
  @IsString()
  status?: string;
  @IsOptional()
  @IsDateString()
  expectedDate?: string;
  @IsOptional()
  @IsString()
  notes?: string;
  @IsOptional()
  @IsUUID()
  createdBy?: string;
}

export class UpdatePurchasesDto {
  @IsOptional()
  @IsString()
  poNumber?: string;
  @IsOptional()
  @IsUUID()
  supplierId?: string;
  @IsOptional()
  @IsString()
  supplierName?: string;
  @IsOptional()
  @IsNumber()
  subtotal?: number;
  @IsOptional()
  @IsNumber()
  tax?: number;
  @IsOptional()
  @IsNumber()
  total?: number;
  @IsOptional()
  @IsDateString()
  expectedDate?: string;
  @IsOptional()
  @IsString()
  notes?: string;
}

export class ReceiveItemDto {
  @IsOptional()
  @IsUUID()
  purchaseItemId?: string;

  @IsOptional()
  @IsUUID()
  productId?: string;

  @IsInt()
  @Min(1)
  quantity: number;

  @IsOptional()
  @IsNumber()
  unitCost?: number;
}

export class ReceivePurchaseDto {
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReceiveItemDto)
  items?: ReceiveItemDto[];

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsUUID()
  receivedBy?: string;
}

export class PurchasesQueryDto {
  @IsOptional()
  @IsInt()
  page?: number;
  @IsOptional()
  @IsInt()
  limit?: number;
  @IsOptional()
  @IsString()
  status?: string;
  @IsOptional()
  @IsUUID()
  supplierId?: string;
  @IsOptional()
  @IsString()
  search?: string;
}
