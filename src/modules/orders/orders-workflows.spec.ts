import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { Order, OrderItem } from './entities';
import { OrdersService } from './orders.service';
import { Sale, SaleItem } from '../pos/entities';
import { Income } from '../finance/entities';
import { Product } from '../product/entities/product.entity';
import { StockTransaction } from '../product/entities/stock-transaction.entity';

test('manual orders always get a generated number and default to active', async () => {
  let savedOrder: Order | null = null;
  let lockQuery = '';
  const orderRepository = {
    create: (record: any) => record,
    count: async () => 2,
    findOne: async ({ where }: any) => {
      if (where.orderNumber === 'Order-3') return { orderNumber: 'Order-3' };
      return null;
    },
  };
  const manager = {
    query: async (query: string) => { lockQuery = query; },
    getRepository: () => orderRepository,
    save: async (record: Order) => {
      savedOrder = record;
      return record;
    },
  };
  const service = Object.create(OrdersService.prototype) as any;
  service.orderRepo = {
    create: (record: any) => record,
    findOne: async () => savedOrder,
  };
  service.orderItemRepo = { find: async () => [] };
  service.dataSource = {
    transaction: async (callback: (transactionManager: any) => Promise<any>) => callback(manager),
  };
  service.orderStatusEmailService = { enqueue: async () => null };

  const created = await service.create({
    orderNumber: 'MANUALLY-ENTERED',
  }, 'tenant-1');

  assert.match(created.orderNumber, /^Order-\d+$/);
  assert.equal(created.orderNumber, 'Order-4');
  assert.equal(created.status, 'active');
  assert.match(lockQuery, /pg_advisory_xact_lock/);
});

test('inactive products cannot be added to an order', async () => {
  const service = Object.create(OrdersService.prototype) as any;
  service.productRepo = {
    find: async () => [{
      id: 'product-1',
      tenantId: 'tenant-1',
      name: 'Inactive product',
      sku: 'INACTIVE-1',
      sellingPrice: 10,
      isActive: false,
    }],
  };

  await assert.rejects(
    service.buildLines([{ productId: 'product-1', quantity: 1 }], 'tenant-1'),
    (error: any) => error.getStatus() === 409 && /inactive/.test(error.message),
  );
});

test('POS order checkout requires explicit payment confirmation before opening a transaction', async () => {
  let transactionStarted = false;
  const service = Object.create(OrdersService.prototype) as any;
  service.dataSource = {
    transaction: async () => { transactionStarted = true; },
  };

  await assert.rejects(
    service.checkoutPosOrder('order-1', {
      paymentMethod: 'cash',
      confirmedPayment: false,
    }, 'tenant-1', 'branch-1'),
    (error: any) => error.getStatus() === 400,
  );
  assert.equal(transactionStarted, false);
});

test('POS checkout atomically records the sale and income while deducting stock once', async () => {
  const order = {
    id: 'order-1',
    tenantId: 'tenant-1',
    branchId: 'branch-1',
    orderNumber: 'ORD-1',
    customerName: 'Test customer',
    subtotal: 10,
    tax: 0,
    discount: 0,
    total: 10,
    status: 'new',
    paymentStatus: 'unpaid',
  } as Order;
  const orderItem = {
    id: 'item-1',
    tenantId: 'tenant-1',
    branchId: 'branch-1',
    orderId: 'order-1',
    productId: 'product-1',
    productName: 'Test product',
    sku: 'TEST-1',
    quantity: 2,
    unitPrice: 5,
    discount: 0,
    total: 10,
    status: 'active',
  } as OrderItem;
  const product = {
    id: 'product-1',
    tenantId: 'tenant-1',
    branchId: 'branch-1',
    name: 'Test product',
    stockQty: 8,
  } as Product;
  const recordedSaleItems: any[] = [];
  const recordedIncome: any[] = [];
  const stockTransactions: any[] = [];
  const saleRecord: any = { id: 'sale-1' };

  const orderRepo = {
    findOne: async () => order,
    save: async (record: Order) => record,
  };
  const itemRepo = {
    find: async () => [orderItem],
    createQueryBuilder: () => ({
      where: () => ({
        setLock: () => ({
          getMany: async () => [orderItem],
        }),
      }),
    }),
  };
  const saleRepo = {
    findOne: async () => null,
    create: (record: any) => record,
    save: async (record: any) => Object.assign(saleRecord, record, { id: 'sale-1' }),
  };
  const saleItemRepo = {
    create: (record: any) => record,
    save: async (records: any[]) => {
      recordedSaleItems.push(...records);
      return records;
    },
    find: async () => recordedSaleItems,
  };
  const incomeRepo = {
    create: (record: any) => record,
    save: async (record: any) => {
      recordedIncome.push(record);
      return record;
    },
  };
  const repositories = new Map<any, any>([
    [Order, orderRepo],
    [OrderItem, itemRepo],
    [Sale, saleRepo],
    [SaleItem, saleItemRepo],
    [Income, incomeRepo],
  ]);
  const manager = {
    getRepository: (entity: any) => repositories.get(entity),
    findOne: async (entity: any) => entity === Product ? product : null,
    create: (_entity: any, record: any) => record,
    save: async (record: any) => {
      if (Array.isArray(record)) return record;
      if (record === product) return product;
      if (record?.type === 'stock_out') stockTransactions.push(record);
      return record;
    },
  };
  const service = Object.create(OrdersService.prototype) as any;
  service.orderRepo = orderRepo;
  service.orderItemRepo = itemRepo;
  service.dataSource = {
    transaction: async (callback: (manager: any) => Promise<any>) => callback(manager),
    getRepository: (entity: any) => repositories.get(entity),
  };
  service.orderStatusEmailService = { enqueue: async () => null };

  const result = await service.checkoutPosOrder('order-1', {
    paymentMethod: 'cash',
    confirmedPayment: true,
  }, 'tenant-1', 'branch-1', 'cashier-1');

  assert.equal(order.paymentStatus, 'paid');
  assert.equal(order.status, 'fulfilled');
  assert.equal(product.stockQty, 6);
  assert.equal(result.sale.orderId, 'order-1');
  assert.equal(result.sale.paymentMethod, 'cash');
  assert.equal(recordedSaleItems.length, 1);
  assert.equal(recordedIncome.length, 1);
  assert.equal(recordedIncome[0].source, 'pos_sale');
  assert.equal(recordedIncome[0].amount, 10);
  assert.equal(stockTransactions.length, 1);
});
