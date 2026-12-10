const { Client } = require('pg');
const c = new Client({ host: process.env.DB_HOST || 'caboose.proxy.rlwy.net', port: parseInt(process.env.DB_PORT || '57596'), database: process.env.DB_NAME || 'railway', user: process.env.DB_USER || 'postgres', password: process.env.DB_PASSWORD || 'EJKMZaphkgugTvKIQnWmFrTrkwvDhQvW', ssl: { rejectUnauthorized: false } });
c.connect().then(async () => {
  const tenantId = (await c.query(`SELECT "id" FROM "tenants" WHERE "slug" = 'qa-store-1490'`)).rows[0].id;
  const branchId = '82ff650c-6cc1-4c48-af90-ef6dc62d6411';
  const { v4: uuidv4 } = require('uuid');
  const products = [
    { id: uuidv4(), name: 'Canned Tuna (400g)', sku: 'CT-400', sellingPrice: 1200, stockQty: 45, branchId, barcode: '4891234567890' },
    { id: uuidv4(), name: 'Bottled Water (75cl)', sku: 'BW-75', sellingPrice: 200, stockQty: 120, branchId, barcode: '4891234567891' },
    { id: uuidv4(), name: 'Instant Noodles (Pack)', sku: 'IN-1', sellingPrice: 350, stockQty: 80, branchId, barcode: '4891234567892' },
    { id: uuidv4(), name: 'Palm Oil (5L)', sku: 'PO-5L', sellingPrice: 3200, stockQty: 22, branchId, barcode: '4891234567893' },
  ];
  for (const p of products) {
    await c.query(`INSERT INTO "products" ("id", "tenantId", "branchId", "name", "sku", "barcode", "sellingPrice", "stockQty", "createdAt", "updatedAt") VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now(), now()) ON CONFLICT DO NOTHING`, [p.id, tenantId, p.branchId, p.name, p.sku, p.barcode, p.sellingPrice, p.stockQty]);
  }
  console.log('seeded', products.length, 'products');
  console.log(JSON.stringify(products, null, 2));
  process.exit(0);
}).catch(e => { console.error(e.message); process.exit(1); });
