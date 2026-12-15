import type Anthropic from '@anthropic-ai/sdk';
import { DataSource } from 'typeorm';

/**
 * Read-only business data tools for the assistant.
 *
 * Security model: the model chooses WHICH question to ask, never WHOSE data.
 * tenantId (and the outlet restriction of the signed-in user) come from the
 * JWT and are bound as SQL parameters on every query. Model-supplied values
 * are validated and only ever passed as parameters, never concatenated.
 */

export type ToolScope = {
  tenantId: string;
  /** null = every outlet of the business; otherwise only these outlets. */
  branchIds: string[] | null;
};

export type MemoryOps = {
  remember: (fact: string) => Promise<unknown>;
  forget: (id: string) => Promise<unknown>;
};

const dateProp = (what: string) => ({ type: 'string', description: `${what} date, YYYY-MM-DD (inclusive). Defaults to 30 days ago / today.` });
const outletProp = { type: 'string', description: 'Optional outlet ID to limit results to one outlet (IDs are listed in the business profile).' };

export const AI_TOOLS: Anthropic.Beta.BetaTool[] = [
  {
    name: 'sales_summary',
    description: 'Completed POS/sales revenue for a period: total revenue, number of sales, average sale value, discounts, tax and refunds. Optionally broken down by day, week, month, outlet, payment method or cashier. Use for questions about revenue, sales trends, best days, outlet comparison or cashier performance.',
    input_schema: {
      type: 'object',
      properties: {
        start_date: dateProp('Start'),
        end_date: dateProp('End'),
        group_by: { type: 'string', enum: ['none', 'day', 'week', 'month', 'outlet', 'payment_method', 'cashier', 'hour_of_day', 'weekday'] },
        outlet_id: outletProp,
      },
      additionalProperties: false,
    },
  },
  {
    name: 'product_performance',
    description: 'Best or worst selling products for a period, by revenue or quantity, with units sold, revenue, estimated cost and gross margin. Use for "what sells most/least", "which products make the most profit", slow movers.',
    input_schema: {
      type: 'object',
      properties: {
        start_date: dateProp('Start'),
        end_date: dateProp('End'),
        sort_by: { type: 'string', enum: ['revenue', 'quantity', 'profit'] },
        direction: { type: 'string', enum: ['top', 'bottom'], description: 'top = best sellers, bottom = slowest sellers among products that sold' },
        limit: { type: 'integer', minimum: 1, maximum: 50 },
        outlet_id: outletProp,
      },
      additionalProperties: false,
    },
  },
  {
    name: 'inventory_status',
    description: 'Current stock: low-stock items (at or below reorder point), out-of-stock items, products that have not sold recently (dead stock), or all stock, with quantities, reorder points, stock value at cost and selling price. Use for restocking, stock value and dead stock questions.',
    input_schema: {
      type: 'object',
      properties: {
        filter: { type: 'string', enum: ['low_stock', 'out_of_stock', 'not_selling', 'all'] },
        search: { type: 'string', description: 'Optional name/SKU text filter' },
        limit: { type: 'integer', minimum: 1, maximum: 100 },
        outlet_id: outletProp,
      },
      required: ['filter'],
      additionalProperties: false,
    },
  },
  {
    name: 'find_products',
    description: 'Look up specific products by name, SKU or barcode: price, cost, margin, stock per outlet, category, and when each last sold.',
    input_schema: {
      type: 'object',
      properties: { query: { type: 'string', minLength: 1 }, limit: { type: 'integer', minimum: 1, maximum: 25 } },
      required: ['query'],
      additionalProperties: false,
    },
  },
  {
    name: 'customer_insights',
    description: 'Customer analysis: top spenders in a period, customers who owe money (outstanding balance), lapsed customers who have not bought in a while, or new customers added in the period.',
    input_schema: {
      type: 'object',
      properties: {
        view: { type: 'string', enum: ['top_spenders', 'owing', 'lapsed', 'new'] },
        start_date: dateProp('Start'),
        end_date: dateProp('End'),
        limit: { type: 'integer', minimum: 1, maximum: 50 },
      },
      required: ['view'],
      additionalProperties: false,
    },
  },
  {
    name: 'finance_summary',
    description: 'Profit and loss view for a period: sales revenue, estimated cost of goods sold, gross profit and margin, other income, expenses by category and net profit estimate.',
    input_schema: {
      type: 'object',
      properties: { start_date: dateProp('Start'), end_date: dateProp('End'), outlet_id: outletProp },
      additionalProperties: false,
    },
  },
  {
    name: 'orders_overview',
    description: 'Orders (online store, marketplaces, manual orders) for a period by status, channel and payment status, including unpaid and unfulfilled orders that need attention.',
    input_schema: {
      type: 'object',
      properties: { start_date: dateProp('Start'), end_date: dateProp('End'), outlet_id: outletProp },
      additionalProperties: false,
    },
  },
  {
    name: 'missed_sales_summary',
    description: 'Demand the business could not serve (customers asked for items that were unavailable) in a period, grouped by item.',
    input_schema: {
      type: 'object',
      properties: { start_date: dateProp('Start'), end_date: dateProp('End'), limit: { type: 'integer', minimum: 1, maximum: 50 } },
      additionalProperties: false,
    },
  },
  {
    name: 'remember_business_fact',
    description: 'Save a durable fact about this business that the owner/staff told you and that will help answer future questions (e.g. opening hours, target margin, which outlet is the flagship, naming conventions). Only save what the user stated or clearly confirmed; never save personal data about customers or staff.',
    input_schema: {
      type: 'object',
      properties: { fact: { type: 'string', minLength: 3, maxLength: 500 } },
      required: ['fact'],
      additionalProperties: false,
    },
  },
  {
    name: 'forget_business_fact',
    description: 'Delete a saved business fact that is wrong or out of date, by its ID from the "What you know about this business" list.',
    input_schema: {
      type: 'object',
      properties: { id: { type: 'string' } },
      required: ['id'],
      additionalProperties: false,
    },
  },
];

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function range(input: any): { from: Date; to: Date; label: string } {
  const today = new Date();
  const end = typeof input?.end_date === 'string' && ISO.test(input.end_date) ? new Date(`${input.end_date}T23:59:59.999Z`) : today;
  const start = typeof input?.start_date === 'string' && ISO.test(input.start_date)
    ? new Date(`${input.start_date}T00:00:00.000Z`)
    : new Date(end.getTime() - 29 * 86400000);
  if (start > end) throw new ToolInputError('start_date must be on or before end_date');
  return { from: start, to: end, label: `${start.toISOString().slice(0, 10)} to ${end.toISOString().slice(0, 10)}` };
}

