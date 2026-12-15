import {
  Controller, Get, Post, Put, Delete, Body, Param, Query,
  UseInterceptors, UseFilters, HttpCode, HttpStatus, ParseUUIDPipe, ValidationPipe,
  BadRequestException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiOkResponse, ApiCreatedResponse, ApiNotFoundResponse } from '@nestjs/swagger';
import { Roles, Permissions } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { BusinessRole } from '../../core/roles/roles.enum';
import { RequestIdInterceptor } from '../../common/interceptors/request-id.interceptor';
import { TransformInterceptor } from '../../common/guards/transform.interceptor';
import { AllExceptionsFilter } from '../../common/filters/all-exceptions.filter';
import { FinanceService } from './finance.service';
import { WalletService } from './wallet.service';
import {
  CreateBankStatementDto, CreateBankTransactionDto, CreateFinanceDto,
  CreateJournalEntryDto, FinanceQueryDto, FinanceReportQueryDto,
  MatchBankTransactionDto, UnmatchBankTransactionDto, UpdateFinanceDto,
  UpdateJournalEntryDto, CreateWalletWithdrawalDto, UpdateWalletWithdrawalDto,
} from './finance.dto';

interface AuthUser { userId: string; tenantId?: string; branchId?: string; }

@ApiTags('Finance')
@ApiBearerAuth()
@UseInterceptors(RequestIdInterceptor, TransformInterceptor)
@UseFilters(AllExceptionsFilter)
@Controller('finance')
export class FinanceController {
  constructor(private readonly service: FinanceService, private readonly walletService: WalletService) {}

