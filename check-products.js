const { Client } = require('pg');
const c = new Client({ host: process.env.DB_HOST || 'caboose.proxy.rlwy.net', port: parseInt(process.env.DB_PORT || '57596'), database: process.env.DB_NAME || 'railway', user: process.env.DB_USER || 'postgres', password: process.env.DB_PASSWORD || 'EJKMZaphkgugTvKIQnWmFrTrkwvDhQvW', ssl: { rejectUnauthorized: false } });
c.connect().then(() => Promise.all([
  c.query(`SELECT "id", "name", "sku", "sellingPrice", "stockQty", "branchId", "tenantId" FROM "products" WHERE "tenantId" = (SELECT "id" FROM "tenants" WHERE "slug" = 'qa-store-1490') LIMIT 10`),
  c.query(`SELECT "id", "name", "tenantId" FROM "branches" WHERE "tenantId" = (SELECT "id" FROM "tenants" WHERE "slug" = 'qa-store-1490')`),
])).then(([prods, branches]) => { console.log('products:', JSON.stringify(prods.rows)); console.log('branches:', JSON.stringify(branches.rows)); process.exit(0); }).catch(e => { console.error(e.message); process.exit(1); });