function clampInt(value: any, fallback: number, max: number): number {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? Math.min(n, max) : fallback;
}

export class ToolInputError extends Error {}

/** Builds a parameterised outlet filter for `alias."branchId"`. */
function outletFilter(scope: ToolScope, input: any, params: any[], alias: string): string {
  let ids = scope.branchIds;
  if (input?.outlet_id) {
    if (!UUID.test(String(input.outlet_id))) throw new ToolInputError('outlet_id must be an outlet ID from the business profile');
    if (ids && !ids.includes(input.outlet_id)) throw new ToolInputError('You do not have access to that outlet');
    ids = [input.outlet_id];
  }
  if (!ids) return '';
  params.push(ids);
  return ` AND ${alias}."branchId" = ANY($${params.length}::uuid[])`;
}

const money = (v: any) => Math.round(Number(v || 0) * 100) / 100;

export async function runTool(name: string, input: any, scope: ToolScope, db: DataSource, memory: MemoryOps): Promise<unknown> {
  const t = scope.tenantId;
  switch (name) {
    case 'sales_summary': {
      const r = range(input);
      const params: any[] = [t, r.from, r.to];
      const where = `s."tenantId" = $1 AND s."createdAt" BETWEEN $2 AND $3 AND s.status NOT IN ('held')${outletFilter(scope, input, params, 's')}`;
      const [totals] = await db.query(
        `SELECT COUNT(*) FILTER (WHERE s.status NOT IN ('refunded','returned')) AS sales,
                COALESCE(SUM(s.total) FILTER (WHERE s.status NOT IN ('refunded','returned')),0) AS revenue,
                COALESCE(SUM(s.discount) FILTER (WHERE s.status NOT IN ('refunded','returned')),0) AS discounts,
                COALESCE(SUM(s.tax) FILTER (WHERE s.status NOT IN ('refunded','returned')),0) AS tax,
                COUNT(*) FILTER (WHERE s.status IN ('refunded','returned')) AS refunds,
                COALESCE(SUM(s.total) FILTER (WHERE s.status IN ('refunded','returned')),0) AS refunded_value
           FROM sales s WHERE ${where}`, params);
      const groups: Record<string, string> = {
        day: `to_char(date_trunc('day', s."createdAt"), 'YYYY-MM-DD')`,
        week: `to_char(date_trunc('week', s."createdAt"), 'YYYY-MM-DD')`,
        month: `to_char(date_trunc('month', s."createdAt"), 'YYYY-MM')`,
        outlet: `COALESCE(b.name, 'Unassigned')`,
        payment_method: `COALESCE(s."paymentMethod", 'unknown')`,
        cashier: `COALESCE(s."cashierName", 'unknown')`,
        hour_of_day: `lpad(extract(hour from s."createdAt")::text, 2, '0') || ':00'`,
        weekday: `to_char(s."createdAt", 'FMDay')`,
      };
      const groupExpr = groups[input?.group_by];
      let breakdown: any[] | undefined;
      if (groupExpr) {
        breakdown = (await db.query(
          `SELECT ${groupExpr} AS key, COUNT(*) AS sales, COALESCE(SUM(s.total),0) AS revenue
             FROM sales s LEFT JOIN branches b ON b.id = s."branchId"
            WHERE ${where} AND s.status NOT IN ('refunded','returned')
            GROUP BY 1 ORDER BY ${['day', 'week', 'month', 'hour_of_day'].includes(input.group_by) ? '1' : '3 DESC'} LIMIT 100`, params,
        )).map((row: any) => ({ [input.group_by]: row.key, sales: Number(row.sales), revenue: money(row.revenue) }));
      }
      const sales = Number(totals.sales);
      return {
        period: r.label,
        revenue: money(totals.revenue), sales, average_sale: sales ? money(totals.revenue / sales) : 0,
        discounts: money(totals.discounts), tax: money(totals.tax),
        refunds: Number(totals.refunds), refunded_value: money(totals.refunded_value),
        ...(breakdown ? { breakdown } : {}),
      };
    }

    case 'product_performance': {
      const r = range(input);
      const params: any[] = [t, r.from, r.to];
      const outlet = outletFilter(scope, input, params, 'si');
      const sortCol = input?.sort_by === 'quantity' ? 'units' : input?.sort_by === 'profit' ? 'profit' : 'revenue';
      const rows = await db.query(
        `SELECT COALESCE(p.name, si."productName") AS product, p.sku, SUM(si.quantity) AS units, SUM(si.total) AS revenue,
                SUM(si.quantity * COALESCE(p."costPrice",0)) AS cost, SUM(si.total) - SUM(si.quantity * COALESCE(p."costPrice",0)) AS profit
           FROM sale_items si JOIN sales s ON s.id = si."saleId" LEFT JOIN products p ON p.id = si."productId"
          WHERE si."tenantId" = $1 AND s."createdAt" BETWEEN $2 AND $3 AND s.status NOT IN ('held','refunded','returned')${outlet}
          GROUP BY 1, 2 ORDER BY ${sortCol} ${input?.direction === 'bottom' ? 'ASC' : 'DESC'} LIMIT ${clampInt(input?.limit, 10, 50)}`, params);
      return {
        period: r.label,
        products: rows.map((row: any) => ({
          product: row.product, sku: row.sku, units_sold: Number(row.units), revenue: money(row.revenue),
          estimated_cost: money(row.cost), gross_profit: money(row.profit),
          margin_percent: Number(row.revenue) ? Math.round((Number(row.profit) / Number(row.revenue)) * 1000) / 10 : null,
        })),
      };
    }

    case 'inventory_status': {
      const params: any[] = [t];
      let where = `p."tenantId" = $1 AND p."isActive" = true${outletFilter(scope, input, params, 'p')}`;
      if (input?.search) { params.push(`%${String(input.search).slice(0, 80)}%`); where += ` AND (p.name ILIKE $${params.length} OR p.sku ILIKE $${params.length})`; }
      const reorder = `GREATEST(COALESCE(p."reorderPoint",0), COALESCE(p."minStockQty",0))`;
      if (input?.filter === 'low_stock') where += ` AND p."stockQty" > 0 AND p."stockQty" <= GREATEST(${reorder}, 5)`;
      if (input?.filter === 'out_of_stock') where += ` AND p."stockQty" <= 0`;
      if (input?.filter === 'not_selling') where += ` AND p."stockQty" > 0 AND NOT EXISTS (SELECT 1 FROM sale_items si WHERE si."productId" = p.id AND si."createdAt" > now() - interval '60 days')`;
      const [summary] = await db.query(
        `SELECT COUNT(*) AS products, COALESCE(SUM(p."stockQty"),0) AS units, COALESCE(SUM(p."stockQty" * COALESCE(p."costPrice",0)),0) AS cost_value,
                COALESCE(SUM(p."stockQty" * COALESCE(p."sellingPrice",0)),0) AS retail_value FROM products p WHERE ${where}`, params);
      const rows = await db.query(
        `SELECT p.name, p.sku, p."stockQty" AS stock, ${reorder} AS reorder_point, p."costPrice" AS cost, p."sellingPrice" AS price, b.name AS outlet,
                (SELECT COALESCE(SUM(si.quantity),0) FROM sale_items si WHERE si."productId" = p.id AND si."createdAt" > now() - interval '30 days') AS sold_30d
           FROM products p LEFT JOIN branches b ON b.id = p."branchId"
          WHERE ${where} ORDER BY ${input?.filter === 'all' ? 'p."stockQty" * COALESCE(p."costPrice",0) DESC' : 'p."stockQty" ASC'} LIMIT ${clampInt(input?.limit, 25, 100)}`, params);
      return {
        filter: input?.filter || 'all',
        matching_products: Number(summary.products), total_units: Number(summary.units),
        stock_value_at_cost: money(summary.cost_value), stock_value_at_price: money(summary.retail_value),
        items: rows.map((row: any) => ({
          name: row.name, sku: row.sku, outlet: row.outlet, stock: Number(row.stock), reorder_point: Number(row.reorder_point),
          cost: money(row.cost), price: money(row.price), sold_last_30_days: Number(row.sold_30d),
          days_of_cover: Number(row.sold_30d) > 0 ? Math.round(Number(row.stock) / (Number(row.sold_30d) / 30)) : null,
        })),
      };
    }

    case 'find_products': {
      const params: any[] = [t, `%${String(input?.query || '').slice(0, 80)}%`];
      const rows = await db.query(
        `SELECT p.name, p.sku, p.barcode, p."sellingPrice" AS price, p."costPrice" AS cost, p."stockQty" AS stock, p."isActive" AS active,
                c.name AS category, b.name AS outlet,
                (SELECT MAX(si."createdAt") FROM sale_items si WHERE si."productId" = p.id) AS last_sold
           FROM products p LEFT JOIN product_categories c ON c.id = p."categoryId" LEFT JOIN branches b ON b.id = p."branchId"
          WHERE p."tenantId" = $1 AND (p.name ILIKE $2 OR p.sku ILIKE $2 OR p.barcode ILIKE $2)${outletFilter(scope, {}, params, 'p')}
          ORDER BY p.name LIMIT ${clampInt(input?.limit, 10, 25)}`, params);
      return rows.map((row: any) => ({
        name: row.name, sku: row.sku, barcode: row.barcode, category: row.category, outlet: row.outlet, active: row.active,
        price: money(row.price), cost: money(row.cost), stock: Number(row.stock),
        margin_percent: Number(row.price) ? Math.round(((Number(row.price) - Number(row.cost)) / Number(row.price)) * 1000) / 10 : null,
        last_sold: row.last_sold ? new Date(row.last_sold).toISOString().slice(0, 10) : 'never',
      }));
    }

    case 'customer_insights': {
      const r = range(input);
      const limit = clampInt(input?.limit, 10, 50);
      if (input?.view === 'owing') {
        const rows = await db.query(
          `SELECT name, phone, balance, "creditLimit" FROM customers WHERE "tenantId" = $1 AND balance > 0 ORDER BY balance DESC LIMIT ${limit}`, [t]);
        const [sum] = await db.query(`SELECT COUNT(*) AS n, COALESCE(SUM(balance),0) AS total FROM customers WHERE "tenantId" = $1 AND balance > 0`, [t]);
        return { customers_owing: Number(sum.n), total_owed: money(sum.total), customers: rows.map((c: any) => ({ name: c.name, phone: c.phone, owes: money(c.balance), credit_limit: money(c.creditLimit) })) };
      }
      if (input?.view === 'new') {
        const rows = await db.query(
          `SELECT name, "createdAt" FROM customers WHERE "tenantId" = $1 AND "createdAt" BETWEEN $2 AND $3 ORDER BY "createdAt" DESC LIMIT ${limit}`, [t, r.from, r.to]);
        const [sum] = await db.query(`SELECT COUNT(*) AS n FROM customers WHERE "tenantId" = $1 AND "createdAt" BETWEEN $2 AND $3`, [t, r.from, r.to]);
        return { period: r.label, new_customers: Number(sum.n), latest: rows.map((c: any) => ({ name: c.name, added: new Date(c.createdAt).toISOString().slice(0, 10) })) };
      }
      if (input?.view === 'lapsed') {
        const rows = await db.query(
          `SELECT c.name, c.phone, MAX(s."createdAt") AS last_purchase, SUM(s.total) AS lifetime
             FROM customers c JOIN sales s ON s."customerId" = c.id AND s.status NOT IN ('held','refunded','returned')
            WHERE c."tenantId" = $1 GROUP BY c.id, c.name, c.phone
           HAVING MAX(s."createdAt") < now() - interval '45 days' ORDER BY lifetime DESC LIMIT ${limit}`, [t]);
        return { definition: 'Bought before but not in the last 45 days, ranked by lifetime spend', customers: rows.map((c: any) => ({ name: c.name, phone: c.phone, last_purchase: new Date(c.last_purchase).toISOString().slice(0, 10), lifetime_spend: money(c.lifetime) })) };
      }
      const rows = await db.query(
        `SELECT COALESCE(c.name, s."customerName") AS name, COUNT(*) AS visits, SUM(s.total) AS spend
           FROM sales s LEFT JOIN customers c ON c.id = s."customerId"
          WHERE s."tenantId" = $1 AND s."createdAt" BETWEEN $2 AND $3 AND s.status NOT IN ('held','refunded','returned') AND s."customerId" IS NOT NULL
          GROUP BY 1 ORDER BY spend DESC LIMIT ${limit}`, [t, r.from, r.to]);
      return { period: r.label, customers: rows.map((c: any) => ({ name: c.name, purchases: Number(c.visits), spend: money(c.spend) })) };
    }

    case 'finance_summary': {
      const r = range(input);
      const params: any[] = [t, r.from, r.to];
      const salesOutlet = outletFilter(scope, input, params, 's');
      const [rev] = await db.query(
        `SELECT COALESCE(SUM(s.total),0) AS revenue FROM sales s WHERE s."tenantId" = $1 AND s."createdAt" BETWEEN $2 AND $3 AND s.status NOT IN ('held','refunded','returned')${salesOutlet}`, params);
      const [cogs] = await db.query(
        `SELECT COALESCE(SUM(si.quantity * COALESCE(p."costPrice",0)),0) AS cogs FROM sale_items si JOIN sales s ON s.id = si."saleId" LEFT JOIN products p ON p.id = si."productId"
          WHERE s."tenantId" = $1 AND s."createdAt" BETWEEN $2 AND $3 AND s.status NOT IN ('held','refunded','returned')${salesOutlet}`, params);
      const p2: any[] = [t, r.from, r.to];
      const expOutlet = outletFilter(scope, input, p2, 'e');
      const expenses = await db.query(
        `SELECT COALESCE(e.category,'Uncategorised') AS category, SUM(e.amount) AS amount FROM expenses e
          WHERE e."tenantId" = $1 AND COALESCE(e.date, e."createdAt") BETWEEN $2 AND $3${expOutlet} GROUP BY 1 ORDER BY 2 DESC`, p2);
      const p3: any[] = [t, r.from, r.to];
      const [income] = await db.query(
        `SELECT COALESCE(SUM(i.amount),0) AS amount FROM income i WHERE i."tenantId" = $1 AND COALESCE(i.date, i."createdAt") BETWEEN $2 AND $3 AND i."orderId" IS NULL${outletFilter(scope, input, p3, 'i')}`, p3);
      const revenue = money(rev.revenue);
      const gross = money(revenue - Number(cogs.cogs));
      const totalExpenses = money(expenses.reduce((sum: number, e: any) => sum + Number(e.amount), 0));
      return {
        period: r.label,
        sales_revenue: revenue, estimated_cost_of_goods: money(cogs.cogs), gross_profit: gross,
        gross_margin_percent: revenue ? Math.round((gross / revenue) * 1000) / 10 : null,
        other_income: money(income.amount), total_expenses: totalExpenses,
        expenses_by_category: expenses.map((e: any) => ({ category: e.category, amount: money(e.amount) })),
        estimated_net_profit: money(gross + Number(income.amount) - totalExpenses),
        note: 'Cost of goods uses each product\'s current cost price.',
      };
    }

    case 'orders_overview': {
      const r = range(input);
      const params: any[] = [t, r.from, r.to];
      const where = `o."tenantId" = $1 AND o."createdAt" BETWEEN $2 AND $3${outletFilter(scope, input, params, 'o')}`;
      const byStatus = await db.query(`SELECT o.status, COUNT(*) AS n, COALESCE(SUM(o.total),0) AS value FROM orders o WHERE ${where} GROUP BY 1 ORDER BY 2 DESC`, params);
      const byChannel = await db.query(`SELECT COALESCE(o.channel,'unknown') AS channel, COUNT(*) AS n, COALESCE(SUM(o.total),0) AS value FROM orders o WHERE ${where} GROUP BY 1 ORDER BY 3 DESC`, params);
      const attention = await db.query(
        `SELECT o."orderNumber", o."customerName", o.total, o.status, o."paymentStatus", o."createdAt" FROM orders o
          WHERE ${where} AND (COALESCE(o."paymentStatus",'unpaid') <> 'paid' OR o.status NOT IN ('completed','delivered','fulfilled','cancelled','refunded'))
          ORDER BY o."createdAt" ASC LIMIT 15`, params);
      return {
        period: r.label,
        by_status: byStatus.map((x: any) => ({ status: x.status, orders: Number(x.n), value: money(x.value) })),
        by_channel: byChannel.map((x: any) => ({ channel: x.channel, orders: Number(x.n), value: money(x.value) })),
        needing_attention: attention.map((o: any) => ({ order: o.orderNumber, customer: o.customerName, total: money(o.total), status: o.status, payment: o.paymentStatus || 'unpaid', created: new Date(o.createdAt).toISOString().slice(0, 10) })),
      };
    }

    case 'missed_sales_summary': {
      const r = range(input);
      const rows = await db.query(
        `SELECT * FROM missed_sales WHERE "tenantId" = $1 AND "createdAt" BETWEEN $2 AND $3 ORDER BY "createdAt" DESC LIMIT 500`, [t, r.from, r.to]);
      const grouped = new Map<string, { item: string; times_asked: number; quantity: number; reasons: Set<string> }>();
      for (const row of rows) {
        const item = String(row.productName || row.searchTerm || 'Unknown item');
        const g = grouped.get(item.toLowerCase()) || { item, times_asked: 0, quantity: 0, reasons: new Set<string>() };
        g.times_asked += Number(row.occurrenceCount || 1);
        g.quantity += Number(row.quantity || 0);
        if (row.missType || row.reason) g.reasons.add(String(row.missType || row.reason));
        grouped.set(item.toLowerCase(), g);
      }
      return {
        period: r.label,
        missed_records: rows.length,
        items: [...grouped.values()].sort((a, b) => b.times_asked - a.times_asked).slice(0, clampInt(input?.limit, 15, 50))
          .map((g) => ({ item: g.item, times_asked: g.times_asked, quantity_requested: g.quantity, reasons: [...g.reasons] })),
      };
    }

    case 'remember_business_fact':
      return memory.remember(String(input?.fact || '').trim());

    case 'forget_business_fact':
      if (!UUID.test(String(input?.id || ''))) throw new ToolInputError('id must be a fact ID from the saved list');
      return memory.forget(String(input.id));

    default:
      throw new ToolInputError(`Unknown tool ${name}`);
  }
}

export const TOOL_LABELS: Record<string, string> = {
  sales_summary: 'Sales',
  product_performance: 'Product performance',
  inventory_status: 'Stock',
  find_products: 'Products',
  customer_insights: 'Customers',
  finance_summary: 'Profit & loss',
  orders_overview: 'Orders',
  missed_sales_summary: 'Missed sales',
  remember_business_fact: 'Saved to memory',
  forget_business_fact: 'Updated memory',
};