  @Post()
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.ACCOUNTANT)
  @Permissions('expenses.create', 'income.create')
  @ApiOperation({ summary: 'Record an expense or income entry' })
  @ApiCreatedResponse({ description: 'Created' })
  @HttpCode(HttpStatus.CREATED)
  async create(@Body(ValidationPipe) dto: CreateFinanceDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.create(dto, user.tenantId, user.branchId, user.userId);
    return { status: 'success', message: 'Finance record created', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get()
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.ACCOUNTANT, BusinessRole.AUDITOR)
  @Permissions('expenses.view', 'income.view')
  @ApiOperation({ summary: 'List finance records' })
  @ApiOkResponse({ description: 'Paginated records' })
  async list(@Query(ValidationPipe) query: FinanceQueryDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.findAll(query, user.tenantId);
    return {
      status: 'success', message: 'Finance records retrieved', data: result,
      meta: { timestamp: new Date().toISOString(), pagination: { page: result.page, limit: result.limit, totalItems: result.total, totalPages: result.totalPages } },
    };
  }

  @Get('summary')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.ACCOUNTANT, BusinessRole.AUDITOR)
  @Permissions('financialDashboard', 'expenses.view')
  @ApiOperation({ summary: 'Financial summary for a period' })
  @ApiOkResponse({ description: 'Summary' })
  async summary(@Query(ValidationPipe) query: FinanceReportQueryDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.summary(query, user.tenantId);
    return { status: 'success', message: 'Summary retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get('wallet')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.ACCOUNTANT, BusinessRole.AUDITOR)
  @Permissions('financialDashboard', 'expenses.view')
  async wallet(@CurrentUser() user: AuthUser) {
    if (!user.tenantId) throw new BadRequestException('Tenant context is required');
    const result = await this.walletService.getWallet(user.tenantId);
    return { status: 'success', message: 'Wallet retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Post('wallet/withdrawals')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.ACCOUNTANT)
  @Permissions('expenses.create', 'financialDashboard')
  @HttpCode(HttpStatus.CREATED)
  async requestWithdrawal(@Body(ValidationPipe) dto: CreateWalletWithdrawalDto, @CurrentUser() user: AuthUser) {
    if (!user.tenantId) throw new BadRequestException('Tenant context is required');
    const result = await this.walletService.requestWithdrawal(dto, user.tenantId, user.userId);
    return { status: 'success', message: 'Withdrawal request submitted', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  /**
   * A business can only cancel its own pending request. Approval and payout
   * are done by platform staff (PUT /platform-admin/withdrawals/:id/status).
   */
  @Post('wallet/withdrawals/:id/cancel')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.ACCOUNTANT)
  @Permissions('expenses.create', 'financialDashboard')
  @HttpCode(HttpStatus.OK)
  async cancelWithdrawal(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    if (!user.tenantId) throw new BadRequestException('Tenant context is required');
    const result = await this.walletService.cancelWithdrawal(id, user.tenantId, user.userId);
    return { status: 'success', message: 'Withdrawal cancelled', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get('expenses/by-category')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.ACCOUNTANT, BusinessRole.AUDITOR)
  @Permissions('expenses.view')
  @ApiOperation({ summary: 'Expenses grouped by category' })
  @ApiOkResponse({ description: 'Breakdown' })
  async expensesByCategory(@Query(ValidationPipe) query: FinanceReportQueryDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.expensesByCategory(query, user.tenantId);
    return { status: 'success', message: 'Expenses by category retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get('income/by-source')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.ACCOUNTANT, BusinessRole.AUDITOR)
  @Permissions('income.view')
  @ApiOperation({ summary: 'Income grouped by source' })
  @ApiOkResponse({ description: 'Breakdown' })
  async incomeBySource(@Query(ValidationPipe) query: FinanceReportQueryDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.incomeBySource(query, user.tenantId);
    return { status: 'success', message: 'Income by source retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Post('journal-entries')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.ACCOUNTANT)
  @Permissions('expenses.create')
  @ApiOperation({ summary: 'Create a journal entry draft' })
  @HttpCode(HttpStatus.CREATED)
  async createJournalEntry(@Body(ValidationPipe) dto: CreateJournalEntryDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.createJournalEntry(dto, user.tenantId, user.branchId, user.userId);
    return { status: 'success', message: 'Journal draft created', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get('journal-entries')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.ACCOUNTANT, BusinessRole.AUDITOR)
  @Permissions('expenses.view')
  @ApiOperation({ summary: 'List tenant journal entries' })
  async listJournalEntries(@Query() query: any, @CurrentUser() user: AuthUser) {
    const result = await this.service.listJournalEntries(query, user.tenantId);
    return { status: 'success', message: 'Journal entries retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get('journal-entries/:id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.ACCOUNTANT, BusinessRole.AUDITOR)
  @Permissions('expenses.view')
  @ApiOperation({ summary: 'Get a journal entry and its lines' })
  async getJournalEntry(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    const result = await this.service.getJournalEntry(id, user.tenantId);
    return { status: 'success', message: 'Journal entry retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Put('journal-entries/:id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.ACCOUNTANT)
  @Permissions('expenses.edit')
  @ApiOperation({ summary: 'Update a journal draft; posted entries cannot be changed' })
  async updateJournalEntry(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(ValidationPipe) dto: UpdateJournalEntryDto,
    @CurrentUser() user: AuthUser,
  ) {
    const result = await this.service.updateJournalEntry(id, dto, user.tenantId);
    return { status: 'success', message: 'Journal draft updated', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Post('journal-entries/:id/post')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.ACCOUNTANT)
  @Permissions('expenses.edit')
  @ApiOperation({ summary: 'Post a balanced journal draft' })
  async postJournalEntry(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    const result = await this.service.postJournalEntry(id, user.tenantId, user.userId);
    return { status: 'success', message: 'Journal entry posted', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Delete('journal-entries/:id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.ACCOUNTANT)
  @Permissions('expenses.delete')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeJournalEntry(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    await this.service.removeJournalEntry(id, user.tenantId);
    return { status: 'success', message: 'Journal draft deleted', meta: { timestamp: new Date().toISOString() } };
  }

  @Post('bank-statements')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.ACCOUNTANT)
  @Permissions('expenses.edit')
  @ApiOperation({ summary: 'Create a tenant bank statement' })
  @HttpCode(HttpStatus.CREATED)
  async createBankStatement(@Body(ValidationPipe) dto: CreateBankStatementDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.createBankStatement(dto, user.tenantId, user.branchId, user.userId);
    return { status: 'success', message: 'Bank statement created', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get('bank-statements')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.ACCOUNTANT, BusinessRole.AUDITOR)
  @Permissions('expenses.view')
  @ApiOperation({ summary: 'List tenant bank statements' })
  async listBankStatements(@CurrentUser() user: AuthUser) {
    const result = await this.service.listBankStatements(user.tenantId);
    return { status: 'success', message: 'Bank statements retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Post('bank-statements/:id/transactions')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.ACCOUNTANT)
  @Permissions('expenses.edit')
  @HttpCode(HttpStatus.CREATED)
  async createBankTransaction(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(ValidationPipe) dto: CreateBankTransactionDto,
    @CurrentUser() user: AuthUser,
  ) {
    const result = await this.service.createBankTransaction(id, dto, user.tenantId, user.userId);
    return { status: 'success', message: 'Bank transaction imported as unmatched', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get('bank-statements/:id/transactions')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.ACCOUNTANT, BusinessRole.AUDITOR)
  @Permissions('expenses.view')
  async listBankTransactions(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    const result = await this.service.listBankTransactions(id, user.tenantId);
    return { status: 'success', message: 'Bank transactions retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Post('bank-transactions/:id/match')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.ACCOUNTANT)
  @Permissions('expenses.edit')
  async reconcileBankTransaction(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(ValidationPipe) dto: MatchBankTransactionDto,
    @CurrentUser() user: AuthUser,
  ) {
    const result = await this.service.reconcileBankTransaction(id, dto, user.tenantId, user.userId);
    return { status: 'success', message: 'Bank transaction matched', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Post('bank-transactions/:id/unmatch')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.ACCOUNTANT)
  @Permissions('expenses.edit')
  async unmatchBankTransaction(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(ValidationPipe) dto: UnmatchBankTransactionDto,
    @CurrentUser() user: AuthUser,
  ) {
    const result = await this.service.unmatchBankTransaction(id, dto, user.tenantId, user.userId);
    return { status: 'success', message: 'Bank transaction marked unmatched', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get('bank-transactions/:id/audit')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.ACCOUNTANT, BusinessRole.AUDITOR)
  @Permissions('expenses.view')
  async bankTransactionAudit(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    const result = await this.service.bankTransactionAudit(id, user.tenantId);
    return { status: 'success', message: 'Reconciliation audit retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.ACCOUNTANT, BusinessRole.AUDITOR)
  @Permissions('expenses.view', 'income.view')
  @ApiOperation({ summary: 'Get a finance record' })
  @ApiOkResponse({ description: 'Record' })
  @ApiNotFoundResponse({ description: 'Not found' })
  async findOne(@Param('id', ParseUUIDPipe) id: string, @Query('type') type: string, @CurrentUser() user: AuthUser) {
    const result = await this.service.findOne(id, user.tenantId, type);
    return { status: 'success', message: 'Finance record retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Put(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.ACCOUNTANT)
  @Permissions('expenses.edit', 'income.edit')
  @ApiOperation({ summary: 'Update a finance record' })
  async update(@Param('id', ParseUUIDPipe) id: string, @Body(ValidationPipe) dto: UpdateFinanceDto, @Query('type') type: string, @CurrentUser() user: AuthUser) {
    const result = await this.service.update(id, dto, user.tenantId, type);
    return { status: 'success', message: 'Finance record updated', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Delete(':id')
  @Roles(BusinessRole.BUSINESS_OWNER)
  @Permissions('expenses.delete', 'income.delete')
  @ApiOperation({ summary: 'Delete a finance record' })
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', ParseUUIDPipe) id: string, @Query('type') type: string, @CurrentUser() user: AuthUser) {
    await this.service.remove(id, user.tenantId, type);
    return { status: 'success', message: 'Finance record deleted', meta: { timestamp: new Date().toISOString() } };
  }
}
