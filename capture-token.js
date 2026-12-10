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
  const loginRes = await request('POST', '/api/v1/auth/login', { email: 'qa.1796899390817@example.com', password: 'Test1234!' });
  console.log('login status:', loginRes.status);
  
  const setCookies = loginRes.headers?.['set-cookie'] || [];
  let refreshToken = null;
  for (const c of setCookies) {
    if (c.startsWith('refresh_token=') && !c.includes('Expires=Thu, 01 Jan 1970')) {
      refreshToken = c.split(';')[0].slice('refresh_token='.length);
      break;
    }
  }
  
  // DO NOT call refresh — just print the token for Playwright
  console.log('REFRESH_TOKEN=' + (refreshToken || 'MISSING'));
  
  // Also get access token for direct catalog verification
  const accessToken = loginRes.body?.data?.accessToken;
  console.log('ACCESS_TOKEN=' + (accessToken?.slice(0, 80) + '...' || 'MISSING'));
  
  // Verify catalog with access token (not refresh — don't rotate!)
  if (accessToken) {
    const catRes = await request('GET', '/api/v1/offline-pos/catalog?branchId=82ff650c-6cc1-4c48-af90-ef6dc62d6411', null, {
      Authorization: 'Bearer ' + accessToken,
    });
    console.log('catalog status:', catRes.status, 'products:', (catRes.body?.data?.products || []).length);
    console.log('products:', JSON.stringify(catRes.body.data?.products?.map(p => ({ name: p.name, price: p.sellingPrice, stock: p.stockQty })), null, 2));
  }
  
  process.exit(0);
}

main().catch(e => { console.error(e); process.exit(1); });
