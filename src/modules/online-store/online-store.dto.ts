import { IsString, IsOptional, IsUUID, IsNumber, IsBoolean, IsArray, IsInt } from 'class-validator';

export class OnlineStoreConfigDto {
  @IsOptional()
  @IsString()
  storeName?: string;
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
}
