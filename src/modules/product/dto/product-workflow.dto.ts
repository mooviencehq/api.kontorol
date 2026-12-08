import { IsArray, IsIn, IsInt, IsOptional, IsString, IsUUID, Min, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

export class CreateInventoryCountDto {
  @IsOptional()
  @IsUUID()
  branchId?: string;

  @IsOptional()
  @IsIn(['draft', 'open'])
  status?: 'draft' | 'open';

  @IsOptional()
  @IsString()
  notes?: string;
}

export class InventoryCountLineDto {
  @IsUUID()
  productId: string;

  @IsInt()
  @Min(0)
  countedQuantity: number;
}

export class InventoryCountLinesDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => InventoryCountLineDto)
  lines: InventoryCountLineDto[];
}

export class ProductImportDto {
  @IsString()
  csv: string;

  @IsOptional()
  @IsUUID()
  branchId?: string;
}
