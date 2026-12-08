import { IsString, IsOptional, IsUUID, IsNumber, IsInt, IsDateString, IsIn, IsPositive, MinLength } from 'class-validator';

export class CreateCashRegisterDto {
  @IsOptional()
  @IsUUID()
  openedBy?: string;
  @IsOptional()
  @IsString()
  openedByName?: string;
  @IsOptional()
  @IsNumber()
  openingBalance?: number;
  @IsOptional()
  @IsString()
  notes?: string;
  @IsOptional()
  @IsUUID()
  branchId?: string;
}

export class OpenSessionDto {
  @IsOptional()
  @IsUUID()
  openedBy?: string;
  @IsOptional()
  @IsString()
  openedByName?: string;
  @IsNumber()
  openingBalance: number;
  @IsOptional()
  @IsString()
  notes?: string;
  @IsOptional()
  @IsUUID()
  branchId?: string;
}

export class RecordCashMovementDto {
  @IsIn(['deposit', 'withdrawal'])
  type: 'deposit' | 'withdrawal';

  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  amount: number;

  @IsString()
  @MinLength(1)
  reason: string;
}

export class CloseSessionDto {
  @IsNumber()
  closingBalance: number;
  @IsOptional()
  @IsString()
  notes?: string;
}

export class ReconcileSessionDto {
  @IsNumber()
  countedCash: number;
  @IsOptional()
  @IsString()
  notes?: string;
}

export class CashRegisterQueryDto {
  @IsOptional()
  @IsInt()
  page?: number;
  @IsOptional()
  @IsInt()
  limit?: number;
  @IsOptional()
  @IsIn(['active', 'closed'])
  status?: string;
  @IsOptional()
  @IsString()
  from?: string;
  @IsOptional()
  @IsString()
  to?: string;
}
