const http = require('node:http');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const path = require('node:path');

const APP_DIR = process.env.APP_DIR || path.resolve(__dirname, '..');
const DEPLOY_SCRIPT = path.join(APP_DIR, 'deploy', 'deploy.sh');
const PORT = Number(process.env.WEBHOOK_PORT) || 9000;
const SECRET = process.env.WEBHOOK_SECRET || '';
const TARGET_BRANCH = process.env.BRANCH || 'main';

let deployRunning = false;
let deployQueued = false;

function verifySignature(rawBody, signatureHeader) {
  if (!SECRET) return false;
  if (!signatureHeader || !signatureHeader.startsWith('sha256=')) return false;

  const expected =
    'sha256=' +
    crypto.createHmac('sha256', SECRET).update(rawBody).digest('hex');

  const a = Buffer.from(signatureHeader);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function triggerDeploy() {
  if (deployRunning) {
    deployQueued = true;
    console.log('[Webhook] Deploy already running; queued next run.');
    return;
  }

  deployRunning = true;
  console.log(`[Webhook] Starting deploy via ${DEPLOY_SCRIPT}...`);

  const child = spawn('bash', [DEPLOY_SCRIPT], {
    cwd: APP_DIR,
    env: { ...process.env, APP_DIR, BRANCH: TARGET_BRANCH },
    stdio: 'inherit',
  });

  child.on('close', (code) => {
    deployRunning = false;
    console.log(`[Webhook] Deploy finished with exit code ${code}.`);
    if (deployQueued) {
      deployQueued = false;
      triggerDeploy();
    }
  });
}

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', deployRunning }));
    return;
  }

  if (req.method !== 'POST' || req.url !== '/webhook') {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found' }));
    return;
  }

  const chunks = [];
  let totalBytes = 0;

  req.on('data', (chunk) => {
    totalBytes += chunk.length;
    if (totalBytes > 1024 * 1024) {
      res.writeHead(413, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Payload too large' }));
      req.destroy();
      return;
    }
    chunks.push(chunk);
  });

  req.on('end', () => {
    const rawBody = Buffer.concat(chunks);
    const sig = req.headers['x-hub-signature-256'];

    if (!SECRET) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'WEBHOOK_SECRET is not configured.' }));
      return;
    }

    if (!verifySignature(rawBody, String(sig || ''))) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Invalid webhook signature.' }));
      return;
    }

    const event = req.headers['x-github-event'];
    if (event === 'ping') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, pong: true }));
      return;
    }

    if (event !== 'push') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ignored: true, event }));
      return;
    }

    let payload = {};
    try {
      payload = JSON.parse(rawBody.toString('utf8'));
    } catch {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Invalid JSON payload.' }));
      return;
    }

    if (payload.ref !== `refs/heads/${TARGET_BRANCH}`) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ignored: true, ref: payload.ref }));
      return;
    }

    triggerDeploy();
    res.writeHead(202, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ accepted: true, branch: TARGET_BRANCH }));
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`PainPoint Radar webhook listener running on http://0.0.0.0:${PORT}/webhook`);
});
