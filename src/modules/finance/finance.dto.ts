import { IsString, IsOptional, IsUUID, IsNumber, IsInt, IsIn, IsDateString, IsPositive } from 'class-validator';

export class CreateFinanceDto {
  @IsOptional()
  @IsIn(['expense', 'income'])
  type?: 'expense' | 'income';

  @IsOptional()
  @IsString()
  category?: string;

  @IsOptional()
  @IsString()
  source?: string;

  @IsPositive()
  amount: number;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsDateString()
  date?: string;

  @IsOptional()
  @IsString()
  paymentMethod?: string;

  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsUUID()
  createdBy?: string;
}

export class UpdateFinanceDto {
  @IsOptional()
  @IsString()
  category?: string;
  @IsOptional()
  @IsString()
  source?: string;
  @IsOptional()
  @IsNumber()
  amount?: number;
  @IsOptional()
  @IsString()
  description?: string;
  @IsOptional()
  @IsDateString()
  date?: string;
  @IsOptional()
  @IsString()
  paymentMethod?: string;
  @IsOptional()
  @IsString()
  status?: string;
}

export class FinanceQueryDto {
  @IsOptional()
  @IsInt()
  page?: number;
  @IsOptional()
  @IsInt()
  limit?: number;
  @IsOptional()
  @IsIn(['expense', 'income'])
  type?: 'expense' | 'income';
  @IsOptional()
  @IsString()
  status?: string;
  @IsOptional()
  @IsString()
  category?: string;
  @IsOptional()
  @IsString()
  source?: string;
  @IsOptional()
  @IsString()
  from?: string;
  @IsOptional()
  @IsString()
  to?: string;
}

export class FinanceReportQueryDto {
  @IsOptional()
  @IsString()
  from?: string;
  @IsOptional()
  @IsString()
  to?: string;
}
