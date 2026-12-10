const http = require('http');
const API = process.env.API_URL || 'http://localhost:4000/api/v1';

function request(method, path, body, headers) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, API);
    const options = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method,
      headers: Object.assign({
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      }, headers || {}),
    };
    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => {
        try { resolve({ status: res.statusCode, headers: res.headers, body: JSON.parse(data) }); }
        catch { resolve({ status: res.statusCode, headers: res.headers, body: data }); }
      });
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

async function main() {
  const { Client } = require('pg');
  const db = new Client({ host: process.env.DB_HOST || 'caboose.proxy.rlwy.net', port: parseInt(process.env.DB_PORT || '57596'), database: process.env.DB_NAME || 'railway', user: process.env.DB_USER || 'postgres', password: process.env.DB_PASSWORD || 'EJKMZaphkgugTvKIQnWmFrTrkwvDhQvW', ssl: { rejectUnauthorized: false } });
  await db.connect();

  // 1. Find a fresh OTP
  console.log('=== Looking up OTP ===');
  const otpRow = await db.query(`SELECT "id", "email", "code", "expiresAt", "consumedAt", "createdAt" FROM "verification_codes" WHERE "email" = 'qa.1796899390817@example.com' ORDER BY "createdAt" DESC LIMIT 1`);
  console.log('OTP row:', JSON.stringify(otpRow.rows[0]));
  const otp = otpRow.rows[0]?.code;
  const email = otpRow.rows[0]?.email;
  console.log('OTP expiresAt:', otpRow.rows[0]?.expiresAt, 'consumedAt:', otpRow.rows[0]?.consumedAt);
  if (!otp || !email) { console.error('No OTP/email found'); process.exit(1); }

  // 2. Verify email
  console.log('=== Verifying email ===');
  const verifyRes = await request('POST', '/api/v1/auth/verify-email', { otp });
  console.log('verify:', verifyRes.status, JSON.stringify(verifyRes.body).slice(0, 200));

  // 3. Login
  console.log('=== Logging in ===');
  const loginRes = await request('POST', '/api/v1/auth/login', { email, password: 'Test1234!' });
  console.log('login status:', loginRes.status);
  console.log('login body:', JSON.stringify(loginRes.body).slice(0, 400));
  const accessToken = loginRes.body?.data?.accessToken;
  const setCookies = loginRes.headers?.['set-cookie'] || [];
  console.log('set-cookie:', JSON.stringify(setCookies));
  let refreshToken = null;
  for (const c of setCookies) {
    if (c.startsWith('refresh_token=')) { refreshToken = c.split(';')[0].slice('refresh_token='.length); break; }
  }
  console.log('refreshToken:', refreshToken ? 'present (len ' + refreshToken.length + ')' : 'MISSING');

  // 4. Onboarding
  const tenantRow = await db.query(`SELECT "onboardingCompleted", "phone" FROM "tenants" WHERE "slug" = 'qa-store-1490'`);
  console.log('tenant:', JSON.stringify(tenantRow.rows[0]));
  if (!tenantRow.rows[0]?.onboardingCompleted) {
    console.log('=== Completing onboarding ===');
    await db.query(`UPDATE "tenants" SET "onboardingCompleted" = true, "phone" = '+2348001234567' WHERE "slug" = 'qa-store-1490'`);
    await db.query(`UPDATE "business_profiles" SET "address" = '123 Market Street, Lagos, Nigeria' WHERE "tenantId" = (SELECT "id" FROM "tenants" WHERE "slug" = 'qa-store-1490')`);
    console.log('onboarding completed');
  }

  // 5. Catalog
  if (accessToken) {
    console.log('=== Calling catalog with access token ===');
    const catRes = await request('GET', '/api/v1/offline-pos/catalog?branchId=82ff650c-6cc1-4c48-af90-ef6dc62d6411', null, { Authorization: 'Bearer ' + accessToken });
    console.log('catalog status:', catRes.status);
    console.log('catalog body:', JSON.stringify(catRes.body).slice(0, 2000));
  } else {
    console.log('No access token; trying refresh via cookie...');
    const refreshRes = await request('POST', '/api/v1/auth/refresh', null, {});
    console.log('refresh:', refreshRes.status, JSON.stringify(refreshRes.body).slice(0, 200));
    const newToken = refreshRes.body?.data?.accessToken;
    if (newToken) {
      console.log('=== Calling catalog with refreshed token ===');
      const catRes = await request('GET', '/offline-pos/catalog?branchId=82ff650c-6cc1-4c48-af90-ef6dc62d6411', null, { Authorization: 'Bearer ' + newToken });
      console.log('catalog status:', catRes.status);
      console.log('catalog body:', JSON.stringify(catRes.body).slice(0, 2000));
    }
  }

  await db.end();
  process.exit(0);
}

main().catch(e => { console.error(e); process.exit(1); });
