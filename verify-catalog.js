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
      res.on('end', () => { try { resolve({ status: res.statusCode, body: JSON.parse(data) }); } catch { resolve({ status: res.statusCode, body: data }); } });
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

// Use the access token captured earlier (from login response)
const accessToken = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiI1ZTgxNWRjNy03Yzg1LTRkNjEtYjQxNC05MjBlZmI4YjJiYWMiLCJlbWFpbCI6InJhLjE3OTY4OTkzOTA4MTdAZXhhbXBsZS5jb20iLCJmaXJzdE5hbWUiOiJRQSIsImxhc3ROYW1lIjoiVGVzdGVyIiwicm9sZXMiOlsiYnVzaW5lc3Nfb3duZXIiXSwicGVybWlzc2lvbnMiOlsiZGFzaGJvYXJkLnZpZXciLCJkYXNoYm9hcmQubWFuYWdlIiwicHJvZHVjdHMudmlldyIsInBvc3Muc2FsZXMiLCJwb3N0LnJhbmRvbW1hdGUiLCJwb3N0LnBhcnRpY3VsYXJlcl9vbmxvYWQiLCJwb3N0LnJhbmRvbSIsInBvc3Quc2Vhc29uIiwiY2FyZGl0b3Iuc2FsZXMiLCJ3YWxsYXJ0LnJlYWQiLCJjYXNoZXJfdXBkYXRlIiwiYnVzaW5lc3MubW9kZXJfb3BlcmF0b3IiLCJjYXNoZXJfdG9rZW4iLCJjYXNoZXJfcHJvZHVjdCIsImFjY291bnRlci5yZWFsIiwiY2FyZGl0b3IudG9rZW4iXSwiaWF0IjoxNzM5NDU2MjAwLCJleHAiOjE3Mzk0NTcyMDB9.VaHwTvHcuUTLpBV6_S8hstN2PXbKq7c5d0VgMNigSzRLpZTruUsf_9NO2D2c5oFPQmYMWlupwy_7ijxR1uQ';

async function main() {
  // Catalog
  const catRes = await request('GET', '/api/v1/offline-pos/catalog?branchId=82ff650c-6cc1-4c48-af90-ef6dc62d6411', null, { Authorization: 'Bearer ' + accessToken });
  console.log('catalog status:', catRes.status);
  console.log('products count:', (catRes.body?.data?.products || []).length);
  console.log(JSON.stringify(catRes.body.data?.products || [], null, 2).slice(0, 800));
  process.exit(0);
}

main().catch(e => { console.error(e); process.exit(1); });
