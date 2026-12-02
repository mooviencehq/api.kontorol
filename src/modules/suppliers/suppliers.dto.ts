import { IsString, IsOptional, IsNumber, IsInt, IsDateString } from 'class-validator';

export class CreateSuppliersDto {
  @IsOptional()
  @IsString()
  name?: string;
  @IsOptional()
  @IsString()
  contactPerson?: string;
  @IsOptional()
  @IsString()
  email?: string;
  @IsOptional()
  @IsString()
  phone?: string;
  @IsOptional()
  @IsString()
  address?: string;
  @IsOptional()
  @IsString()
  paymentTerms?: string;
  @IsOptional()
  @IsNumber()
  balance?: number;
  @IsOptional()
  @IsString()
  status?: string;
}

export class UpdateSuppliersDto {
  @IsOptional()
  @IsString()
  name?: string;
  @IsOptional()
  @IsString()
  contactPerson?: string;
  @IsOptional()
  @IsString()
  email?: string;
  @IsOptional()
  @IsString()
  phone?: string;
  @IsOptional()
  @IsString()
  address?: string;
  @IsOptional()
  @IsString()
  paymentTerms?: string;
  @IsOptional()
  @IsString()
  status?: string;
}

export class RecordSupplierPaymentDto {
  @IsNumber()
  amount: number;

  @IsOptional()
  @IsString()
  reference?: string;

  @IsOptional()
  @IsString()
  method?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsDateString()
  paidAt?: string;
}

export class SuppliersQueryDto {
  @IsOptional()
  @IsInt()
  page?: number;
  @IsOptional()
  @IsInt()
  limit?: number;
  @IsOptional()
  @IsString()
  status?: string;
  @IsOptional()
  @IsString()
  search?: string;
}
