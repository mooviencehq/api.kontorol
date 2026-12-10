const http = require('http');
const API = 'http://localhost:4000/api/v1';

function request(method, path, body, headers) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, API);
    const options = {
      hostname: url.hostname, port: url.port, path: url.pathname + url.search,
      method, headers: Object.assign({ 'Content-Type': 'application/json', 'Accept': 'application/json' }, headers || {}),
    };
    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => { try { resolve({ status: res.statusCode, body: JSON.parse(data), headers: res.headers }); } catch { resolve({ status: res.statusCode, body: data, headers: res.headers }); } });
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
  
  // Find OTP
  const otpRow = await db.query(`SELECT "id", "email", "code", "expiresAt", "consumedAt" FROM "verification_codes" WHERE "email" = 'qa.1796899390817@example.com' ORDER BY "createdAt" DESC LIMIT 1`);
  const otp = otpRow.rows[0]?.code;
  const email = otpRow.rows[0]?.email;
  console.log('OTP:', otp, 'consumedAt:', otpRow.rows[0]?.consumedAt, 'expiresAt:', otpRow.rows[0]?.expiresAt);
  
  if (!otp || otpRow.rows[0]?.consumedAt) {
    // OTP consumed or none — need a new one. Register flow creates a new OTP.
    // Actually, the verify-email endpoint creates verification codes on demand? No.
    // Let me check: the auth service verifyEmail consumes a code. To get a new one,
    // we need resendVerification or registration.
    // Simplest: just login directly (account already verified from previous runs).
    console.log('OTP consumed or missing — logging in directly');
    await db.end();
    
    const loginRes = await request('POST', '/api/v1/auth/login', { email: 'qa.1796899390817@example.com', password: 'Test1234!' });
    console.log('login status:', loginRes.status);
    console.log('login body:', JSON.stringify(loginRes.body).slice(0, 300));
    
    const setCookies = loginRes.headers?.['set-cookie'] || [];
    let refreshToken = null;
    for (const c of setCookies) {
      if (c.startsWith('refresh_token=') && !c.includes('Expires=Thu, 01 Jan 1970')) {
        refreshToken = c.split(';')[0].slice('refresh_token='.length);
        break;
      }
    }
    console.log('refreshToken:', refreshToken ? refreshToken : 'MISSING');
    
    if (refreshToken) {
      // Test it immediately via refresh
      const refreshRes = await request('POST', '/api/v1/auth/refresh', null, {
        Cookie: 'refresh_token=' + refreshToken,
      });
      console.log('refresh test status:', refreshRes.status);
      console.log('refresh test body:', JSON.stringify(refreshRes.body).slice(0, 300));
      
      if (refreshRes.body?.status === 'success' && refreshRes.body?.data?.accessToken) {
        const token = refreshRes.body.data.accessToken;
        // Test catalog
        const catRes = await request('GET', '/api/v1/offline-pos/catalog?branchId=82ff650c-6cc1-4c48-af90-ef6dc62d6411', null, {
          Authorization: 'Bearer ' + token,
        });
        console.log('catalog status:', catRes.status);
        console.log('products:', (catRes.body?.data?.products || []).length);
      }
    }
    
    // Also print the access token for direct use
    const accessToken = loginRes.body?.data?.accessToken;
    if (accessToken) {
      console.log('accessToken (for direct use):', accessToken.slice(0, 50) + '...');
      const catRes = await request('GET', '/api/v1/offline-pos/catalog?branchId=82ff650c-6cc1-4c48-af90-ef6dc62d6411', null, {
        Authorization: 'Bearer ' + accessToken,
      });
      console.log('direct catalog status:', catRes.status);
      console.log('direct products:', (catRes.body?.data?.products || []).length);
    }
    
    process.exit(0);
  }
  
  // OTP available and not consumed — verify it
  console.log('Verifying OTP...');
  const verifyRes = await request('POST', '/api/v1/auth/verify-email', { otp });
  console.log('verify status:', verifyRes.status, JSON.stringify(verifyRes.body).slice(0, 200));
  
  // Login
  console.log('Logging in...');
  const loginRes = await request('POST', '/api/v1/auth/login', { email, password: 'Test1234!' });
  console.log('login status:', loginRes.status);
  
  const setCookies = loginRes.headers?.['set-cookie'] || [];
  let refreshToken = null;
  for (const c of setCookies) {
    if (c.startsWith('refresh_token=') && !c.includes('Expires=Thu, 01 Jan 1970')) {
      refreshToken = c.split(';')[0].slice('refresh_token='.length);
      break;
    }
  }
      console.log('refreshToken:', refreshToken ? refreshToken : 'MISSING');
  
  if (refreshToken) {
    const refreshRes = await request('POST', '/api/v1/auth/refresh', null, {
      Cookie: 'refresh_token=' + refreshToken,
    });
    console.log('refresh test status:', refreshRes.status);
    if (refreshRes.body?.status === 'success') {
      console.log('refresh works! accessToken len:', refreshRes.body.data.accessToken.length);
      const token = refreshRes.body.data.accessToken;
      const catRes = await request('GET', '/api/v1/offline-pos/catalog?branchId=82ff650c-6cc1-4c48-af90-ef6dc62d6411', null, {
        Authorization: 'Bearer ' + token,
      });
      console.log('catalog status:', catRes.status, 'products:', (catRes.body?.data?.products || []).length);
    }
  }
  
  await db.end();
  process.exit(0);
}

main().catch(e => { console.error(e); process.exit(1); });
