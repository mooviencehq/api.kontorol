import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  UseInterceptors,
  UseFilters,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
  ParseIntPipe,
  ForbiddenException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiOkResponse, ApiCreatedResponse, ApiNotFoundResponse, ApiBadRequestResponse, ApiForbiddenResponse } from '@nestjs/swagger';
import { CommandBus } from '@nestjs/cqrs';
import { QueryBus } from '@nestjs/cqrs';
import { PermissionsGuard } from '../../core/permissions/permissions.guard';
import { Permissions, Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { BusinessRole } from '../../core/roles/roles.enum';
import { RequestIdInterceptor } from '../../common/interceptors/request-id.interceptor';
import { TransformInterceptor } from '../../common/guards/transform.interceptor';
import { AllExceptionsFilter } from '../../common/filters/all-exceptions.filter';
import { ValidationPipe } from '@nestjs/common';
import { CreateProductCommand, UpdateProductCommand, StockInCommand, StockOutCommand, StockTransferCommand, StockAdjustmentCommand, RecordDamagedGoodsCommand, RecordExpiredProductsCommand } from './commands/create-product.command';
import { ProductCreatedEvent, ProductUpdatedEvent, StockInRecordedEvent, StockOutRecordedEvent, StockTransferredEvent, StockAdjustedEvent } from './commands/create-product.command';
import { GetProductsQuery, GetProductByIdQuery, SearchProductsQuery, GetLowStockProductsQuery, GetProductCategoriesQuery, GetProductBrandsQuery, GetProductUnitsQuery, GetProductStockByBranchQuery } from './queries/get-products.query';
import { ProductService } from './product.service';
import { ProductWorkflowService } from './product-workflow.service';
import { ProductDto, UpdateProductDto, StockInDto, StockOutDto, StockTransferDto, StockAdjustmentDto, RecordDamagedGoodsDto, RecordExpiredProductsDto, SearchProductsDto, GetLowStockDto, CategoryDto } from './dto/product.dto';
import { CreateInventoryCountDto, InventoryCountLinesDto, ProductImportDto } from './dto/product-workflow.dto';

@ApiTags('Products')
@ApiBearerAuth()
@UseInterceptors(RequestIdInterceptor, TransformInterceptor)
@UseFilters(AllExceptionsFilter)
@Controller('products')
export class ProductController {
  constructor(
    private commandDispatcher: CommandBus,
    private queryDispatcher: QueryBus,
    private productService: ProductService,
    private productWorkflow: ProductWorkflowService,
  ) {}

  @Post('import')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.INVENTORY_OFFICER, BusinessRole.PROCUREMENT_OFFICER)
  @Permissions('products.create')
  @ApiOperation({ summary: 'Import products from CSV; validation errors prevent all inserts' })
  @HttpCode(HttpStatus.OK)
  async importProducts(@Body(ValidationPipe) dto: ProductImportDto, @CurrentUser() user: { tenantId?: string; branchId?: string; userId?: string }) {
    const result = await this.productWorkflow.importCsv(dto, user);
    return { status: result.errors.length ? 'error' : 'success', message: result.errors.length ? 'Import validation failed' : 'Products imported', data: result };
  }

  @Post('stock-counts')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.INVENTORY_OFFICER)
  @Permissions('inventory.adjust')
  @ApiOperation({ summary: 'Create a physical stock count for an outlet' })
  @HttpCode(HttpStatus.CREATED)
  async createStockCount(@Body(ValidationPipe) dto: CreateInventoryCountDto, @CurrentUser() user: { tenantId?: string; branchId?: string; userId?: string }) {
    const result = await this.productWorkflow.createCount(dto, user);
    return { status: 'success', message: 'Stock count created', data: result };
  }

  @Post('stock-counts/:id/open')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.INVENTORY_OFFICER)
  @Permissions('inventory.adjust')
  @ApiOperation({ summary: 'Open a draft stock count' })
  async openStockCount(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: { tenantId?: string; branchId?: string }) {
    const result = await this.productWorkflow.openCount(id, user);
    return { status: 'success', message: 'Stock count opened', data: result };
  }

  @Get('stock-counts')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.INVENTORY_OFFICER, BusinessRole.AUDITOR)
  @Permissions('inventory.view')
  @ApiOperation({ summary: 'List stock counts for the current tenant and outlet scope' })
  async listStockCounts(@CurrentUser() user: { tenantId?: string; branchId?: string }) {
    const result = await this.productWorkflow.listCounts(user);
    return { status: 'success', message: 'Stock counts retrieved', data: result };
  }

  @Put('stock-counts/:id/lines')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.INVENTORY_OFFICER)
  @Permissions('inventory.adjust')
  @ApiOperation({ summary: 'Record or replace counted quantities on an open stock count' })
  async setStockCountLines(@Param('id', ParseUUIDPipe) id: string, @Body(ValidationPipe) dto: InventoryCountLinesDto, @CurrentUser() user: { tenantId?: string; branchId?: string; userId?: string }) {
    const result = await this.productWorkflow.addCountLines(id, dto.lines, user);
    return { status: 'success', message: 'Stock count lines saved', data: result };
  }

  @Get('stock-counts/:id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.INVENTORY_OFFICER, BusinessRole.AUDITOR)
  @Permissions('inventory.view')
  @ApiOperation({ summary: 'Get stock count and its lines' })
  async getStockCount(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: { tenantId?: string; branchId?: string }) {
    const result = await this.productWorkflow.getCount(id, user);
    return { status: 'success', message: 'Stock count retrieved', data: result };
  }

  @Post('stock-counts/:id/complete')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.INVENTORY_OFFICER)
  @Permissions('inventory.adjust')
  @ApiOperation({ summary: 'Reconcile counted quantities and complete a stock count atomically' })
  async completeStockCount(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: { tenantId?: string; branchId?: string; userId?: string }) {
    const result = await this.productWorkflow.completeCount(id, user);
    return { status: 'success', message: 'Stock count reconciled', data: result };
  }

  @Post(':id/barcode')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.INVENTORY_OFFICER)
  @Permissions('products.edit')
  @ApiOperation({ summary: 'Generate and persist a unique barcode for a product' })
  async generateBarcode(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: { tenantId?: string; branchId?: string }) {
    const result = await this.productWorkflow.generateBarcode(id, user);
    return { status: 'success', message: 'Barcode generated', data: result };
  }

  // ─── CRUD Operations ──────────────────────────────────────────────────

  @Post()
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.INVENTORY_OFFICER, BusinessRole.PROCUREMENT_OFFICER)
  @Permissions('products.create')
  @ApiOperation({ summary: 'Create a new product' })
  @ApiCreatedResponse({ description: 'Product created successfully' })
  @HttpCode(HttpStatus.CREATED)
  async create(@Body(ValidationPipe) dto: ProductDto) {
    const command = new CreateProductCommand(
      dto.tenantId,
      dto.branchId,
      dto.sku,
      dto.barcode,
      dto.name,
      dto.description,
      dto.categoryId,
      dto.brandId,
      dto.unitId,
      dto.costPrice || 0,
      dto.sellingPrice || 0,
      dto.markup || 0,
      (dto.stockQty ?? dto.quantity ?? 0) as number,
      dto.reorderPoint || 0,
      dto.minStockQty || 0,
      dto.maxStockQty || 0,
      dto.isOnlineVisible || false,
      dto.isOnlinePurchasable || false,
      dto.isPrescriptionRequired || false,
      dto.isFeatured || false,
      dto.weight,
      dto.weightUnit,
      dto.dimensions,
      dto.expiryDate ? new Date(dto.expiryDate) : undefined,
      dto.batchNumber,
      dto.serialNumber,
      dto.images || [],
      dto.tags || [],
      dto.attributes || {},
      dto.variants || [],
      dto.bundles || [],
      undefined,
      dto.createdBy,
      dto.isActive ?? true,
    );

    const result = await this.commandDispatcher.execute(command);

    return {
      status: 'success',
      message: 'Product created successfully',
      data: result,
      meta: { requestId: (dto as any).requestId, timestamp: new Date().toISOString() },
    };
  }

  @Get()
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.CASHIER, BusinessRole.INVENTORY_OFFICER, BusinessRole.PROCUREMENT_OFFICER, BusinessRole.SALES_REPRESENTATIVE, BusinessRole.AUDITOR)
  @Permissions('products.view')
  @ApiOperation({ summary: 'List products with filters' })
  @ApiOkResponse({ description: 'Paginated list of products' })
  async list(@Query(ValidationPipe) query: GetProductsQuery) {
    const result = await this.queryDispatcher.execute(query);

    return {
      status: 'success',
      message: 'Products retrieved successfully',
      data: result,
      meta: { requestId: (query as any).requestId, timestamp: new Date().toISOString(), pagination: { page: query.page, limit: query.limit, totalItems: result.total, totalPages: result.totalPages } },
    };
  }

  @Get('search')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.CASHIER, BusinessRole.INVENTORY_OFFICER, BusinessRole.SALES_REPRESENTATIVE, BusinessRole.AUDITOR)
  @Permissions('products.view')
  @ApiOperation({ summary: 'Search products by term' })
  @ApiOkResponse({ description: 'Search results' })
  async search(
    @Query(ValidationPipe) query: SearchProductsDto,
    @CurrentUser() user: { tenantId?: string; branchId?: string; activeBranchId?: string },
  ) {
    if (!user.tenantId) throw new ForbiddenException('Business tenant context is required');
    const result = await this.queryDispatcher.execute(new SearchProductsQuery(
      user.tenantId,
      query.query || '',
      user.activeBranchId || user.branchId,
      query.limit || 20,
    ));

    return {
      status: 'success',
      message: 'Products found',
      data: result,
    };
  }

  @Get('low-stock')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.INVENTORY_OFFICER)
  @Permissions('inventory.view', 'inventory.stockIn')
  @ApiOperation({ summary: 'Get products with low or out of stock' })
  @ApiOkResponse({ description: 'Low stock products' })
  async lowStock(@Query(ValidationPipe) query: GetLowStockDto) {
    const result = await this.queryDispatcher.execute(new GetLowStockProductsQuery(
      query.tenantId,
      query.branchId,
      query.includeOutOfStock !== false,
      query.threshold,
    ));

    return {
      status: 'success',
      message: 'Low stock products retrieved',
      data: result,
    };
  }

  @Get('categories')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.INVENTORY_OFFICER, BusinessRole.PROCUREMENT_OFFICER, BusinessRole.AUDITOR)
  @Permissions('products.view', 'categories.view')
  @ApiOperation({ summary: 'List product categories' })
  @ApiOkResponse({ description: 'Product categories' })
  async categories(@Query(ValidationPipe) query: GetProductCategoriesQuery, @CurrentUser() user: { tenantId?: string }) {
    const tenantId = user?.tenantId || query?.tenantId;
    if (!tenantId) throw new ForbiddenException('Business tenant context is required');
    const result = await this.queryDispatcher.execute(new GetProductCategoriesQuery(tenantId, query?.parentCategoryId, query?.page ?? 1, query?.limit ?? 100));

    return {
      status: 'success',
      message: 'Categories retrieved',
      data: result,
    };
  }

  @Post('categories')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.INVENTORY_OFFICER, BusinessRole.PROCUREMENT_OFFICER)
  @Permissions('categories.create')
  @ApiOperation({ summary: 'Create a product category' })
  @HttpCode(HttpStatus.CREATED)
  async createCategory(@Body(ValidationPipe) dto: CategoryDto, @CurrentUser() user: { tenantId?: string }) {
    const tenantId = user?.tenantId || dto?.tenantId;
    const result = await this.productService.createCategory(tenantId, dto);
    return { status: 'success', message: 'Category created', data: result };
  }

  @Put('categories/:id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.INVENTORY_OFFICER, BusinessRole.PROCUREMENT_OFFICER)
  @Permissions('categories.edit')
  @ApiOperation({ summary: 'Update a product category' })
  @HttpCode(HttpStatus.OK)
  async updateCategory(@Param('id', ParseUUIDPipe) id: string, @Body(ValidationPipe) dto: CategoryDto, @CurrentUser() user: { tenantId?: string }) {
    const tenantId = user?.tenantId || dto?.tenantId;
    const result = await this.productService.updateCategory(id, tenantId, dto);
    return { status: 'success', message: 'Category updated', data: result };
  }

  @Delete('categories/:id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.INVENTORY_OFFICER)
  @Permissions('categories.delete')
  @ApiOperation({ summary: 'Delete a product category' })
  @HttpCode(HttpStatus.OK)
  async deleteCategory(@Param('id', ParseUUIDPipe) id: string, @Query('tenantId') tenantId: string, @CurrentUser() user: { tenantId?: string }) {
    await this.productService.deleteCategory(id, user?.tenantId || tenantId);
    return { status: 'success', message: 'Category deleted' };
  }

  @Get('brands')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.INVENTORY_OFFICER, BusinessRole.PROCUREMENT_OFFICER, BusinessRole.AUDITOR)
  @Permissions('products.view', 'brands.view')
  @ApiOperation({ summary: 'List product brands' })
  @ApiOkResponse({ description: 'Product brands' })
  async brands(@Query(ValidationPipe) query: GetProductBrandsQuery) {
    const result = await this.queryDispatcher.execute(query);

    return {
      status: 'success',
      message: 'Brands retrieved',
      data: result,
    };
  }

  @Post('brands')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.INVENTORY_OFFICER, BusinessRole.PROCUREMENT_OFFICER)
  @Permissions('brands.create')
  @HttpCode(HttpStatus.CREATED)
  async createBrand(@Body(ValidationPipe) dto: any, @CurrentUser() user: { tenantId?: string }) {
    const result = await this.productService.createBrand(user?.tenantId || dto?.tenantId, dto);
    return { status: 'success', message: 'Brand created', data: result };
  }

  @Get('units')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.INVENTORY_OFFICER, BusinessRole.PROCUREMENT_OFFICER, BusinessRole.AUDITOR)
  @Permissions('products.view', 'units.view')
  @ApiOperation({ summary: 'List product units of measurement' })
  @ApiOkResponse({ description: 'Product units' })
  async units(@Query(ValidationPipe) query: GetProductUnitsQuery) {
    const result = await this.queryDispatcher.execute(query);

    return {
      status: 'success',
      message: 'Units retrieved',
      data: result,
    };
  }

  @Post('units')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.INVENTORY_OFFICER, BusinessRole.PROCUREMENT_OFFICER)
  @Permissions('units.create')
  @HttpCode(HttpStatus.CREATED)
  async createUnit(@Body(ValidationPipe) dto: any, @CurrentUser() user: { tenantId?: string }) {
    const result = await this.productService.createUnit(user?.tenantId || dto?.tenantId, dto);
    return { status: 'success', message: 'Unit created', data: result };
  }

  @Get(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.INVENTORY_OFFICER, BusinessRole.PROCUREMENT_OFFICER, BusinessRole.SALES_REPRESENTATIVE, BusinessRole.AUDITOR)
  @Permissions('products.view')
  @ApiOperation({ summary: 'Get product by ID' })
  @ApiOkResponse({ description: 'Product details' })
  @ApiNotFoundResponse({ description: 'Product not found' })
  async getById(@Param('id', ParseUUIDPipe) id: string, @Query('tenantId') tenantId: string) {
    const result = await this.queryDispatcher.execute(new GetProductByIdQuery(id, tenantId));

    return {
      status: 'success',
      message: 'Product retrieved',
      data: result,
    };
  }

  @Put(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.INVENTORY_OFFICER, BusinessRole.PROCUREMENT_OFFICER)
  @Permissions('products.edit')
  @ApiOperation({ summary: 'Update product' })
  @ApiOkResponse({ description: 'Product updated' })
  @ApiNotFoundResponse({ description: 'Product not found' })
  async update(@Param('id', ParseUUIDPipe) id: string, @Body(ValidationPipe) dto: UpdateProductDto) {
    const command = new UpdateProductCommand(
      id,
      dto.tenantId,
      dto.name,
      dto.description,
      dto.categoryId,
      dto.brandId,
      dto.unitId,
      dto.costPrice,
      dto.sellingPrice,
      dto.markup,
      (dto.stockQty ?? dto.quantity),
      dto.reorderPoint,
      dto.minStockQty,
      dto.maxStockQty,
      dto.isOnlineVisible,
      dto.isOnlinePurchasable,
      dto.isPrescriptionRequired,
      dto.isFeatured,
      dto.weight,
      dto.weightUnit,
      dto.dimensions,
      dto.images,
      dto.tags,
      dto.attributes,
      dto.variants,
      dto.bundles,
      dto.expiryDate ? new Date(dto.expiryDate) : undefined,
      dto.batchNumber,
      dto.serialNumber,
      dto.updatedBy,
      dto.isActive,
    );

    const result = await this.commandDispatcher.execute(command);

    return {
      status: 'success',
      message: 'Product updated successfully',
      data: result,
    };
  }

  @Delete(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.INVENTORY_OFFICER)
  @Permissions('products.delete')
  @ApiOperation({ summary: 'Delete product' })
  @ApiOkResponse({ description: 'Product deleted' })
  @ApiNotFoundResponse({ description: 'Product not found' })
  @HttpCode(HttpStatus.OK)
  async delete(@Param('id', ParseUUIDPipe) id: string, @Query('tenantId') tenantId: string) {
    await this.productService.deleteProduct(id, tenantId);

    return {
      status: 'success',
      message: 'Product deleted successfully',
    };
  }

  // ─── Stock Operations ──────────────────────────────────────────────────

  @Post(':id/stock-in')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.INVENTORY_OFFICER, BusinessRole.PROCUREMENT_OFFICER)
  @Permissions('inventory.stockIn')
  @ApiOperation({ summary: 'Record stock in (receive inventory)' })
  @ApiCreatedResponse({ description: 'Stock in recorded' })
  @HttpCode(HttpStatus.CREATED)
  async stockIn(@Param('id', ParseUUIDPipe) productId: string, @Body(ValidationPipe) dto: StockInDto) {
    const command = new StockInCommand(
      dto.tenantId,
      productId,
      dto.branchId,
      dto.quantity,
      dto.costPrice,
      dto.supplierId,
      dto.purchaseOrderId,
      dto.batchNumber,
      dto.expiryDate ? new Date(dto.expiryDate) : undefined,
      dto.serialNumber,
      dto.reference,
      dto.receivedBy,
      new Date(),
      dto.notes,
    );

    const result = await this.commandDispatcher.execute(command);

    return {
      status: 'success',
      message: 'Stock received successfully',
      data: result,
    };
  }

  @Post(':id/stock-out')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.INVENTORY_OFFICER, BusinessRole.CASHIER)
  @Permissions('inventory.stockOut')
  @ApiOperation({ summary: 'Record stock out (sell/dispatch)' })
  @ApiCreatedResponse({ description: 'Stock out recorded' })
  @HttpCode(HttpStatus.CREATED)
  async stockOut(@Param('id', ParseUUIDPipe) productId: string, @Body(ValidationPipe) dto: StockOutDto) {
    const command = new StockOutCommand(
      dto.tenantId,
      productId,
      dto.branchId,
      dto.quantity,
      dto.sellingPrice,
      dto.saleId,
      dto.orderId,
      dto.transferredFromBranchId,
      dto.adjustedBy,
      new Date(),
      undefined,
      dto.notes,
    );

    const result = await this.commandDispatcher.execute(command);

    return {
      status: 'success',
      message: 'Stock out recorded successfully',
      data: result,
    };
  }

  @Post(':id/transfer')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.INVENTORY_OFFICER)
  @Permissions('inventory.transfer')
  @ApiOperation({ summary: 'Transfer stock between branches' })
  @ApiCreatedResponse({ description: 'Stock transfer recorded' })
  @HttpCode(HttpStatus.CREATED)
  async transfer(@Param('id', ParseUUIDPipe) productId: string, @Body(ValidationPipe) dto: StockTransferDto) {
    const command = new StockTransferCommand(
      dto.tenantId,
      productId,
      dto.fromBranchId,
      dto.toBranchId,
      dto.quantity,
      dto.costPrice,
      dto.reference,
      dto.transferredBy,
      new Date(),
      dto.notes,
    );

    const result = await this.commandDispatcher.execute(command);

    return {
      status: 'success',
      message: 'Stock transferred successfully',
      data: result,
    };
  }

  @Post(':id/adjust')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.INVENTORY_OFFICER)
  @Permissions('inventory.adjust')
  @ApiOperation({ summary: 'Adjust stock (manual correction)' })
  @ApiCreatedResponse({ description: 'Stock adjustment recorded' })
  @HttpCode(HttpStatus.CREATED)
  async adjust(
    @Param('id', ParseUUIDPipe) productId: string,
    @Body(ValidationPipe) dto: StockAdjustmentDto,
    @CurrentUser() user: { tenantId?: string; branchId?: string; userId?: string },
  ) {
    if (!user.tenantId) throw new ForbiddenException('Business tenant context is required');
    const command = new StockAdjustmentCommand(
      user.tenantId,
      productId,
      user.branchId || dto.branchId,
      dto.quantityChange,
      dto.reason,
      user.userId,
      new Date(),
      dto.notes,
    );

    const result = await this.commandDispatcher.execute(command);

    return {
      status: 'success',
      message: 'Stock adjusted successfully',
      data: result,
    };
  }

  @Post(':id/damaged')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.INVENTORY_OFFICER)
  @Permissions('inventory.damaged')
  @ApiOperation({ summary: 'Record damaged goods' })
  @ApiCreatedResponse({ description: 'Damaged goods recorded' })
  @HttpCode(HttpStatus.CREATED)
  async recordDamaged(
    @Param('id', ParseUUIDPipe) productId: string,
    @Body(ValidationPipe) dto: RecordDamagedGoodsDto,
    @CurrentUser() user: { tenantId?: string; branchId?: string; userId?: string },
  ) {
    if (!user.tenantId) throw new ForbiddenException('Business tenant context is required');
    const command = new RecordDamagedGoodsCommand(
      user.tenantId,
      productId,
      user.branchId || dto.branchId,
      dto.quantity,
      dto.reason,
      user.userId,
      new Date(),
      dto.notes,
    );

    const result = await this.commandDispatcher.execute(command);

    return {
      status: 'success',
      message: 'Damaged goods recorded successfully',
      data: result,
    };
  }

  @Post(':id/expired')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.INVENTORY_OFFICER)
  @Permissions('inventory.expired')
  @ApiOperation({ summary: 'Record expired products' })
  @ApiCreatedResponse({ description: 'Expired products recorded' })
  @HttpCode(HttpStatus.CREATED)
  async recordExpired(
    @Param('id', ParseUUIDPipe) productId: string,
    @Body(ValidationPipe) dto: RecordExpiredProductsDto,
    @CurrentUser() user: { tenantId?: string; branchId?: string; userId?: string },
  ) {
    if (!user.tenantId) throw new ForbiddenException('Business tenant context is required');
    const command = new RecordExpiredProductsCommand(
      user.tenantId,
      productId,
      user.branchId || dto.branchId,
      dto.quantity,
      new Date(dto.expiryDate),
      user.userId,
      new Date(),
      dto.notes,
    );

    const result = await this.commandDispatcher.execute(command);

    return {
      status: 'success',
      message: 'Expired products recorded successfully',
      data: result,
    };
  }

  @Get(':id/stock-by-branch')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.INVENTORY_OFFICER, BusinessRole.AUDITOR)
  @Permissions('inventory.view')
  @ApiOperation({ summary: 'Get product stock levels by branch' })
  @ApiOkResponse({ description: 'Stock levels by branch' })
  async stockByBranch(@Param('id', ParseUUIDPipe) productId: string, @Query('tenantId') tenantId: string) {
    const result = await this.queryDispatcher.execute(new GetProductStockByBranchQuery(productId, tenantId));

    return {
      status: 'success',
      message: 'Stock levels retrieved',
      data: result,
    };
  }
}
