import { IsString, IsOptional, IsUUID, IsNumber, IsInt, IsBoolean, IsDateString } from 'class-validator';

export class CreatePlatformAdminDto {
  @IsOptional()
  @IsUUID()
  tenantId?: string;
  @IsOptional()
  @IsString()
  subject?: string;
  @IsOptional()
  @IsString()
  description?: string;
  @IsOptional()
  @IsString()
  priority?: string;
  @IsOptional()
  @IsString()
  status?: string;
  @IsOptional()
  @IsUUID()
  createdBy?: string;
}


export class UpdatePlatformAdminDto {
  @IsOptional()
  @IsUUID()
  tenantId?: string;
  @IsOptional()
  @IsString()
  subject?: string;
  @IsOptional()
  @IsString()
  description?: string;
  @IsOptional()
  @IsString()
  priority?: string;
  @IsOptional()
  @IsString()
  status?: string;
  @IsOptional()
  @IsUUID()
  createdBy?: string;
}