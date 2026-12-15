import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, Index } from 'typeorm';

@Entity('expenses')
export class Expense {
  @PrimaryGeneratedColumn('uuid')
  id: string;
  @Column({ type: 'uuid', nullable: true })
  tenantId?: string;
  @Column({ type: 'uuid', nullable: true })
  branchId?: string;
  @Column({ type: 'varchar', length: 255, nullable: true })
  category?: string;
  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true, default: 0 })
  amount?: number;
  @Column({ type: 'text', nullable: true })
  description?: string;
  @Column({ type: 'timestamp', nullable: true })
  date?: Date;
  @Column({ type: 'varchar', length: 255, nullable: true })
  paymentMethod?: string;
  @Column({ default: 'active' })
  status: string;
  @Column({ type: 'uuid', nullable: true })
  createdBy?: string;
  @CreateDateColumn()
  createdAt: Date;
  @UpdateDateColumn()
  updatedAt: Date;
}

@Entity('income')
@Index('idx_income_tenant_order_unique', ['tenantId', 'orderId'], { unique: true, where: '"orderId" IS NOT NULL' })
export class Income {
  @PrimaryGeneratedColumn('uuid')
  id: string;
  @Column({ type: 'uuid', nullable: true })
  tenantId?: string;
  @Column({ type: 'uuid', nullable: true })
  branchId?: string;
  @Column({ type: 'uuid', nullable: true })
  orderId?: string;
  @Column({ type: 'varchar', length: 255, nullable: true })
  source?: string;
  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true, default: 0 })
  amount?: number;
  @Column({ type: 'text', nullable: true })
  description?: string;
  @Column({ type: 'timestamp', nullable: true })
  date?: Date;
  @Column({ default: 'active' })
  status: string;
  @Column({ type: 'uuid', nullable: true })
  createdBy?: string;
  @CreateDateColumn()
  createdAt: Date;
  @UpdateDateColumn()
  updatedAt: Date;
}

@Entity('journal_entries')
export class JournalEntry {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  tenantId: string;

  @Column({ type: 'uuid', nullable: true })
  branchId?: string;

  @Column({ type: 'timestamp' })
  entryDate: Date;

  @Column({ type: 'varchar', length: 100, nullable: true })
  reference?: string;

  @Column({ type: 'text', nullable: true })
  memo?: string;

  @Column({ type: 'varchar', length: 20, default: 'draft' })
  status: 'draft' | 'posted';

  @Column({ type: 'uuid', nullable: true })
  createdBy?: string;

  @Column({ type: 'uuid', nullable: true })
  postedBy?: string;

  @Column({ type: 'timestamp', nullable: true })
  postedAt?: Date;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}

@Entity('journal_entry_lines')
export class JournalEntryLine {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  tenantId: string;

  @Column({ type: 'uuid' })
  entryId: string;

  @Column({ type: 'varchar', length: 100 })
  accountCode: string;

  @Column({ type: 'varchar', length: 255 })
  accountName: string;

  @Column({ type: 'text', nullable: true })
  memo?: string;

  @Column({ type: 'decimal', precision: 12, scale: 2, default: 0 })
  debit: number;

  @Column({ type: 'decimal', precision: 12, scale: 2, default: 0 })
  credit: number;

  @CreateDateColumn()
  createdAt: Date;
}

@Entity('bank_statements')
export class BankStatement {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  tenantId: string;

  @Column({ type: 'uuid', nullable: true })
  branchId?: string;

  @Column({ type: 'varchar', length: 255 })
  bankName: string;

  @Column({ type: 'varchar', length: 255 })
  accountName: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  statementReference?: string;

  @Column({ type: 'date' })
  periodStart: string;

  @Column({ type: 'date' })
  periodEnd: string;

  @Column({ type: 'decimal', precision: 12, scale: 2 })
  openingBalance: number;

  @Column({ type: 'decimal', precision: 12, scale: 2 })
  closingBalance: number;

  @Column({ type: 'uuid', nullable: true })
  createdBy?: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}

@Entity('bank_transactions')
export class BankTransaction {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  tenantId: string;

  @Column({ type: 'uuid' })
  statementId: string;

  @Column({ type: 'uuid', nullable: true })
  branchId?: string;

  @Column({ type: 'timestamp' })
  transactionDate: Date;

  @Column({ type: 'text' })
  description: string;

  @Column({ type: 'decimal', precision: 12, scale: 2 })
  amount: number;

