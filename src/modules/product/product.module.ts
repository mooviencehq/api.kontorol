import { Module, forwardRef } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ProductController } from './product.controller';
import { ProductService } from './product.service';
import {
  CreateProductHandler,
  UpdateProductHandler,
  StockInHandler,
  StockOutHandler,
  StockTransferHandler,
  StockAdjustmentHandler,
  RecordDamagedGoodsHandler,
  RecordExpiredProductsHandler,
} from './handlers/product.command.handler';
import {
  GetProductsHandler,
  GetProductByIdHandler,
  SearchProductsHandler,
  GetLowStockProductsHandler,
  GetProductStockByBranchHandler,
  GetProductCategoriesHandler,
  GetProductBrandsHandler,
  GetProductUnitsHandler,
} from './handlers/product.query.handler';
import { Product, ProductVariant, ProductBundle } from './entities/product.entity';
import { ProductCategory } from './entities/product-category.entity';
import { ProductBrand } from './entities/product-brand.entity';
import { ProductUnit } from './entities/product-unit.entity';
import { StockTransaction } from './entities/stock-transaction.entity';
import { InventoryCount, InventoryCountLine } from './entities/inventory-count.entity';
import { ProductWorkflowService } from './product-workflow.service';
import { Branch, Tenant } from '../../tenant/entities/tenant.entity';
import { CatalogSeederService } from './catalog-seeder.service';
import { CreateProductCommand } from './commands/create-product.command';
import { UpdateProductCommand } from './commands/create-product.command';
import { StockInCommand } from './commands/create-product.command';
import { StockOutCommand } from './commands/create-product.command';
import { StockTransferCommand } from './commands/create-product.command';
import { StockAdjustmentCommand } from './commands/create-product.command';
import { GetProductsQuery } from './queries/get-products.query';
import { GetProductByIdQuery } from './queries/get-products.query';
import { SearchProductsQuery } from './queries/get-products.query';
import { GetLowStockProductsQuery } from './queries/get-products.query';
import { GetProductCategoriesQuery } from './queries/get-products.query';
import { GetProductBrandsQuery } from './queries/get-products.query';
import { GetProductUnitsQuery } from './queries/get-products.query';
import { MissedSalesModule } from '../missed-sales/missed-sales.module';

@Module({
  imports: [
    CqrsModule,
    TypeOrmModule.forFeature([
      Product,
      ProductVariant,
      ProductBundle,
      ProductCategory,
      ProductBrand,
      ProductUnit,
      StockTransaction,
      InventoryCount,
      InventoryCountLine,
      Branch,
    Tenant,
    ]),
    MissedSalesModule,
  ],
  controllers: [ProductController],
  providers: [
    ProductService,
    CatalogSeederService,
    ProductWorkflowService,
    CreateProductHandler,
    UpdateProductHandler,
    StockInHandler,
    StockOutHandler,
    StockTransferHandler,
    StockAdjustmentHandler,
    RecordDamagedGoodsHandler,
    RecordExpiredProductsHandler,
    GetProductsHandler,
    GetProductByIdHandler,
    SearchProductsHandler,
    GetLowStockProductsHandler,
    GetProductStockByBranchHandler,
    GetProductCategoriesHandler,
    GetProductBrandsHandler,
    GetProductUnitsHandler,
  ],
  exports: [ProductService],
})
export class ProductModule {}
