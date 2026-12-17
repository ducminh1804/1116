const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const PORT = process.env.PORT || 3000;
const FIXED_DEVICE_ID = '1116';
const UPSTREAM_BASE = 'http://118.69.70.159:3114/api/v1/history';
const PUBLIC_DIR = __dirname;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function getLocalIPs() {
  const interfaces = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) {
        ips.push(iface.address);
      }
    }
  }
  return ips;
}

const server = http.createServer(async (req, res) => {
  const reqUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

  // API Proxy endpoint to avoid browser CORS issues
  if (reqUrl.pathname === '/api/history') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const idDevice = FIXED_DEVICE_ID;
    const dateFrom = (reqUrl.searchParams.get('dateFrom') || '').trim();
    const dateTo = (reqUrl.searchParams.get('dateTo') || '').trim();

    if (!dateFrom || !dateTo) {
      res.writeHead(400);
      res.end(JSON.stringify({
        error: 'Thiếu tham số bắt buộc: dateFrom, dateTo',
      }));
      return;
    }

    const upstreamUrl = `${UPSTREAM_BASE}?idDevice=${encodeURIComponent(idDevice)}&dateFrom=${encodeURIComponent(dateFrom)}&dateTo=${encodeURIComponent(dateTo)}`;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);

    try {
      const upstreamRes = await fetch(upstreamUrl, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      clearTimeout(timeout);

      const text = await upstreamRes.text();
      res.writeHead(upstreamRes.status, {
        'Content-Type': upstreamRes.headers.get('content-type') || 'application/json; charset=utf-8',
      });
      res.end(text);
    } catch (err) {
      clearTimeout(timeout);
      const isTimeout = err.name === 'AbortError';
      res.writeHead(isTimeout ? 504 : 502);
      res.end(JSON.stringify({
        error: isTimeout
          ? 'API nguồn phản hồi quá chậm (quá 30 giây).'
          : `Không thể kết nối tới API nguồn: ${err.message}`,
        upstreamUrl,
      }));
    }
    return;
  }

  // Static files
  let filePath = reqUrl.pathname === '/' ? '/index.html' : reqUrl.pathname;
  filePath = path.normalize(filePath).replace(/^(\.\.[/\\])+/, '');
  const fullPath = path.join(PUBLIC_DIR, filePath);

  if (!fullPath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.readFile(fullPath, (err, content) => {
    if (err) {
      res.writeHead(err.code === 'ENOENT' ? 404 : 500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(err.code === 'ENOENT' ? 'Not Found' : 'Server Error');
      return;
    }
    const ext = path.extname(fullPath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    res.end(content);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`\n========================================`);
  console.log(`  Device History Viewer đang chạy!`);
  console.log(`  Máy tính : http://localhost:${PORT}`);
  const ips = getLocalIPs();
  for (const ip of ips) {
    console.log(`  Điện thoại (cùng Wi-Fi): http://${ip}:${PORT}`);
  }
  console.log(`========================================\n`);
});
