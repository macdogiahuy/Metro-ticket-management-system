// Local-only QA stack. Requires a running PostgreSQL 17+ on loopback.
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { createHmac, randomBytes } from 'node:crypto';
import { mkdirSync, createWriteStream, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const out = resolve(root, process.env.QA03_OUTPUT ?? 'output/qa03');
mkdirSync(out, { recursive: true });
const pgBin = process.env.QA03_PG_BIN;
if (!pgBin) throw new Error('Set QA03_PG_BIN to the PostgreSQL bin directory.');
const pgPort = process.env.QA03_PG_PORT ?? '55433';
const db = process.env.QA03_DATABASE ?? `metro_test_qa03_${Date.now()}`;
if (!/^metro_test_qa03_[a-z0-9_]+$/.test(db)) throw new Error('A new metro_test_qa03_* database is required.');
const pgArgs = ['-h', '127.0.0.1', '-p', pgPort, '-U', 'metro_qa'];
function pg(tool, args, name) {
  const result = spawnSync(resolve(pgBin, tool + (process.platform === 'win32' ? '.exe' : '')), [...pgArgs, ...args], { cwd: root, encoding: 'utf8' });
  writeFileSync(resolve(out, name), `${result.stdout ?? ''}${result.stderr ?? ''}`);
  if (result.status !== 0) throw new Error(`${tool} failed; see ${name}`);
}
pg('createdb', ['--encoding=UTF8', db], 'createdb.log'); // Never reuse an existing DB.
for (const [path, log] of [['infra/database/deploy.sql', 'deploy.log'], ['infra/database/scripts/09_verify.sql', 'verify.log'], ['infra/database/demo_seed.sql', 'seed.log'], ['frontend/scripts/qa03-fixture.sql', 'fixture.log']]) {
  pg('psql', ['-d', db, '-v', 'ON_ERROR_STOP=1', '-f', path], log);
}

// A controlled provider fixture, not the MoMo TEST service. The API still verifies
// its real HMAC callback and executes payment/issuance transactions in PostgreSQL.
const secret = randomBytes(32).toString('hex');
const transactions = new Map();
let nextCreate = 'success';
let callbackSequence = 0;
const json = (res, code, value) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(value)); };
const stub = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://127.0.0.1:5194');
    if (req.method === 'POST' && url.pathname === '/create') {
      let raw = ''; for await (const chunk of req) raw += chunk;
      const body = JSON.parse(raw);
      if (nextCreate === 'reject') { nextCreate = 'success'; return json(res, 200, { resultCode: 99 }); }
      transactions.set(body.orderId, body);
      return json(res, 200, { resultCode: 0, orderId: body.orderId, payUrl: `http://127.0.0.1:5194/checkout/${body.orderId}` });
    }
    if (req.method === 'POST' && url.pathname === '/control/reject-next') { nextCreate = 'reject'; return json(res, 200, { mode: 'reject-next' }); }
    if (req.method === 'POST' && url.pathname === '/control/callback') {
      let raw = ''; for await (const chunk of req) raw += chunk;
      const input = JSON.parse(raw);
      const transaction = transactions.get(input.paymentCode);
      if (!transaction) return json(res, 404, { code: 'LOCAL_TRANSACTION_NOT_FOUND' });
      const payload = JSON.stringify({ eventId: input.eventId ?? `qa03-event-${++callbackSequence}`, idempotencyKey: transaction.requestId, paymentId: input.paymentId, amount: input.amount ?? transaction.amount, currency: 'VND' });
      const response = await fetch('http://localhost:5193/api/v1/webhooks/momo', { method: 'POST', headers: { 'content-type': 'application/json', 'X-MoMo-Signature': input.invalidSignature ? 'invalid' : createHmac('sha256', secret).update(payload).digest('hex') }, body: payload });
      return json(res, 200, { status: response.status, body: await response.json() });
    }
    if (url.pathname.startsWith('/checkout/')) { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end('<h1>QA-03 — cổng thanh toán stub local</h1><p>Kết quả được điều khiển bởi bộ kiểm thử. Không phải MoMo TEST.</p>'); }
    // Minimal S3 health fixture; no production object storage is contacted.
    if (req.method === 'GET' && url.searchParams.has('list-type')) { res.writeHead(200, { 'content-type': 'application/xml' }); return res.end('<ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><Name>assets</Name><KeyCount>0</KeyCount><MaxKeys>1</MaxKeys><IsTruncated>false</IsTruncated></ListBucketResult>'); }
    json(res, 404, { code: 'LOCAL_STUB_UNSUPPORTED' });
  } catch { json(res, 500, { code: 'LOCAL_STUB_ERROR' }); }
});
await new Promise(resolveListen => stub.listen(5194, '127.0.0.1', resolveListen));

