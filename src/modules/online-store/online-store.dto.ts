import { IsString, IsOptional, IsUUID, IsNumber, IsBoolean, IsArray, IsInt, IsEmail, Min, ValidateNested, IsIn } from 'class-validator';
import { Type } from 'class-transformer';

export class OnlineStoreConfigDto {
  @IsOptional()
  @IsString()
  storeName?: string;
  @IsOptional()
  @IsString()
  description?: string;
  @IsOptional()
  @IsString()
  heroTitle?: string;
  @IsOptional()
  @IsString()
  themeColor?: string;
  @IsOptional()
  @IsString()
  logoUrl?: string;
  @IsOptional()
  @IsString()
  coverImageUrl?: string;
  @IsOptional()
  @IsString()
  accentColor?: string;
  @IsOptional()
  @IsString()
  fontFamily?: string;
  @IsOptional()
  cms?: any;
  @IsOptional()
  @IsString()
  domain?: string;
  @IsOptional()
  @IsString()
  currency?: string;
  @IsOptional()
  deliveryZones?: any;
  @IsOptional()
  paymentMethods?: any;
  @IsOptional()
  @IsString()
  status?: string;
  @IsOptional()
  @IsUUID()
  fulfilmentBranchId?: string;
}

export class PublishProductDto {
  @IsUUID()
  productId: string;

  @IsOptional()
  @IsNumber()
  onlinePrice?: number;

  @IsOptional()
  @IsBoolean()
  isVisible?: boolean;

  @IsOptional()
  @IsBoolean()
  isPurchasable?: boolean;

  @IsOptional()
  @IsBoolean()
  stockSync?: boolean;
}

export class UnpublishProductDto {
  @IsUUID()
  productId: string;
}

export class DeliveryZonesDto {
  @IsArray()
  zones: any[];
}

export class OnlineProductsQueryDto {
  @IsOptional()
  @IsInt()
  page?: number;
  @IsOptional()
  @IsInt()
  limit?: number;
  @IsOptional()
  @IsBoolean()
  visibleOnly?: boolean;
  @IsOptional()
  @IsString()
  search?: string;
}

export class PublicStoreOrderItemDto {
  @IsUUID()
  productId: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  quantity: number;
}

export class PublicStoreOrderDto {
  @IsString()
  customerName: string;

  @IsEmail()
  customerEmail: string;

  @IsString()
  customerPhone: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PublicStoreOrderItemDto)
  items: PublicStoreOrderItemDto[];

  @IsOptional()
  @IsIn(['pickup', 'delivery'])
  deliveryMode?: 'pickup' | 'delivery';

  @IsOptional()
  @IsString()
  deliveryZone?: string;

  @IsOptional()
  @IsString()
  deliveryAddress?: string;

  @IsOptional()
  @IsString()
  paymentMethod?: string;
}
