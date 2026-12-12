import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsDateString, IsEmail, IsIn,
  IsInt, IsNumber, IsOptional, IsPositive, IsString, IsUUID, Max,
  MaxLength, Min, ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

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

export class JournalEntryLineDto {
  @IsString()
  @MaxLength(100)
  accountCode: string;

  @IsString()
  @MaxLength(255)
  accountName: string;

  @IsOptional()
  @IsString()
  memo?: string;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  debit: number;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  credit: number;
}

export class CreateJournalEntryDto {
  @IsDateString()
  entryDate: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  reference?: string;

  @IsOptional()
  @IsString()
  memo?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => JournalEntryLineDto)
  lines: JournalEntryLineDto[];
}

export class UpdateJournalEntryDto {
  @IsOptional()
  @IsDateString()
  entryDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  reference?: string;

  @IsOptional()
  @IsString()
  memo?: string;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => JournalEntryLineDto)
  lines?: JournalEntryLineDto[];
}

export class CreateBankStatementDto {
  @IsString()
  @MaxLength(255)
  bankName: string;

  @IsString()
  @MaxLength(255)
  accountName: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  statementReference?: string;

  @IsDateString()
  periodStart: string;

  @IsDateString()
  periodEnd: string;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  openingBalance: number;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  closingBalance: number;
}

export class CreateBankTransactionDto {
  @IsDateString()
  transactionDate: string;

  @IsString()
  @MaxLength(2000)
  description: string;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  amount: number;

  @IsIn(['debit', 'credit'])
  direction: 'debit' | 'credit';

  @IsOptional()
  @IsString()
  @MaxLength(255)
  externalReference?: string;
}

export class MatchBankTransactionDto {
  @IsIn(['expense', 'income', 'sale'])
  matchedRecordType: 'expense' | 'income' | 'sale';

  @IsUUID()
  matchedRecordId: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;
}

export class UnmatchBankTransactionDto {
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;
}

export class CreateWalletWithdrawalDto {
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  amount: number;

  @IsString()
  @MaxLength(255)
  bankName: string;

  @IsString()
  @MaxLength(255)
  accountName: string;

  @IsString()
  @MaxLength(100)
  accountNumber: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;
}

export class UpdateWalletWithdrawalDto {
  @IsIn(['pending', 'approved', 'processing', 'paid', 'rejected'])
  status: 'pending' | 'approved' | 'processing' | 'paid' | 'rejected';

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;
}
