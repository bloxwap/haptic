import { createServer } from 'node:http';
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { extname, resolve } from 'node:path';

const root = realpathSync(resolve('out'));
const { basePath } = JSON.parse(readFileSync(resolve(root, '_build.json'), 'utf8'));
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};
const host = process.env.HOST ?? '127.0.0.1';
const port = process.env.PORT !== undefined && process.env.PORT !== '' ? Number(process.env.PORT) : 3905;
const server = createServer((request, response) => {
  let url;
  try { url = decodeURIComponent(new URL(request.url, 'http://localhost').pathname); } catch { response.writeHead(400).end(); return; }
  if (basePath && url !== basePath && !url.startsWith(`${basePath}/`)) { response.writeHead(404).end(); return; }
  let path = resolve(root, `.${url.slice(basePath.length) || '/'}`);
  if (path !== root && !path.startsWith(`${root}/`)) { response.writeHead(404).end(); return; }
  if (existsSync(path) && statSync(path).isDirectory()) path = resolve(path, 'index.html');
  if (!existsSync(path) || !statSync(path).isFile()) { response.writeHead(404).end('Not found'); return; }
  const real = realpathSync(path);
  if (real !== root && !real.startsWith(`${root}/`)) { response.writeHead(404).end('Not found'); return; }
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Content-Type', types[extname(real)] ?? 'application/octet-stream');
  response.end(readFileSync(real));
});
server.listen(port, host, () => {
  const address = server.address();
  const boundPort = typeof address === 'object' && address ? address.port : port;
  console.log(`Static docs: http://${host}:${boundPort}${basePath}/`);
});
