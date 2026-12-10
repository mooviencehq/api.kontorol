const http = require('http');
const API = 'http://localhost:4000/api/v1';
const REFRESH_TOKEN = '01142302-4786-4829-8c6e-5f6b72c7683f';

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
  // Refresh with cookie
  const refreshRes = await request('POST', '/api/v1/auth/refresh', null, {
    Cookie: 'refresh_token=' + REFRESH_TOKEN,
  });
  console.log('refresh status:', refreshRes.status);
  console.log('refresh body:', JSON.stringify(refreshRes.body).slice(0, 400));
  
  if (refreshRes.body?.status === 'success' && refreshRes.body?.data?.accessToken) {
    const token = refreshRes.body.data.accessToken;
    console.log('accessToken len:', token.length);
    // Now call catalog
    const catRes = await request('GET', '/api/v1/offline-pos/catalog?branchId=82ff650c-6cc1-4c48-af90-ef6dc62d6411', null, {
      Authorization: 'Bearer ' + token,
    });
    console.log('catalog status:', catRes.status);
    console.log('products:', (catRes.body?.data?.products || []).length);
    console.log(JSON.stringify(catRes.body.data, null, 2).slice(0, 800));
  }
  process.exit(0);
}

main().catch(e => { console.error(e); process.exit(1); });
