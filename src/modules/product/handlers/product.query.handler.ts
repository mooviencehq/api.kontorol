import { QueryHandler, IQueryHandler } from '@nestjs/cqrs';
import { Injectable } from '@nestjs/common';
import {
  GetProductsQuery,
  GetProductByIdQuery,
  SearchProductsQuery,
  GetLowStockProductsQuery,
  GetProductStockByBranchQuery,
  GetProductCategoriesQuery,
  GetProductBrandsQuery,
  GetProductUnitsQuery,
} from '../queries/get-products.query';
import { ProductService } from '../product.service';

@Injectable()
@QueryHandler(GetProductsQuery)
export class GetProductsHandler implements IQueryHandler<GetProductsQuery> {
  constructor(private readonly productService: ProductService) {}

  execute(query: GetProductsQuery) {
    return this.productService.getProducts(query);
  }
}

@Injectable()
@QueryHandler(GetProductByIdQuery)
export class GetProductByIdHandler implements IQueryHandler<GetProductByIdQuery> {
  constructor(private readonly productService: ProductService) {}

  execute(query: GetProductByIdQuery) {
    return this.productService.getProductById(query);
  }
}

@Injectable()
@QueryHandler(SearchProductsQuery)
export class SearchProductsHandler implements IQueryHandler<SearchProductsQuery> {
  constructor(private readonly productService: ProductService) {}

  execute(query: SearchProductsQuery) {
    return this.productService.searchProducts(query);
  }
}

@Injectable()
@QueryHandler(GetLowStockProductsQuery)
export class GetLowStockProductsHandler implements IQueryHandler<GetLowStockProductsQuery> {
  constructor(private readonly productService: ProductService) {}

  execute(query: GetLowStockProductsQuery) {
    return this.productService.getLowStockProducts(query);
  }
}

@Injectable()
@QueryHandler(GetProductStockByBranchQuery)
export class GetProductStockByBranchHandler implements IQueryHandler<GetProductStockByBranchQuery> {
  constructor(private readonly productService: ProductService) {}

  execute(query: GetProductStockByBranchQuery) {
    return this.productService.getProductStockByBranch(query);
  }
}

@Injectable()
@QueryHandler(GetProductCategoriesQuery)
export class GetProductCategoriesHandler implements IQueryHandler<GetProductCategoriesQuery> {
  constructor(private readonly productService: ProductService) {}

  execute(query: GetProductCategoriesQuery) {
    return this.productService.getProductCategories(query);
  }
}

@Injectable()
@QueryHandler(GetProductBrandsQuery)
export class GetProductBrandsHandler implements IQueryHandler<GetProductBrandsQuery> {
  constructor(private readonly productService: ProductService) {}

  execute(query: GetProductBrandsQuery) {
    return this.productService.getProductBrands(query);
  }
}

@Injectable()
@QueryHandler(GetProductUnitsQuery)
export class GetProductUnitsHandler implements IQueryHandler<GetProductUnitsQuery> {
  constructor(private readonly productService: ProductService) {}

  execute(query: GetProductUnitsQuery) {
    return this.productService.getProductUnits(query);
  }
}
