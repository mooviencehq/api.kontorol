import { IsString, IsOptional, IsUUID, IsNumber, IsInt, IsArray, ValidateNested, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class SaleItemInputDto {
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
  unitPrice?: number;

  @IsOptional()
  @IsNumber()
  discount?: number;
}

export class CreatePosDto {
  @IsOptional()
  @IsString()
  receiptNumber?: string;
  @IsOptional()
  @IsUUID()
  customerId?: string;
  @IsOptional()
  @IsString()
  customerName?: string;
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SaleItemInputDto)
  items?: SaleItemInputDto[];
  @IsOptional()
  @IsNumber()
  subtotal?: number;
  @IsOptional()
  @IsNumber()
  tax?: number;
  @IsOptional()
  @IsNumber()
  discount?: number;
  @IsOptional()
  @IsNumber()
  total?: number;
  @IsOptional()
  @IsString()
  paymentMethod?: string;
  @IsOptional()
  @IsString()
  paymentReference?: string;
  @IsOptional()
  @IsString()
  status?: string;
  @IsOptional()
  @IsUUID()
  cashierId?: string;
  @IsOptional()
  @IsString()
  cashierName?: string;
  @IsOptional()
  @IsString()
  notes?: string;
}

export class UpdatePosDto {
  @IsOptional()
  @IsString()
  receiptNumber?: string;
  @IsOptional()
  @IsUUID()
  customerId?: string;
  @IsOptional()
  @IsString()
  customerName?: string;
  @IsOptional()
  @IsNumber()
  subtotal?: number;
  @IsOptional()
  @IsNumber()
  tax?: number;
  @IsOptional()
  @IsNumber()
  discount?: number;
  @IsOptional()
  @IsNumber()
  total?: number;
  @IsOptional()
  @IsString()
  paymentMethod?: string;
  @IsOptional()
  @IsString()
  status?: string;
  @IsOptional()
  @IsUUID()
  cashierId?: string;
  @IsOptional()
  @IsString()
  cashierName?: string;
  @IsOptional()
  @IsString()
  notes?: string;
}

export class RefundPosDto {
  @IsOptional()
  @IsString()
  reason?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SaleItemInputDto)
  items?: SaleItemInputDto[];

  @IsOptional()
  @IsString()
  refundMethod?: string;
}

export class ReconcileDrawerDto {
  @IsNumber()
  countedCash: number;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsUUID()
  sessionId?: string;
}

export class PosQueryDto {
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
  @IsString()
  from?: string;
  @IsOptional()
  @IsString()
  to?: string;
  @IsOptional()
  @IsString()
  search?: string;
  @IsOptional()
  @IsUUID()
  branchId?: string;
}
