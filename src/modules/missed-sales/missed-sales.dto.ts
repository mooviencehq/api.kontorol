import { IsString, IsOptional, IsUUID, IsNumber, IsInt, IsBoolean, IsDateString } from 'class-validator';

export class CreateMissedSalesDto {
  @IsOptional()
  @IsUUID()
  productId?: string;
  @IsOptional()
  @IsString()
  productName?: string;
  @IsOptional()
  @IsInt()
  quantity?: number;
  @IsOptional()
  @IsString()
  reason?: string;
  @IsOptional()
  @IsBoolean()
  matched?: boolean;
  @IsOptional()
  @IsUUID()
  matchedOrderId?: string;
  @IsOptional()
  @IsString()
  notes?: string;
  @IsOptional()
  @IsString()
  status?: string;
}


export class MatchMissedSalesDto {
  @IsOptional()
  @IsUUID()
  orderId?: string;

  @IsOptional()
  @IsBoolean()
  restock?: boolean;

  @IsOptional()
  @IsString()
  notes?: string;
}


export class UpdateMissedSalesDto {
  @IsOptional()
  @IsUUID()
  productId?: string;
  @IsOptional()
  @IsString()
  productName?: string;
  @IsOptional()
  @IsInt()
  quantity?: number;
  @IsOptional()
  @IsString()
  reason?: string;
  @IsOptional()
  @IsBoolean()
  matched?: boolean;
  @IsOptional()
  @IsUUID()
  matchedOrderId?: string;
  @IsOptional()
  @IsString()
  notes?: string;
  @IsOptional()
  @IsString()
  status?: string;
}