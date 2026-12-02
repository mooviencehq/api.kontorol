import { IsString, IsOptional, IsUUID, IsNumber, IsArray, IsInt, IsObject } from 'class-validator';

export class ConnectMarketplaceDto {
  @IsString()
  platform: string;

  @IsOptional()
  @IsString()
  apiKey?: string;

  @IsOptional()
  @IsString()
  apiSecret?: string;

  @IsOptional()
  settings?: any;
}

export class SyncMarketplaceDto {
  @IsOptional()
  @IsArray()
  orders?: any[];

  @IsOptional()
  settings?: any;
}

export class MapProductsDto {
  @IsArray()
  mappings: { productId: string; platformProductId?: string; markup?: number }[];
}

export class MarketplaceQueryDto {
  @IsOptional()
  @IsInt()
  page?: number;
  @IsOptional()
  @IsInt()
  limit?: number;
  @IsOptional()
  @IsString()
  platform?: string;
  @IsOptional()
  @IsString()
  status?: string;
}
