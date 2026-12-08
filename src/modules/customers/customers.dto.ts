import { IsString, IsOptional, IsUUID, IsNumber, IsInt, IsIn, Min, MaxLength } from 'class-validator';

export class CreateCustomersDto {
  @IsOptional()
  @IsString()
  name?: string;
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
  group?: string;
  @IsOptional()
  @IsUUID()
  groupId?: string;
  @IsOptional()
  @IsNumber()
  creditLimit?: number;
  @IsOptional()
  @IsNumber()
  balance?: number;
  @IsOptional()
  @IsInt()
  loyaltyPoints?: number;
  @IsOptional()
  @IsString()
  notes?: string;
  @IsOptional()
  @IsString()
  status?: string;
}

export class UpdateCustomersDto {
  @IsOptional()
  @IsString()
  name?: string;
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
  group?: string;
  @IsOptional()
  @IsUUID()
  groupId?: string;
  @IsOptional()
  @IsNumber()
  creditLimit?: number;
  @IsOptional()
  @IsNumber()
  balance?: number;
  @IsOptional()
  @IsInt()
  loyaltyPoints?: number;
  @IsOptional()
  @IsString()
  notes?: string;
  @IsOptional()
  @IsString()
  status?: string;
}

export class AdjustCreditDto {
  /**
   * Positive increases what the customer owes; negative is a payment/credit.
   */
  @IsNumber()
  amount: number;

  @IsOptional()
  @IsString()
  reason?: string;

  @IsOptional()
  @IsIn(['adjustment', 'payment', 'sale', 'refund', 'write_off'])
  type?: 'adjustment' | 'payment' | 'sale' | 'refund' | 'write_off';

  @IsOptional()
  @IsString()
  reference?: string;
}

export class CustomersQueryDto {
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
  group?: string;
  @IsOptional()
  @IsString()
  search?: string;
  @IsOptional()
  @IsUUID()
  branchId?: string;
}

export class CreateCustomerGroupDto {
  @IsString()
  @MaxLength(100)
  name: string;

  @IsOptional()
  @IsString()
  description?: string;
}

export class UpdateCustomerGroupDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsString()
  description?: string;
}
