import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const out = resolve(root, process.env.QA03_EVIDENCE ?? 'docs/qa/evidence/qa03-2026-12-09');
mkdirSync(resolve(out, 'screenshots'), { recursive: true });
const env = JSON.parse(readFileSync(resolve(root, 'output/qa03/environment.json'), 'utf8'));
assert.equal(env.host, '127.0.0.1');
assert.match(env.database, /^metro_test_qa03_/);
const base = 'http://localhost:5174';
const api = 'http://localhost:5193';
const require = createRequire(import.meta.url);
const axe = require.resolve('axe-core/axe.min.js');
const results = [], http = [], errors = [], external = [];
const accounts = { passenger: 'passenger@example.invalid', staff: 'station-staff@example.invalid', admin: 'admin@example.invalid' };
const password = 'MetroDemo2026!'; // Public synthetic seed credential, never a production account.
const browser = await chromium.launch({ executablePath: process.env.QA03_CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
const startedAt = new Date().toISOString();
let currentId = '';
let phase = '';
let issued;
async function context() {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, timezoneId: 'Asia/Bangkok', locale: 'vi-VN' });
  // Enforce local-only browser traffic, including third-party fonts/map/analytics.
  await ctx.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || ['data:', 'blob:'].includes(url.protocol)) return route.continue();
    external.push({ case: currentId, origin: url.origin });
    return route.abort('blockedbyclient');
  });
  ctx.on('page', page => {
    page.setDefaultTimeout(10000);
    page.on('pageerror', error => errors.push({ case: currentId, message: error.message.slice(0, 300) }));
    page.on('response', response => {
      const url = new URL(response.url());
      if (url.pathname.startsWith('/api/')) http.push({ case: currentId, method: response.request().method(), path: url.pathname, status: response.status() });
    });
  });
  return ctx;
}
async function shot(page, name) {
  await page.screenshot({ path: resolve(out, 'screenshots', `${name}.png`), fullPage: true,
    mask: [page.locator('input[type="password"], input[inputmode="numeric"], .fe05-ticket-qr img, img[alt*="QR"], input[placeholder*="QR"]')],
  });
  return `screenshots/${name}.png`;
}
async function run(id, cases, expected, action) {
  if (process.env.QA03_FILTER && !id.match(new RegExp(process.env.QA03_FILTER))) return;
  currentId = id;
  phase = 'start';
  const ctx = await context();
  const page = await ctx.newPage();
  const start = Date.now();
  let entry;
  try {
    const actual = await action(page, ctx);
    entry = { id, cases, status: 'Pass', expected, actual, durationMs: Date.now() - start };
  } catch (error) {
    console.log(String(error.message).replaceAll(password, '[redacted]').slice(0, 2500));
    // Do not serialize Playwright call logs, form values, tokens, or QR data.
    entry = { id, cases, status: 'Fail', expected, phase, actual: String(error.message).split('Call log:')[0].slice(0, 500), durationMs: Date.now() - start };
  }
  try { entry.screenshot = await shot(page, id); } catch { /* closed popup etc. */ }
  results.push(entry);
  console.log(`${entry.status} ${id}`);
  await ctx.close();
}
async function login(page, role = 'passenger', target = '/app/tickets', email = accounts[role]) {
  await page.goto(`${base}${target}`, { waitUntil: 'domcontentloaded' });
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
  const response = page.waitForResponse(r => new URL(r.url()).pathname === '/api/v1/auth/login' && r.request().method() === 'POST');
  await page.locator('form.auth-form button[type="submit"]').click();
  const auth = await response;
  assert.equal(auth.status(), 200, 'Real login must return HTTP 200');
  const tokens = await auth.json();
  await page.waitForURL(url => !url.pathname.startsWith('/login'));
  return tokens;
}
async function request(ctx, method, path, token, data, headers = {}) {
  const response = await ctx.request.fetch(`${api}${path}`, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers }, ...(data === undefined ? {} : { data }) });
  let body; try { body = await response.json(); } catch { body = null; }
  http.push({ case: currentId, method, path: path.split('?')[0], status: response.status() });
  return { status: response.status(), body };
}
async function antSelect(page, field, text) {
  phase = `choose option ${text}`;
  const index = text.endsWith('(DEMO-L1-S01)') ? 0 : 1;
  await field.focus();
  await field.press('ArrowDown');
  await page.waitForTimeout(200);
  for (let step = 0; step < index; step++) await field.press('ArrowDown');
  await field.press('Enter');
}

