import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsDateString, IsEmail, IsIn,
  IsInt, IsNumber, IsOptional, IsString, Max, MaxLength, Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { IsTimezone } from './timezone.validator';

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

export class ReportDateRangeDto {
  @IsDateString()
  from: string;

  @IsDateString()
  to: string;
}

export class CompareReportsDto {
  @ValidateNested()
  @Type(() => ReportDateRangeDto)
  periodA: ReportDateRangeDto;

  @ValidateNested()
  @Type(() => ReportDateRangeDto)
  periodB: ReportDateRangeDto;
}

export class CreateReportScheduleDto {
  @IsString()
  @MaxLength(255)
  name: string;

  @IsIn(['sales-summary', 'inventory-valuation', 'top-products', 'low-stock', 'tax-report', 'profit-loss', 'balance-sheet', 'cash-flow'])
  reportType: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @IsEmail({}, { each: true })
  recipients: string[];

  @IsIn(['daily', 'weekly', 'monthly'])
  recurrence: 'daily' | 'weekly' | 'monthly';

  @IsTimezone()
  timezone: string;

  @IsString()
  @MaxLength(5)
  localTime: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(6)
  dayOfWeek?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(31)
  dayOfMonth?: number;

  @IsOptional()
  params?: Record<string, unknown>;
}

export class UpdateReportScheduleDto {
  @IsOptional()
  @IsString()
  @MaxLength(255)
  name?: string;

  @IsOptional()
  @IsIn(['sales-summary', 'inventory-valuation', 'top-products', 'low-stock', 'tax-report', 'profit-loss', 'balance-sheet', 'cash-flow'])
  reportType?: string;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @IsEmail({}, { each: true })
  recipients?: string[];

  @IsOptional()
  @IsIn(['daily', 'weekly', 'monthly'])
  recurrence?: 'daily' | 'weekly' | 'monthly';

  @IsOptional()
  @IsTimezone()
  timezone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5)
  localTime?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(6)
  dayOfWeek?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(31)
  dayOfMonth?: number;

  @IsOptional()
  params?: Record<string, unknown>;

  @IsOptional()
  @IsIn(['configured', 'paused'])
  status?: 'configured' | 'paused';
}