import { IsString, IsOptional, IsUUID, IsNumber, IsInt, IsBoolean, IsDateString } from 'class-validator';

export class CreateDashboardDto {
  @IsOptional()
  @IsString()
  name?: string;
  @IsOptional()
  @IsString()
  type?: string;
  @IsOptional()
  config?: any;
  @IsOptional()
  @IsString()
  status?: string;
}


export class UpdateDashboardDto {
  @IsOptional()
  @IsString()
  name?: string;
  @IsOptional()
  @IsString()
  type?: string;
  @IsOptional()
  config?: any;
  @IsOptional()
  @IsString()
  status?: string;
}