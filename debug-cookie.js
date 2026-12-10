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
  const res = await request('POST', '/api/v1/auth/login', { email: 'qa.1796899390817@example.com', password: 'Test1234!' });
  console.log('status:', res.status);
  console.log('raw set-cookie:', JSON.stringify(res.headers['set-cookie']));
  
  const cookies = res.headers['set-cookie'] || [];
  for (const c of cookies) {
    console.log('cookie:', c);
    if (c.startsWith('refresh_token=')) {
      const val = c.split(';')[0].slice('refresh_token='.length);
      console.log('EXTRACTED refresh_token:', val);
    }
  }
  process.exit(0);
}

main().catch(e => { console.error(e); process.exit(1); });
