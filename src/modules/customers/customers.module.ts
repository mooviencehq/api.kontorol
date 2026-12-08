import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CustomersController } from './customers.controller';
import { CustomersService } from './customers.service';
import { Customer, CustomerLedger, CustomerGroup } from './entities';
import { Order } from '../orders/entities';

@Module({
  imports: [TypeOrmModule.forFeature([Customer, CustomerLedger, CustomerGroup, Order])],
  controllers: [CustomersController],
  providers: [CustomersService],
  exports: [CustomersService],
})
export class CustomersModule {}
