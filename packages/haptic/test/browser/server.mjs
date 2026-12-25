import { createServer } from 'node:http';
import { build } from 'esbuild';

const result = await build({ entryPoints: ['test/browser/fixture.tsx'], bundle: true, write: false, format: 'esm', platform: 'browser', define: { 'process.env.NODE_ENV': '"development"' } });
const html = '<!doctype html><html lang="en"><head><title>Haptic interaction fixture</title><style>input[switch] { appearance: none; }</style></head><body><main id="root"></main><script type="module" src="/fixture.js"></script></body></html>';
const host = process.env.HOST ?? '127.0.0.1';
const port = process.env.PORT !== undefined && process.env.PORT !== '' ? Number(process.env.PORT) : 4176;
const server = createServer((request, response) => {
  response.setHeader('Content-Type', request.url === '/fixture.js' ? 'text/javascript' : 'text/html');
  response.end(request.url === '/fixture.js' ? result.outputFiles[0].contents : html);
});
server.listen(port, host, () => {
  const address = server.address();
  const boundPort = typeof address === 'object' && address ? address.port : port;
  console.log(`Fixture server: http://${host}:${boundPort}`);
});
