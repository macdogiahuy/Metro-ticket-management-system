import { createRequire } from 'node:module';
import { chromium } from 'playwright-core';

const require = createRequire(import.meta.url);
const axeScript = require.resolve('axe-core/axe.min.js');
const baseUrl = process.env.FE09_BASE_URL ?? 'http://localhost:5173';
const routes = [
  '/', '/network', '/routes', '/journeys', '/fare', '/stations',
  '/service-status', '/guide', '/support', '/login', '/booking',
  '/app/tickets', '/staff/gate', '/admin/reports',
];
const protectedRoutes = {
  '/app/tickets': { email: 'FE09_PASSENGER_EMAIL', password: 'FE09_PASSENGER_PASSWORD' },
  '/staff/gate': { email: 'FE09_STAFF_EMAIL', password: 'FE09_STAFF_PASSWORD' },
  '/admin/reports': { email: 'FE09_ADMIN_EMAIL', password: 'FE09_ADMIN_PASSWORD' },
};
const requireAuth = process.env.FE09_REQUIRE_AUTH === '1';
const viewports = [375, 768, 1440];
const browser = await chromium.launch({
  executablePath: process.env.FE09_CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});

try {
  const overflows = [];
  const violations = [];
  const notReady = [];
  const authRequired = [];
  const focusFailures = [];

  for (const route of routes) {
    let context;
    let phase = 'create browser context';
    const authNetwork = [];
    try {
      context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
      const page = await context.newPage();
      page.on('response', (response) => {
        if (new URL(response.url()).pathname === '/api/v1/auth/login') {
          authNetwork.push({ origin: new URL(response.url()).origin, method: response.request().method(), status: response.status() });
        }
      });
      page.on('requestfailed', (request) => {
        if (new URL(request.url()).pathname === '/api/v1/auth/login') {
          authNetwork.push({ origin: new URL(request.url()).origin, method: request.method(), failure: request.failure()?.errorText ?? 'network failure' });
        }
      });
      const credentials = protectedRoutes[route];
      if (credentials) {
        const email = process.env[credentials.email];
        const password = process.env[credentials.password];
        if (!email || !password) {
          authRequired.push({ route, missing: [!email && credentials.email, !password && credentials.password].filter(Boolean) });
          continue;
        }

        phase = 'open login page';
        await page.goto(new URL('/login', baseUrl).href, { waitUntil: 'domcontentloaded' });
        phase = 'locate email field';
        await page.getByLabel('Email', { exact: true }).fill(email);
        phase = 'locate password field';
        await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
        phase = 'submit login form';
        const loginResponsePromise = page.waitForResponse(
          (response) => response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/v1/auth/login',
          { timeout: 15_000 },
        );
        await page.locator('form.auth-form button[type="submit"]').click();
        phase = 'wait for auth API response';
        const loginResponse = await loginResponsePromise;
        if (!loginResponse.ok()) {
          phase = `auth API returned HTTP ${loginResponse.status()}`;
          throw new Error('Demo account login failed.');
        }
        phase = 'wait for login redirect';
        await page.waitForURL((url) => url.pathname !== '/login', { timeout: 15_000 });
        if (new URL(page.url()).pathname !== route) {
          phase = 'navigate to protected route in the app';
          await page.locator(`a[href="${route}"]`).first().click();
          await page.waitForURL((url) => url.pathname === route, { timeout: 5_000 });
        }
      } else {
        phase = 'open public route';
        await page.goto(new URL(route, baseUrl).href, { waitUntil: 'domcontentloaded' });
      }
      phase = 'wait for page body';
      await page.locator('body').waitFor();
      const landedAt = new URL(page.url()).pathname;
      if (landedAt !== route) {
        notReady.push({ route, landedAt, reason: credentials ? 'authenticated route did not remain accessible' : 'unexpected redirect' });
        continue;
      }
      const readySelector = route === '/booking' ? '.ant-steps' : 'main h1';
      try {
        phase = 'wait for screen heading';
        await page.locator(readySelector).first().waitFor({ state: 'visible', timeout: 3_000 });
      } catch {
        notReady.push({ route, landedAt, reason: 'screen did not reach a ready state' });
        continue;
      }

      for (const width of viewports) {
        await page.setViewportSize({ width, height: 1000 });
        const overflow = await page.evaluate(() => ({
          viewport: window.innerWidth,
          document: document.documentElement.scrollWidth,
          body: document.body.scrollWidth,
        }));
        if (overflow.document > width || overflow.body > width) overflows.push({ route, width, ...overflow });
      }

      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.keyboard.press('Tab');
      const focus = await page.evaluate(() => {
        const active = document.activeElement;
        if (!(active instanceof HTMLElement)) return false;
        const style = getComputedStyle(active);
        const outlineVisible = style.outlineStyle !== 'none' && Number.parseFloat(style.outlineWidth) >= 2;
        const shadowVisible = style.boxShadow !== 'none';
        return { visible: active.matches(':focus-visible') && (outlineVisible || shadowVisible), tag: active.tagName, className: String(active.className ?? ''), outline: style.outline, boxShadow: style.boxShadow };
      });
      if (!focus.visible) focusFailures.push({ route, ...focus });

      await page.addScriptTag({ path: axeScript });
      const result = await page.evaluate(async () => window.axe.run(document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
      }));
      for (const violation of result.violations.filter(item => ['critical', 'serious'].includes(item.impact))) {
        violations.push({
          route,
          impact: violation.impact,
          id: violation.id,
          help: violation.help,
          count: violation.nodes.length,
          samples: violation.nodes.slice(0, 4).map(node => ({ target: node.target, failure: node.failureSummary?.split('\n').find(line => line.trim().startsWith('Element has')) })),
        });
      }
    } catch {
      notReady.push({ route, origin: context ? new URL((await context.pages()[0]?.url()) ?? baseUrl).origin : null, reason: `${phase} failed`, authNetwork });
    } finally {
      await context?.close();
    }
  }

  const focusVisible = focusFailures.length === 0 && (routes.length > authRequired.length);
  console.log(JSON.stringify({ routes: routes.length, authRequired, viewports, focusVisible, focusFailures, overflows, notReady, violations }, null, 2));
  if (overflows.length || notReady.length || !focusVisible || violations.length || (requireAuth && authRequired.length)) process.exitCode = 1;
} finally {
  await browser.close();
}
