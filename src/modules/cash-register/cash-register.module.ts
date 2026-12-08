import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CashRegisterController } from './cash-register.controller';
import { CashRegisterService } from './cash-register.service';
import { CashSession, CashMovement } from './entities';
import { Sale } from '../pos/entities';
import { Branch } from '../../tenant/entities/tenant.entity';

@Module({
  imports: [TypeOrmModule.forFeature([CashSession, CashMovement, Sale, Branch])],
  controllers: [CashRegisterController],
  providers: [CashRegisterService],
  exports: [CashRegisterService],
})
export class CashRegisterModule {}
