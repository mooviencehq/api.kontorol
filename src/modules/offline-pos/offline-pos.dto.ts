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

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => OfflinePosLineDto)
  items: OfflinePosLineDto[];
}
