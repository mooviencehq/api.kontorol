import { BadRequestException } from '@nestjs/common';
import { EntityManager, IsNull } from 'typeorm';
import { BusinessSettings } from '../modules/settings/entities';

/**
 * Server-side pricing rules shared by POS sales, orders and offline sync.
 *
 * The browser never decides what something costs: unit prices come from the
 * product record and tax comes from the business settings. Clients may only
 * send quantities and discounts, and discounts are bounded here.
 */

export function roundMoney(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

/** Tax rate (percent) for an outlet, falling back to the business-wide setting. */
export async function resolveTaxRate(
  manager: EntityManager,
  tenantId: string,
  branchId?: string | null,
): Promise<number> {
  const repo = manager.getRepository(BusinessSettings);
  const branchSettings = branchId ? await repo.findOne({ where: { tenantId, branchId } }) : null;
  const settings = branchSettings || (await repo.findOne({ where: { tenantId, branchId: IsNull() } }))
    || (await repo.findOne({ where: { tenantId }, order: { createdAt: 'ASC' } }));
  const rate = Number(settings?.taxRate || 0);
  return Number.isFinite(rate) && rate > 0 ? Math.min(rate, 100) : 0;
}

/** Validate a line discount against the line amount. */
export function boundedLineDiscount(discount: unknown, unitPrice: number, quantity: number, label: string): number {
  const value = Number(discount || 0);
  if (!Number.isFinite(value) || value < 0) throw new BadRequestException(`Discount on ${label} cannot be negative`);
  if (value > unitPrice * quantity) throw new BadRequestException(`Discount on ${label} is larger than the line amount`);
  return roundMoney(value);
}

/** Totals for a basket whose line totals are already server-priced. */
export function computeTotals(lineTotals: number[], saleDiscount: unknown, taxRate: number, extra = 0) {
  const subtotal = roundMoney(lineTotals.reduce((sum, value) => sum + value, 0));
  const discount = Number(saleDiscount || 0);
  if (!Number.isFinite(discount) || discount < 0) throw new BadRequestException('Discount cannot be negative');
  if (discount > subtotal) throw new BadRequestException('Discount cannot be larger than the subtotal');
  const taxable = subtotal - discount;
  const tax = roundMoney((taxable * taxRate) / 100);
  return { subtotal, discount: roundMoney(discount), tax, total: roundMoney(taxable + tax + Number(extra || 0)) };
}
