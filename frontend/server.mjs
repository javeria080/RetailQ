/**
 * RETAILQ Frontend Production Server + Same-Origin API Reverse Proxy
 * Serves built Vite static assets (dist/) with SPA fallback and proxies
 * /api/* traffic to the internal backend service so auth cookies remain
 * strict first-party and no CORS mismatches occur.
 */
import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, 'dist');
const PORT = Number(process.env.PORT || 8080);

function normalizeBackendUrl(raw) {
  const trimmed = String(raw || 'http://localhost:5000').trim().replace(/\/+$/, '');
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  return new URL(withProto);
}

const BACKEND_URL = normalizeBackendUrl(process.env.BACKEND_INTERNAL_URL || process.env.BACKEND_URL);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};

function proxyToBackend(req, res) {
  const client = BACKEND_URL.protocol === 'https:' ? https : http;
  const targetPort = BACKEND_URL.port ? Number(BACKEND_URL.port) : BACKEND_URL.protocol === 'https:' ? 443 : 80;
  const headers = { ...req.headers };
  const originalHost = req.headers.host || '';
  headers.host = BACKEND_URL.host;
  headers['x-forwarded-host'] = originalHost;
  headers['x-forwarded-proto'] = req.headers['x-forwarded-proto'] || 'https';

  const proxyReq = client.request(
    {
      hostname: BACKEND_URL.hostname,
      port: targetPort,
      path: req.url,
      method: req.method,
      headers,
      timeout: 300000,
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
      proxyRes.pipe(res, { end: true });
    }
  );

  proxyReq.on('error', (err) => {
    // eslint-disable-next-line no-console
    console.error(`[frontend-proxy] Backend unreachable (${BACKEND_URL.origin}${req.url}): ${err.message}`);
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: false, statusCode: 502, message: 'Backend API unavailable' }));
    } else {
      res.end();
    }
  });

  req.pipe(proxyReq, { end: true });
}

function sendFile(res, filePath, cacheControl) {
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'Cache-Control': cacheControl,
  });
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer((req, res) => {
  const cleanPath = decodeURIComponent((req.url || '/').split('?')[0]);

  if (cleanPath === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ success: true, service: 'retailq-frontend' }));
    return;
  }

  if (cleanPath === '/api' || cleanPath.startsWith('/api/')) {
    proxyToBackend(req, res);
    return;
  }

  const relative = cleanPath.replace(/^\/+/, '');
  const candidate = path.resolve(DIST_DIR, relative || 'index.html');
  if (candidate.startsWith(DIST_DIR) && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
    const isAsset = cleanPath.startsWith('/assets/');
    sendFile(res, candidate, isAsset ? 'public, max-age=31536000, immutable' : 'no-cache');
    return;
  }

  const indexFile = path.join(DIST_DIR, 'index.html');
  if (fs.existsSync(indexFile)) {
    sendFile(res, indexFile, 'no-cache');
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('Frontend build not found');
});

server.listen(PORT, () => {
  // eslint-disable-next-line no-console
  console.log(`RETAILQ frontend server listening on port ${PORT} -> API proxy ${BACKEND_URL.origin}`);
});
