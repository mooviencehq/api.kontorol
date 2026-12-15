import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  ValidateNested,
} from 'class-validator';

export class OfflinePosLineDto {
  @IsUUID()
  productId: string;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  unitPrice: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  quantity: number;
}

export class OfflinePosSyncDto {
  @IsUUID()
  idempotencyKey: string;

  @IsUUID()
  branchId: string;

  @IsOptional()
  @IsUUID()
  cashierId?: string;

  @IsString()
  paymentMethod: string;

  @IsOptional()
  @IsString()
  createdAt?: string;

  /** Whole-sale discount the cashier gave (bounded by the subtotal on the server). */
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  discount?: number;

  @IsOptional()
  @IsUUID()
  customerId?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => OfflinePosLineDto)
  items: OfflinePosLineDto[];
}