  @Column({ type: 'varchar', length: 10 })
  direction: 'debit' | 'credit';

  @Column({ type: 'varchar', length: 20, default: 'unmatched' })
  reconciliationStatus: 'unmatched' | 'matched';

  @Column({ type: 'varchar', length: 20, nullable: true })
  matchedRecordType?: 'expense' | 'income' | 'sale';

  @Column({ type: 'uuid', nullable: true })
  matchedRecordId?: string;

  @Column({ type: 'timestamp', nullable: true })
  matchedAt?: Date;

  @Column({ type: 'uuid', nullable: true })
  matchedBy?: string;

  @Column({ type: 'text', nullable: true })
  matchNote?: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  externalReference?: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}

@Entity('bank_reconciliation_audits')
export class BankReconciliationAudit {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  tenantId: string;

  @Column({ type: 'uuid' })
  transactionId: string;

  @Column({ type: 'varchar', length: 20 })
  fromStatus: string;

  @Column({ type: 'varchar', length: 20 })
  toStatus: string;

  @Column({ type: 'varchar', length: 20, nullable: true })
  matchedRecordType?: string;

  @Column({ type: 'uuid', nullable: true })
  matchedRecordId?: string;

  @Column({ type: 'text', nullable: true })
  note?: string;

  @Column({ type: 'uuid', nullable: true })
  changedBy?: string;

  @CreateDateColumn()
  createdAt: Date;
}

@Entity('wallet_withdrawals')
@Index('idx_wallet_withdrawals_tenant', ['tenantId'])
export class WalletWithdrawal {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  tenantId: string;

  @Column({ type: 'uuid', nullable: true })
  requestedBy?: string;

  @Column({ type: 'decimal', precision: 12, scale: 2 })
  amount: number;

  @Column({ type: 'varchar', length: 255 })
  bankName: string;

  @Column({ type: 'varchar', length: 255 })
  accountName: string;

  @Column({ type: 'varchar', length: 100 })
  accountNumber: string;

  @Column({ type: 'varchar', length: 20, default: 'pending' })
  status: 'pending' | 'approved' | 'processing' | 'paid' | 'rejected' | 'cancelled';

  /** Bank transfer / payout reference recorded when the withdrawal is paid. */
  @Column({ type: 'varchar', length: 255, nullable: true })
  payoutReference?: string;

  @Column({ type: 'text', nullable: true })
  note?: string;

  @Column({ type: 'uuid', nullable: true })
  processedBy?: string;

  @Column({ type: 'timestamp', nullable: true })
  processedAt?: Date;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}


/**
 * Wallet ledger. Every change to a business's wallet balances is one row, so
 * the balance can always be explained and rebuilt. `bucket` says which balance
 * moved: clearing (paid, not yet released), available (withdrawable) or
 * withdrawing (requested, not yet paid out).
 */
@Entity('wallet_entries')
@Index('idx_wallet_entries_tenant', ['tenantId', 'createdAt'])
@Index('idx_wallet_entries_dedupe', ['tenantId', 'kind', 'reference'], { unique: true })
export class WalletEntry {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  tenantId: string;

  /** online_sale | platform_fee | release | sale_reversal | withdrawal | withdrawal_paid | withdrawal_reversal | adjustment */
  @Column({ type: 'varchar', length: 40 })
  kind: string;

  /** clearing | available | withdrawing */
  @Column({ type: 'varchar', length: 20 })
  bucket: string;

  /** Signed: positive adds to the bucket, negative takes from it. */
  @Column({ type: 'decimal', precision: 14, scale: 2 })
  amount: number;

  @Column({ type: 'decimal', precision: 14, scale: 2, default: 0 })
  availableAfter: number;

  @Column({ type: 'decimal', precision: 14, scale: 2, default: 0 })
  clearingAfter: number;

  /** Idempotency key within (tenant, kind): payment ref, order id, withdrawal id. */
  @Column({ type: 'varchar', length: 255 })
  reference: string;

  @Column({ type: 'uuid', nullable: true })
  orderId?: string;

  @Column({ type: 'uuid', nullable: true })
  withdrawalId?: string;

  @Column({ type: 'text', nullable: true })
  description?: string;

  /** For clearing credits: when they become available if not released earlier. */
  @Column({ type: 'timestamp', nullable: true })
  releaseAt?: Date;

  @Column({ type: 'uuid', nullable: true })
  createdBy?: string;

  @CreateDateColumn()
  createdAt: Date;
}
