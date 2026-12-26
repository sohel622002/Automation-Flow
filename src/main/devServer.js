// Development only: lets the UI run in a normal browser (Vite dev server) while
// this Electron process stays the backend. Never started in the packaged app.
const http = require('http');
const { createHandlers } = require('./ipcHandlers');

const PORT = 3001;
const ALLOWED_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173'];
const ALLOWED_HOSTS = [`127.0.0.1:${PORT}`, `localhost:${PORT}`];

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function startDevServer() {
  const streams = new Set();
  const handlers = createHandlers((payload) => {
    // Step numbers and types only: never row values.
    if (payload.event === 'step') console.log(`[run] step ${payload.index + 1}/${payload.total} ${payload.step.type}`);
    if (['done', 'error'].includes(payload.event)) console.log(`[run] ${payload.event}`);
    for (const res of streams) res.write(`data: ${JSON.stringify(payload)}\n\n`);
  });

  // The automation window has no UI to position around, so ignore these.
  handlers['browserView:setBounds'] = () => true;
  handlers['browserView:hide'] = () => true;

  const server = http.createServer(async (req, res) => {
    // Other websites open on this machine must not be able to reach the API,
    // so require the frontend's origin (and a local Host, against DNS rebinding).
    const { origin, host } = req.headers;
    if (!ALLOWED_ORIGINS.includes(origin) || !ALLOWED_HOSTS.includes(host)) {
      res.writeHead(403).end();
      return;
    }
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
      res.writeHead(204).end();
      return;
    }

    if (req.method === 'GET' && req.url === '/api/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
      res.write(': connected\n\n');
      streams.add(res);
      req.on('close', () => streams.delete(res));
      return;
    }

    if (req.method === 'POST' && req.url === '/api/invoke') {
      try {
        const { channel, args = [] } = JSON.parse(await readBody(req));
        if (!Object.hasOwn(handlers, channel)) throw new Error(`Unknown channel: ${channel}`);
        const result = await handlers[channel](...args);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ result }));
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message || String(err) }));
      }
      return;
    }

    res.writeHead(404).end();
  });

  server.on('error', (err) => {
    console.error(`Dev API could not start: ${err.message}`);
    process.exit(1);
  });
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`Dev API ready on http://127.0.0.1:${PORT}. Now run "npm run dev:frontend".`);
  });
}

module.exports = { startDevServer };
