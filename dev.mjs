// Local server: node dev.mjs, then open http://localhost:3000
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
const require = createRequire(import.meta.url), root = import.meta.dirname, port = process.env.PORT || 3000;
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png', '.csv': 'text/csv', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const api = { '/api/buses': require('./api/buses.js'), '/api/arrivals': require('./api/arrivals.js'), '/api/health': require('./api/health.js'), '/api/traffic': require('./api/traffic.js') };
const headers = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'))).headers[0].headers;
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x'); headers.forEach(h => res.setHeader(h.key, h.value));
  if (api[u.pathname] && !process.env.NO_API) {
    req.query = Object.fromEntries(u.searchParams);
    res.status = c => (res.statusCode = c, res);
    res.json = o => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(o)); };
    return api[u.pathname](req, res);
  }
  const f = path.join(root, path.normalize(u.pathname === '/' ? '/index.html' : u.pathname));
  if (!f.startsWith(root) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.statusCode = 404; return res.end('Not found'); }
  res.setHeader('Content-Type', types[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).pipe(res);
}).listen(port, () => console.log(`http://localhost:${port}`));
