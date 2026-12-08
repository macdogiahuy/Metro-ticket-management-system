import { createRequire } from 'node:module';
import { chromium } from 'playwright-core';

const require = createRequire(import.meta.url);
const axeScript = require.resolve('axe-core/axe.min.js');
const baseUrl = process.env.FE09_BASE_URL ?? 'http://127.0.0.1:5173';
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
    try {
      context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
      const page = await context.newPage();
      const credentials = protectedRoutes[route];
      if (credentials) {
        const email = process.env[credentials.email];
        const password = process.env[credentials.password];
        if (!email || !password) {
          authRequired.push({ route, missing: [!email && credentials.email, !password && credentials.password].filter(Boolean) });
          continue;
        }

        await page.goto(new URL('/login', baseUrl).href, { waitUntil: 'domcontentloaded' });
        await page.getByLabel('Email', { exact: true }).fill(email);
        await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
        await page.getByRole('button', { name: /^Đăng nhập/ }).click();
        await page.waitForURL((url) => url.pathname !== '/login', { timeout: 15_000 });
        await page.goto(new URL(route, baseUrl).href, { waitUntil: 'domcontentloaded' });
      } else {
        await page.goto(new URL(route, baseUrl).href, { waitUntil: 'domcontentloaded' });
      }
      await page.locator('body').waitFor();
      const landedAt = new URL(page.url()).pathname;
      if (landedAt !== route) {
        notReady.push({ route, landedAt, reason: credentials ? 'authenticated route did not remain accessible' : 'unexpected redirect' });
        continue;
      }
      const readySelector = route === '/booking' ? '.ant-steps' : 'main h1';
      try {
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
        return style.outlineStyle !== 'none' && Number.parseFloat(style.outlineWidth) >= 2;
      });
      if (!focus) focusFailures.push(route);

      await page.addScriptTag({ path: axeScript });
      const result = await page.evaluate(async () => window.axe.run(document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
      }));
      for (const violation of result.violations.filter(item => ['critical', 'serious'].includes(item.impact))) {
        violations.push({ route, impact: violation.impact, id: violation.id, help: violation.help, nodes: violation.nodes.map(node => ({ target: node.target, html: node.html, failureSummary: node.failureSummary })) });
      }
    } catch {
      notReady.push({ route, landedAt: null, reason: 'browser navigation or login failed' });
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
