import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SuppliersController } from './suppliers.controller';
import { SuppliersService } from './suppliers.service';
import { Supplier, SupplierPayment } from './entities';
import { PurchaseOrder } from '../purchases/entities';

@Module({
  imports: [TypeOrmModule.forFeature([Supplier, SupplierPayment, PurchaseOrder])],
  controllers: [SuppliersController],
  providers: [SuppliersService],
  exports: [SuppliersService],
})
export class SuppliersModule {}
