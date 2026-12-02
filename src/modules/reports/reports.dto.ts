import { IsString, IsOptional, IsUUID, IsNumber, IsInt, IsBoolean, IsDateString } from 'class-validator';

export class CreateReportsDto {
  @IsOptional()
  @IsString()
  name?: string;
  @IsOptional()
  @IsString()
  type?: string;
  @IsOptional()
  params?: any;
  @IsOptional()
  result?: any;
  @IsOptional()
  @IsString()
  status?: string;
}


export class UpdateReportsDto {
  @IsOptional()
  @IsString()
  name?: string;
  @IsOptional()
  @IsString()
  type?: string;
  @IsOptional()
  params?: any;
  @IsOptional()
  result?: any;
  @IsOptional()
  @IsString()
  status?: string;
}