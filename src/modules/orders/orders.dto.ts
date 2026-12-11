import { IsString, IsOptional, IsUUID, IsNumber, IsInt, IsArray, ValidateNested, Min, IsIn, IsBoolean } from 'class-validator';
import { Type } from 'class-transformer';

export class OrderItemInputDto {
  @IsOptional()
  @IsUUID()
  productId?: string;

  @IsOptional()
  @IsString()
  sku?: string;

  @IsOptional()
  @IsString()
  productName?: string;

  @IsInt()
  @Min(1)
  quantity: number;

  @IsOptional()
  @IsNumber()
  unitPrice?: number;

  @IsOptional()
  @IsNumber()
  discount?: number;
}

export class CreateOrdersDto {
  @IsOptional()
  @IsString()
  orderNumber?: string;
  @IsOptional()
  @IsUUID()
  customerId?: string;
  @IsOptional()
  @IsUUID()
  branchId?: string;
  @IsOptional()
  @IsString()
  customerName?: string;
  @IsOptional()
  @IsString()
  channel?: string;
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OrderItemInputDto)
  items?: OrderItemInputDto[];
  @IsOptional()
  @IsNumber()
  subtotal?: number;
  @IsOptional()
  @IsNumber()
  tax?: number;
  @IsOptional()
  @IsNumber()
  discount?: number;
  @IsOptional()
  @IsNumber()
  deliveryFee?: number;
  @IsOptional()
  @IsNumber()
  total?: number;
  @IsOptional()
  @IsString()
  status?: string;
  @IsOptional()
  @IsString()
  paymentStatus?: string;
  @IsOptional()
  @IsString()
  paymentMethod?: string;
  @IsOptional()
  @IsString()
  paymentReference?: string;
  @IsOptional()
  @IsString()
  currency?: string;
  @IsOptional()
  @IsString()
  notes?: string;
  @IsOptional()
  @IsUUID()
  createdBy?: string;
}

export class UpdateOrdersDto {
  @IsOptional()
  @IsUUID()
  customerId?: string;
  @IsOptional()
  @IsString()
  customerName?: string;
  @IsOptional()
  @IsString()
  channel?: string;
  @IsOptional()
  @IsNumber()
  subtotal?: number;
  @IsOptional()
  @IsNumber()
  tax?: number;
  @IsOptional()
  @IsNumber()
  discount?: number;
  @IsOptional()
  @IsNumber()
  total?: number;
  @IsOptional()
  @IsString()
  paymentStatus?: string;
  @IsOptional()
  @IsString()
  paymentMethod?: string;
  @IsOptional()
  @IsString()
  paymentReference?: string;
  @IsOptional()
  @IsString()
  currency?: string;
  @IsOptional()
  @IsString()
  notes?: string;
}

export class UpdateOrderStatusDto {
  @IsString()
  status: string;

  @IsOptional()
  @IsString()
  note?: string;
}

export class CancelOrderDto {
  @IsOptional()
  @IsString()
  reason?: string;
}

export class PosOrderCheckoutDto {
  @IsIn(['cash', 'bank_transfer', 'card'])
  paymentMethod: 'cash' | 'bank_transfer' | 'card';

  @IsBoolean()
  confirmedPayment: boolean;

  @IsOptional()
  @IsString()
  paymentReference?: string;
}

export class OrdersQueryDto {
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
  channel?: string;
  @IsOptional()
  @IsString()
  search?: string;
  @IsOptional()
  @IsString()
  from?: string;
  @IsOptional()
  @IsString()
  to?: string;
}