const children = [];
function start(command, args, env, log) {
  const stream = createWriteStream(resolve(out, log));
  const child = spawn(command, args, { cwd: root, env: { ...process.env, ...env }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.pipe(stream); child.stderr.pipe(stream); children.push(child);
  child.on('error', error => console.error(error.message));
  return child;
}
const apiEnv = {
  ASPNETCORE_ENVIRONMENT: 'Development', ASPNETCORE_URLS: 'http://localhost:5193',
  Logging__EventLog__LogLevel__Default: 'None',
  DATABASE_URL: `postgresql://metro_qa@127.0.0.1:${pgPort}/${db}?sslmode=disable`,
  ConnectionStrings__DefaultConnection: `Host=127.0.0.1;Port=${pgPort};Database=${db};Username=metro_qa`,
  Redis__ConnectionString: '', Frontend__AllowedOrigins: 'http://localhost:5174',
  AWS_ENDPOINT_URL_S3: 'http://127.0.0.1:5194', AWS_REGION: 'us-east-1', AWS_ACCESS_KEY_ID: 'qa-local', AWS_SECRET_ACCESS_KEY: randomBytes(24).toString('hex'),
  Payment__Endpoint: 'http://127.0.0.1:5194/create', Payment__PartnerCode: 'QA03-LOCAL', Payment__AccessKey: 'qa-local', Payment__SecretKey: secret, Payment__WebhookSecret: secret,
  Payment__RedirectUrl: 'http://localhost:5174/booking', Payment__IpnUrl: 'http://localhost:5193/api/v1/webhooks/momo',
  TicketQr__ActiveKeyId: 'qa03', TicketQr__Keys__qa03: randomBytes(32).toString('base64'), TicketQr__WorkerEnabled: 'true',
  GateEmail__WorkerEnabled: 'false', GateEmail__Host: '127.0.0.1', GateEmail__Port: '2526', GateEmail__UserName: '', GateEmail__Password: '',
  GateEmail__KeyRingPath: resolve(out, 'keyring'),
};
// Explicit overrides keep Development's .env.local loader from selecting cloud targets.
const api = start('dotnet', [resolve(root, 'backend/src/Metro.API/bin/Release/net9.0/Metro.API.dll'), '--contentRoot', resolve(root, 'backend/src/Metro.API')], apiEnv, 'api.log');
const frontend = start(process.execPath, [resolve(root, 'frontend/node_modules/vite/bin/vite.js'), resolve(root, 'frontend'), '--host', 'localhost', '--port', '5174', '--strictPort'], {
  VITE_API_BASE_URL: 'http://localhost:5193', VITE_OPERATOR_CODE: 'DEMO-METRO', VITE_PRODUCT_CODE_SINGLE: 'SINGLE_TRIP', VITE_PRODUCT_CODE_DAY: 'DAY', VITE_PRODUCT_CODE_WEEK: 'WEEK', VITE_PRODUCT_CODE_MONTHLY: 'MONTH', VITE_VIETMAP_TILEMAP_KEY: '',
}, 'vite.log');
for (const url of ['http://localhost:5193/health/live', 'http://localhost:5174']) {
  let ready = false;
  for (let attempt = 0; attempt < 100; attempt++) {
    if (api.exitCode !== null || frontend.exitCode !== null) break;
    try { if ((await fetch(url)).ok) { ready = true; break; } } catch { /* startup */ }
    await new Promise(r => setTimeout(r, 300));
  }
  if (!ready) { children.forEach(c => c.kill()); stub.close(); throw new Error(`Local service unavailable: ${url}; inspect logs.`); }
}
writeFileSync(resolve(out, 'environment.json'), JSON.stringify({ database: db, host: '127.0.0.1', postgresPort: Number(pgPort), api: 'http://localhost:5193', frontend: 'http://localhost:5174', provider: 'controlled local stub, not MoMo TEST', email: 'worker disabled; delivery not tested', storage: 'local health stub; upload not tested', startedAt: new Date().toISOString(), pids: [process.pid, ...children.map(c => c.pid)] }, null, 2));
console.log(`QA03_READY ${db}`);
function stop() { children.forEach(c => c.kill()); stub.close(() => process.exit(0)); }
process.on('SIGINT', stop); process.on('SIGTERM', stop);
