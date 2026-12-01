import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { Injectable } from '@nestjs/common';
import {
  CreateProductCommand,
  UpdateProductCommand,
  StockInCommand,
  StockOutCommand,
  StockTransferCommand,
  StockAdjustmentCommand,
  RecordDamagedGoodsCommand,
  RecordExpiredProductsCommand,
} from '../commands/create-product.command';
import { ProductService } from '../product.service';

@Injectable()
@CommandHandler(CreateProductCommand)
export class CreateProductHandler implements ICommandHandler<CreateProductCommand> {
  constructor(private readonly productService: ProductService) {}

  execute(command: CreateProductCommand) {
    return this.productService.createProduct(command);
  }
}

@Injectable()
@CommandHandler(UpdateProductCommand)
export class UpdateProductHandler implements ICommandHandler<UpdateProductCommand> {
  constructor(private readonly productService: ProductService) {}

  execute(command: UpdateProductCommand) {
    return this.productService.updateProduct(command);
  }
}

@Injectable()
@CommandHandler(StockInCommand)
export class StockInHandler implements ICommandHandler<StockInCommand> {
  constructor(private readonly productService: ProductService) {}

  execute(command: StockInCommand) {
    return this.productService.recordStockIn(command);
  }
}

@Injectable()
@CommandHandler(StockOutCommand)
export class StockOutHandler implements ICommandHandler<StockOutCommand> {
  constructor(private readonly productService: ProductService) {}

  execute(command: StockOutCommand) {
    return this.productService.recordStockOut(command);
  }
}

@Injectable()
@CommandHandler(StockTransferCommand)
export class StockTransferHandler implements ICommandHandler<StockTransferCommand> {
  constructor(private readonly productService: ProductService) {}

  execute(command: StockTransferCommand) {
    return this.productService.recordStockTransfer(command);
  }
}

@Injectable()
@CommandHandler(StockAdjustmentCommand)
export class StockAdjustmentHandler implements ICommandHandler<StockAdjustmentCommand> {
  constructor(private readonly productService: ProductService) {}

  execute(command: StockAdjustmentCommand) {
    return this.productService.recordStockAdjustment(command);
  }
}

@Injectable()
@CommandHandler(RecordDamagedGoodsCommand)
export class RecordDamagedGoodsHandler implements ICommandHandler<RecordDamagedGoodsCommand> {
  constructor(private readonly productService: ProductService) {}

  execute(command: RecordDamagedGoodsCommand) {
    return this.productService.recordDamagedGoods(command);
  }
}

@Injectable()
@CommandHandler(RecordExpiredProductsCommand)
export class RecordExpiredProductsHandler implements ICommandHandler<RecordExpiredProductsCommand> {
  constructor(private readonly productService: ProductService) {}

  execute(command: RecordExpiredProductsCommand) {
    return this.productService.recordExpiredProducts(command);
  }
}
