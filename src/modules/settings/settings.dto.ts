import { IsString, IsOptional, IsUUID, IsNumber, IsInt, IsBoolean, IsDateString } from 'class-validator';

export class CreateSettingsDto {
  @IsOptional()
  @IsString()
  currency?: string;
  @IsOptional()
  @IsNumber()
  taxRate?: number;
  @IsOptional()
  @IsString()
  receiptTemplate?: string;
  @IsOptional()
  @IsString()
  logoUrl?: string;
  @IsOptional()
  @IsString()
  timezone?: string;
  @IsOptional()
  @IsString()
  language?: string;
  @IsOptional()
  @IsString()
  receiptFooter?: string;
  @IsOptional()
  @IsString()
  status?: string;
}


export class UpdateSettingsDto {
  @IsOptional()
  @IsString()
  currency?: string;
  @IsOptional()
  @IsNumber()
  taxRate?: number;
  @IsOptional()
  @IsString()
  receiptTemplate?: string;
  @IsOptional()
  @IsString()
  logoUrl?: string;
  @IsOptional()
  @IsString()
  timezone?: string;
  @IsOptional()
  @IsString()
  language?: string;
  @IsOptional()
  @IsString()
  receiptFooter?: string;
  @IsOptional()
  @IsString()
  status?: string;
}