function sql(query) {
  assert.ok(process.env.QA03_PG_BIN, 'QA03_PG_BIN is required for persisted-state evidence');
  return execFileSync(resolve(process.env.QA03_PG_BIN, process.platform === 'win32' ? 'psql.exe' : 'psql'), ['-h', '127.0.0.1', '-p', String(env.postgresPort), '-U', 'metro_qa', '-d', env.database, '-At', '-v', 'ON_ERROR_STOP=1', '-c', query], { encoding: 'utf8' }).trim();
}

try {
  for (const route of ['/', '/network', '/routes', '/journeys', '/fare', '/stations', '/service-status', '/guide', '/support', '/login', '/booking']) {
    await run(`PUBLIC-${route === '/' ? 'home' : route.slice(1)}`, ['S02 (smoke subset)', 'TC-NFR-04/05 (responsive/accessibility subset)'], 'Trang công khai tải được; không overflow ở 375/768/1440; không serious/critical axe', async page => {
      await page.goto(base + route, { waitUntil: 'networkidle' });
      await page.locator(route === '/booking' ? '.ant-steps' : 'main h1').first().waitFor({ state: 'visible' });
      const widths = [];
      for (const width of [375, 768, 1440]) {
        await page.setViewportSize({ width, height: 1000 });
        await page.waitForTimeout(100);
        const actual = await page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth));
        widths.push({ viewport: width, content: actual });
      }
      await page.addScriptTag({ path: axe });
      const violations = await page.evaluate(async () => (await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } })).violations.filter(v => ['serious', 'critical'].includes(v.impact)).map(v => ({ id: v.id, impact: v.impact, count: v.nodes.length, nodes: v.nodes.map(n => ({ target: n.target, summary: n.failureSummary })) })));
      const detail = { widths, violations };
      writeFileSync(resolve(out, `${currentId}-audit.json`), JSON.stringify(detail, null, 2));
      assert.ok(widths.every(v => v.content <= v.viewport) && !violations.length, JSON.stringify(detail));
      return detail;
    });
  }
  await run('CATALOG-journey-quote', ['S02 (demo OD subset)'], 'Tra hành trình/giá qua UI trả 15.000 VND theo fixture OD; không tạo đơn khi tra cứu', async page => {
    const before = Number(sql('select count(*) from metro.orders'));
    await page.goto(base + '/journeys');
    const form = page.locator('form').first();
    await form.locator('select').nth(0).selectOption('30000000-0000-0000-0000-000000000018');
    await form.locator('select').nth(1).selectOption('30000000-0000-0000-0000-000000000019');
    const quoteResponse = page.waitForResponse(r => new URL(r.url()).pathname === '/api/v1/fares/quote');
    await form.getByRole('button', { name: /Tìm/ }).click();
    const quote = await quoteResponse;
    assert.equal(quote.status(), 200);
    assert.equal((await quote.json()).totalAmountMinor, 15000);
    await page.locator('.journey-results').waitFor();
    assert.equal(Number(sql('select count(*) from metro.orders')), before);
    return { fare: 15000, ordersBefore: before, ordersAfter: before, fixture: 'DEMO-L1-S01 → S02 (không phải NET/F1 của QA-01)' };
  });
  await run('AUTH-validation', ['TC-UC01-02 (UI subset)'], 'Form rỗng/mật khẩu yếu bị chặn trước khi gửi API', async page => {
    await page.goto(base + '/login');
    await page.getByRole('tab', { name: 'Đăng ký', exact: true }).click();
    await page.getByRole('button', { name: 'Tạo tài khoản' }).click();
    assert.ok(await page.getByText('Vui lòng nhập', { exact: false }).count() > 0);
    assert.equal(http.filter(r => r.case === currentId && r.path === '/api/v1/auth/register').length, 0);
    return { registerRequests: 0, validationVisible: true };
  });
  await run('AUTH-password-policy', ['TC-UC01-02 (14/15/64/65 boundary subset)'], 'Theo TEST-CASES: 14/65 ký tự bị từ chối; 15/64 ký tự không bắt buộc nhóm ký tự được chấp nhận', async (page, ctx) => {
    await page.goto(base + '/login');
    const outcomes = [];
    for (const [length, kind, expected] of [[14, 'single-group', 400], [15, 'single-group', 201], [64, 'single-group', 201], [65, 'single-group', 400], [14, 'mixed', 400], [65, 'mixed', 400]]) {
      const response = await request(ctx, 'POST', '/api/v1/auth/register', undefined, { email: `qa03-boundary-${length}-${Date.now()}@example.invalid`, password: kind === 'mixed' ? 'A1!' + 'a'.repeat(length - 3) : 'a'.repeat(length), fullName: 'QA Boundary', birthDate: '1990-01-01' });
      outcomes.push({ length, kind, expected, actual: response.status });
    }
    writeFileSync(resolve(out, 'password-boundaries.json'), JSON.stringify(outcomes, null, 2));
    assert.ok(outcomes.every(r => r.actual === r.expected), JSON.stringify(outcomes));
    return outcomes;
  });
  await run('AUTH-recovery', ['TC-UC04-01 (request reset UI)'], 'Người dùng bắt đầu được luồng yêu cầu OTP đặt lại mật khẩu', async page => {
    await page.goto(base + '/login');
    await page.getByRole('button', { name: 'Quên mật khẩu?', exact: true }).click();
    const actual = await page.getByText('Chức năng tự khôi phục mật khẩu', { exact: false }).innerText();
    writeFileSync(resolve(out, 'recovery.json'), JSON.stringify({ expected: 'Yêu cầu OTP khôi phục mật khẩu', actual, resetRequests: http.filter(r => r.case === currentId && /reset|recover|forgot/.test(r.path)).length }, null, 2));
    assert.fail(actual);
  });
  await run('AUTH-register-profile-logout', ['S01 (register/verify/profile/logout subset)'], 'Đăng ký → xác minh dev → login thật → lưu hồ sơ → logout thu hồi access token', async (page, ctx) => {
    const email = `qa03-${Date.now()}@example.invalid`;
    await page.goto(base + '/login');
    await page.getByRole('tab', { name: 'Đăng ký', exact: true }).click();
    await page.getByLabel('Họ và tên', { exact: false }).fill('QA Local Passenger');
    await page.getByLabel('Ngày sinh', { exact: true }).fill('1990-01-01');
    await page.getByLabel('Email', { exact: true }).fill(email);
    await page.getByLabel('Mật khẩu', { exact: false }).fill(password);
    const registration = page.waitForResponse(r => new URL(r.url()).pathname === '/api/v1/auth/register');
    await page.getByRole('button', { name: 'Tạo tài khoản' }).click();
    const response = await registration;
    phase = 'verify registration';
    assert.equal(response.status(), 201);
    const registered = await response.json();
    await page.getByLabel('Mã xác minh 6 chữ số').fill(registered.devVerificationCode);
    await page.locator('form button[type="submit"]').click();
    await page.getByRole('heading', { name: 'Đăng nhập', exact: true }).waitFor();
    phase = 'login new account';
    await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
    const authResponse = page.waitForResponse(r => new URL(r.url()).pathname === '/api/v1/auth/login');
    await page.locator('form button[type="submit"]').click();
    const tokens = await (await authResponse).json();
    await page.waitForURL(url => url.pathname.startsWith('/app'));
    phase = 'open profile';
    await page.locator('a[href="/app/profile"]').first().click();
    await page.getByLabel('Họ và tên', { exact: false }).fill('QA Local Updated');
    const saved = page.waitForResponse(r => r.request().method() === 'PUT' && new URL(r.url()).pathname === '/api/v1/me');
    await page.getByRole('button', { name: 'Lưu', exact: false }).first().click();
    assert.equal((await saved).status(), 200);
    phase = 'read persisted profile';
    const profile = await request(ctx, 'GET', '/api/v1/me', tokens.accessToken);
    assert.equal(profile.body.fullName, 'QA Local Updated');
    phase = 'logout';
    await page.locator('.workspace-topbar').getByRole('button', { name: /Đăng xuất/ }).click();
    await page.waitForURL('**/login');
    const revoked = await request(ctx, 'GET', '/api/v1/auth/me', tokens.accessToken);
    assert.equal(revoked.status, 401);
    return { registration: 201, profilePersisted: true, revokedAccess: 401 };
  });
  for (const [role, routes] of Object.entries({ passenger: ['/app/tickets', '/app/bookings', '/app/orders', '/app/payments', '/app/profile', '/app/eligibility'], staff: ['/staff/gate', '/staff/lookup', '/staff/gate/qr-support'], admin: ['/admin/accounts', '/admin/passengers', '/admin/eligibility-reviews', '/admin/products', '/admin/fares', '/admin/eligibility', '/admin/network', '/admin/schedules', '/admin/operations', '/admin/notices', '/admin/gate-escalations', '/admin/reports'] })) {
    for (const route of routes) await run(`ROLE-${role}-${route.split('/').slice(2).join('-')}`, ['S01/S05/S06 (workspace smoke subset)'], 'Login qua form, workspace đúng role, API đọc không 4xx/5xx, không overflow mobile', async page => {
      await login(page, role, route);
      assert.equal(new URL(page.url()).pathname, route);
      await page.locator('main h1').first().waitFor();
      await page.waitForTimeout(800);
      const failures = http.filter(r => r.case === currentId && r.status >= 400);
      await page.setViewportSize({ width: 375, height: 1000 });
      await page.waitForTimeout(150);
      const width = await page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth));
      assert.equal(failures.length, 0, JSON.stringify(failures));
      assert.ok(width <= 375, `mobile content width ${width}`);
      return { role, route, failedRequests: failures, mobileContentWidth: width };
    });
  }
  await run('SECURITY-anonymous-guard', ['TC-UC02-04 (guard subset)'], 'Guest bị đưa về login khi mở workspace', async page => {
    for (const path of ['/app/tickets', '/staff/gate', '/admin/accounts']) { await page.goto(base + path); await page.waitForURL('**/login'); }
    return { protectedRoutesRedirected: 3 };
  });
  await run('SECURITY-admin-route-matrix', ['S06 (API role subset)'], 'Mỗi route admin từ Swagger từ chối guest 401, passenger/staff 403', async (page, ctx) => {
    const passenger = await login(page);
    const staffResponse = await request(ctx, 'POST', '/api/v1/auth/login', undefined, { email: accounts.staff, password });
    assert.equal(staffResponse.status, 200);
    const swagger = await (await ctx.request.get(api + '/swagger/v1/swagger.json')).json();
    const matrix = [];
    for (const [path, methods] of Object.entries(swagger.paths)) {
      if (!path.startsWith('/api/v1/admin/')) continue;
      for (const method of Object.keys(methods).filter(m => ['get', 'post', 'put', 'delete', 'patch'].includes(m))) {
        const target = path.replace(/\{[^}]+\}/g, '00000000-0000-0000-0000-000000000001');
        const row = { method, path };
        for (const [actor, token, expected] of [['guest', undefined, 401], ['passenger', passenger.accessToken, 403], ['staff', staffResponse.body.accessToken, 403]]) {
          const response = await request(ctx, method.toUpperCase(), target, token, ['post', 'put', 'patch'].includes(method) ? {} : undefined);
          row[actor] = response.status;
          row[`${actor}Expected`] = expected;
        }
        matrix.push(row);
      }
    }
    writeFileSync(resolve(out, 'authorization-matrix.json'), JSON.stringify(matrix, null, 2));
    assert.ok(matrix.length > 0);
    const failures = matrix.filter(r => r.guest !== 401 || r.passenger !== 403 || r.staff !== 403);
    assert.equal(failures.length, 0, JSON.stringify(failures.slice(0, 4)));
    return { endpoints: matrix.length, assertions: matrix.length * 3, evidence: 'authorization-matrix.json' };
  });
  await run('BOOKING-payment-issuance-replay', ['S03 (local provider subset)', 'TC-UC11-01 (fixture OD)', 'TC-UC12-02 (callback subset)'], 'Checkout UI → payment local → chữ ký/số tiền sai bị chặn → callback race chỉ một vé → QR có thể tải', async (page, ctx) => {
    // Each execution owns a new beneficiary, avoiding legitimate overlapping-ticket guards.
    const email = `qa03-buyer-${Date.now()}@example.invalid`;
    const registered = await request(ctx, 'POST', '/api/v1/auth/register', undefined, { email, password, fullName: 'QA Buyer', birthDate: '1990-01-01' });
    assert.equal(registered.status, 201);
    assert.equal((await request(ctx, 'POST', '/api/v1/auth/verify-email', undefined, { email, code: registered.body.devVerificationCode })).status, 204);
    const tokens = await login(page, 'passenger', '/app/bookings', email);
    await page.getByPlaceholder('UUID sản phẩm vé lượt / ngày / tuần / tháng').fill('70000000-0000-0000-0000-000000000018');
    await antSelect(page, page.getByRole('combobox').nth(0), 'Cát Linh (DEMO-L1-S01)');
    await antSelect(page, page.getByRole('combobox').nth(1), 'La Thanh (DEMO-L1-S02)');
    const orderResponse = page.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/v1/orders');
    phase = 'create order';
    await page.getByRole('button', { name: 'Tạo đơn nháp' }).click();
    const created = await orderResponse; assert.equal(created.status(), 201);
    const order = await created.json();
    assert.equal(order.totalMinor, 15000);
    const confirmResponse = page.waitForResponse(r => new URL(r.url()).pathname.endsWith('/confirm'));
    await page.getByRole('button', { name: 'Xác nhận giá', exact: true }).click();
    assert.equal((await confirmResponse).status(), 200);
    phase = 'confirm order';
    await page.getByText('PENDING_PAYMENT', { exact: true }).waitFor();
    const paymentResponse = page.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/v1/payments');
    await page.getByRole('button', { name: 'Thanh toán MoMo', exact: true }).click();
    phase = 'create payment';
    const payment = await (await paymentResponse).json();
    assert.ok(payment.id && payment.paymentCode);
    const callback = async extra => (await ctx.request.post('http://127.0.0.1:5194/control/callback', { data: { paymentId: payment.id, paymentCode: payment.paymentCode, ...extra } })).json();
    assert.equal((await callback({ invalidSignature: true })).status, 401);
    const mismatch = await callback({ amount: 1 });
    assert.ok(mismatch.status >= 400, `amount mismatch returned ${mismatch.status}`);
    const eventId = `qa03-browser-${payment.id}`;
    const concurrent = await Promise.all([callback({ eventId }), callback({ eventId })]);
    assert.ok(concurrent.every(r => r.status === 200), JSON.stringify(concurrent));
    phase = 'wait for durable issuance worker (15-second polling interval)';
    const issuanceStarted = Date.now();
    for (let attempt = 0; attempt < 100; attempt++) {
      if (Number(sql(`select count(*) from metro.ticket_credentials c join metro.tickets t on t.id=c.ticket_id where t.order_id='${order.id}' and c.status='ACTIVE' and c.key_id is not null and t.status='ACTIVE'`)) === 1) break;
      await page.waitForTimeout(300);
    }
    const counts = JSON.parse(sql(`select json_build_object('tickets', (select count(*) from metro.tickets where order_id='${order.id}'), 'payments', (select count(*) from metro.payments where order_id='${order.id}'), 'status', (select status from metro.orders where id='${order.id}'), 'paidAtPresent', (select paid_at is not null from metro.orders where id='${order.id}'))`));
    assert.equal(counts.tickets, 1); assert.ok(['PAID', 'ISSUED'].includes(counts.status)); assert.equal(counts.paidAtPresent, true);
    const ticketId = sql(`select id from metro.tickets where order_id='${order.id}'`);
    const qr = await ctx.request.get(`${api}/api/v1/tickets/${ticketId}/qr?operatorCode=DEMO-METRO`, { headers: { Authorization: `Bearer ${tokens.accessToken}` } });
    assert.equal(qr.status(), 200); assert.match(qr.headers()['content-type'], /image\/png/);
    issued = { ticketId, orderId: order.id, paymentId: payment.id, png: (await qr.body()).toString('base64') };
    // QR bytes and tokens deliberately stay out of the evidence package.
    await page.locator('a[href="/app/tickets"]').first().click();
    await page.getByRole('button', { name: /^Xem QR vé/ }).first().waitFor();
    return { orderId: order.id, ticketId, amountMinor: 15000, invalidSignature: 401, amountMismatch: mismatch.status, callbackStatuses: concurrent.map(r => r.status), persisted: counts, qrStatus: 200, issuanceWaitMs: Date.now() - issuanceStarted };
  });
  await run('SECURITY-ownership', ['TC-NFR-03 (order/payment/ticket/QR ownership subset)'], 'Passenger khác không đọc được đơn/payment/vé/QR của người mua', async (page, ctx) => {
    assert.ok(issued, 'Requires the booking/issuance scenario');
    await page.goto(base + '/login');
    const email = `qa03-other-${Date.now()}@example.invalid`;
    const registration = await request(ctx, 'POST', '/api/v1/auth/register', undefined, { email, password, fullName: 'QA Other Passenger', birthDate: '1990-01-01' });
    assert.equal(registration.status, 201);
    assert.equal((await request(ctx, 'POST', '/api/v1/auth/verify-email', undefined, { email, code: registration.body.devVerificationCode })).status, 204);
    const auth = await request(ctx, 'POST', '/api/v1/auth/login', undefined, { email, password });
    assert.equal(auth.status, 200);
    const outcomes = [];
    for (const path of [`/api/v1/orders/${issued.orderId}`, `/api/v1/payments/${issued.paymentId}`, `/api/v1/tickets/${issued.ticketId}?operatorCode=DEMO-METRO`, `/api/v1/tickets/${issued.ticketId}/qr?operatorCode=DEMO-METRO`]) {
      const result = await request(ctx, 'GET', path, auth.body.accessToken);
      outcomes.push({ path, status: result.status });
      assert.ok([403, 404].includes(result.status), JSON.stringify(outcomes));
    }
    return outcomes;
  });
  await run('GATE-entry-replay-exit', ['S04 (nhập mã QR thủ công; không camera)'], 'QR phát hành thật → ENTRY Allow không USED → entry mới Deny → EXIT Allow chuyển USED; một Journey', async page => {
    assert.ok(issued, 'Requires the booking/issuance scenario');
    await login(page, 'staff', '/staff/gate');
    const qrToken = await page.evaluate(async png => {
      const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import('/node_modules/.vite/deps/html5-qrcode.js');
      const element = document.createElement('div'); element.id = 'qa03-decoder'; element.style.width = '100px'; element.style.height = '100px'; document.body.append(element);
      try {
        const reader = new Html5Qrcode(element.id, { formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE], useBarCodeDetectorIfSupported: false, verbose: false });
        return await reader.scanFile(new File([Uint8Array.from(atob(png), c => c.charCodeAt(0))], 'qa-local.png', { type: 'image/png' }), false);
      } finally { element.remove(); }
    }, issued.png);
    await antSelect(page, page.getByLabel('Nhà ga', { exact: true }), 'Cát Linh (DEMO-L1-S01)');
    await page.getByLabel('Mã chuyến dự kiến cho cổng vào', { exact: true }).fill('a2000000-0000-0000-0000-000000000003');
    async function scan(expected) {
      await page.getByLabel('Mã QR vé chính', { exact: true }).fill(qrToken);
      const response = page.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/v1/gate/scans');
      await page.getByRole('button', { name: /Quét.*Xác thực/ }).click();
      const result = await (await response).json();
      assert.equal(result.decision, expected, result.reasonCode);
      return { decision: result.decision, reason: result.reasonCode };
    }
    const entry = await scan('Allow');
    const entryStatus = sql(`select status from metro.tickets where id='${issued.ticketId}'`);
    assert.notEqual(entryStatus, 'USED');
    await shot(page, 'GATE-entry-allow');
    const replay = await scan('Deny');
    await antSelect(page, page.getByLabel('Cổng vào hoặc ra', { exact: true }), 'Cổng ra (EXIT)');
    await antSelect(page, page.getByLabel('Nhà ga', { exact: true }), 'La Thanh (DEMO-L1-S02)');
    const exit = await scan('Allow');
    assert.equal(sql(`select status from metro.tickets where id='${issued.ticketId}'`), 'USED');
    const journeys = Number(sql(`select count(*) from metro.journeys where ticket_id='${issued.ticketId}'`));
    assert.equal(journeys, 1);
    return { ticketId: issued.ticketId, entry, entryTicketStatus: entryStatus, replay, exit, finalTicketStatus: 'USED', journeys, input: 'manually entered signed QR decoded in memory from API PNG' };
  });
  await run('STAFF-camera-denied', ['S04 (camera denial subset)'], 'Không cấp camera: hiển thị hướng dẫn nhập mã, đóng camera được và không gửi scan', async page => {
    await login(page, 'staff', '/staff/gate');
    await page.getByRole('button', { name: 'Camera vé chính', exact: true }).click();
    await page.getByText('Không mở được camera.', { exact: false }).waitFor();
    await page.getByRole('button', { name: 'Đóng camera', exact: true }).click();
    assert.equal(http.filter(r => r.case === currentId && r.path === '/api/v1/gate/scans').length, 0);
    return { cameraDeniedHandled: true, scanRequests: 0, physicalCamera: 'Not Run' };
  });
  await run('STAFF-audited-lookup', ['S05 (UC18 lookup subset)'], 'Nhân viên tra vé qua UI, có lý do/audit, không trả raw QR trong lookup', async page => {
    assert.ok(issued, 'Requires the booking/issuance scenario');
    const code = sql(`select ticket_code from metro.tickets where id='${issued.ticketId}'`);
    await login(page, 'staff', '/staff/lookup');
    await page.getByLabel('Mã vé cần tra cứu', { exact: true }).fill(code);
    await page.getByLabel('Lý do kiểm toán tra cứu vé', { exact: true }).fill('QA-03 local support lookup');
    const response = page.waitForResponse(r => new URL(r.url()).pathname === '/api/v1/gate/lookup');
    await page.getByRole('button', { name: /Tra cứu \(không hiển thị QR\)/ }).click();
    const lookup = await response; assert.equal(lookup.status(), 200);
    const body = await lookup.json();
    assert.equal(body.ticketId, issued.ticketId);
    assert.ok(!JSON.stringify(body).includes('M1.qa03.'));
    const auditCount = Number(sql(`select count(*) from metro.audit_logs where entity_id='${issued.ticketId}' and action='GATE_LOOKUP'`));
    assert.ok(auditCount >= 1);
    return { ticketId: issued.ticketId, status: 200, auditCount, rawQrInResponse: false };
  });
  await run('ADMIN-notice-publish-cancel', ['S06 (UC31 emergency notice lifecycle subset)'], 'Admin tạo/công bố notice khẩn qua UI → public đọc được → hủy qua UI → public không còn notice; audit được lưu', async (page, ctx) => {
    await login(page, 'admin', '/admin/notices');
    const code = `QA03-${Date.now()}`;
    await page.getByRole('button', { name: 'Soạn thông báo', exact: true }).click();
    let dialog = page.getByRole('dialog');
    await dialog.getByLabel('Mã thông báo', { exact: true }).fill(code);
    await dialog.getByLabel('Tiêu đề', { exact: true }).fill('QA-03 kiểm thử thông báo local');
    await dialog.getByLabel('Nội dung', { exact: true }).fill('Dữ liệu tổng hợp, chỉ phục vụ E2E local.');
    await dialog.getByRole('switch').check();
    await dialog.getByLabel('Lý do thay đổi', { exact: true }).fill('QA-03 local emergency publication');
    const createdResponse = page.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/v1/admin/notices');
    await dialog.getByRole('button', { name: 'Xác nhận lưu', exact: true }).click();
    const created = await createdResponse; assert.equal(created.status(), 201);
    const notice = await created.json();
    await dialog.waitFor({ state: 'hidden' });
    let row = page.getByRole('row').filter({ hasText: code });
    await row.getByRole('button', { name: 'Công bố', exact: true }).click();
    dialog = page.getByRole('dialog');
    await dialog.getByLabel('Lý do thay đổi', { exact: true }).fill('QA-03 publish local emergency');
    const publishedResponse = page.waitForResponse(r => new URL(r.url()).pathname.endsWith('/publish'));
    await dialog.getByRole('button', { name: 'Xác nhận lưu', exact: true }).click();
    assert.equal((await publishedResponse).status(), 200);
    await dialog.waitFor({ state: 'hidden' });
    const publicStatus = await request(ctx, 'GET', '/api/v1/service-status?operatorCode=DEMO-METRO');
    assert.ok(JSON.stringify(publicStatus.body).includes('QA-03 kiểm thử thông báo local'));
    await shot(page, 'ADMIN-notice-published');
    row = page.getByRole('row').filter({ hasText: code });
    await row.getByRole('button', { name: 'Hủy', exact: true }).click();
    dialog = page.getByRole('dialog');
    await dialog.getByLabel('Lý do thay đổi', { exact: true }).fill('QA-03 close local test notice');
    const cancelledResponse = page.waitForResponse(r => new URL(r.url()).pathname.endsWith('/cancel'));
    await dialog.getByRole('button', { name: 'Xác nhận lưu', exact: true }).click();
    assert.equal((await cancelledResponse).status(), 200);
    const after = await request(ctx, 'GET', '/api/v1/service-status?operatorCode=DEMO-METRO');
    assert.ok(!JSON.stringify(after.body).includes('QA-03 kiểm thử thông báo local'));
    const state = sql(`select status from metro.service_notices where code='${code}'`);
    assert.equal(state, 'CANCELLED');
    const auditCount = Number(sql(`select count(*) from metro.audit_logs where entity_id=(select id::text from metro.service_notices where code='${code}') and action in ('CREATE_SERVICE_NOTICE','PUBLISH_SERVICE_NOTICE','CANCEL_SERVICE_NOTICE')`));
    assert.equal(auditCount, 3);
    return { noticeId: notice.id, created: 201, published: 200, cancelled: 200, publicVisibleBeforeCancel: true, publicVisibleAfterCancel: false, persistedStatus: state, auditCount };
  });
} finally {
  const summary = { runId: 'QA03-20261209-local', commit, startedAt, finishedAt: new Date().toISOString(), browser: browser.version(), node: process.version, timezone: 'Asia/Bangkok', environment: { ...env, pids: undefined }, total: results.length, passed: results.filter(r => r.status === 'Pass').length, failed: results.filter(r => r.status === 'Fail').length, results, pageErrors: errors, blockedExternalOrigins: [...new Set(external.map(r => r.origin))] };
  writeFileSync(resolve(out, 'results.json'), JSON.stringify(summary, null, 2));
  writeFileSync(resolve(out, 'http.json'), JSON.stringify(http, null, 2));
  await browser.close();
  console.log(JSON.stringify({ total: summary.total, passed: summary.passed, failed: summary.failed }));
  if (summary.failed || errors.length) process.exitCode = 1;
}
