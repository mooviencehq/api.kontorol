const { Client } = require('pg');
const c = new Client({ host: process.env.DB_HOST || 'caboose.proxy.rlwy.net', port: parseInt(process.env.DB_PORT || '57596'), database: process.env.DB_NAME || 'railway', user: process.env.DB_USER || 'postgres', password: process.env.DB_PASSWORD || 'EJKMZaphkgugTvKIQnWmFrTrkwvDhQvW', ssl: { rejectUnauthorized: false } });
c.connect().then(() => Promise.all([
  c.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'tenants' ORDER BY ordinal_position"),
  c.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'business_profiles' ORDER BY ordinal_position"),
])).then(([t, b]) => { console.log('tenants:', JSON.stringify(t.rows.map(r => r.column_name))); console.log('business_profiles:', JSON.stringify(b.rows.map(r => r.column_name))); process.exit(0); }).catch(e => { console.error(e.message); process.exit(1); });
