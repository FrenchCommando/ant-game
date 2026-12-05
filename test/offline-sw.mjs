import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

function startServer() {
  return new Promise((resolveServer) => {
    const server = createServer((req, res) => {
      const pathname = new URL(req.url, 'http://127.0.0.1').pathname;
      const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      const fullPath = resolve(root, rel);
      if (!fullPath.startsWith(root) || !existsSync(fullPath)) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const headers = { 'Content-Type': MIME[extname(fullPath)] || 'application/octet-stream' };
      if (rel === 'sw.js') headers['Cache-Control'] = 'no-cache';
      res.writeHead(200, headers);
      res.end(readFileSync(fullPath));
    });
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolveServer({ server, url: `http://127.0.0.1:${port}` });
    });
  });
}

function getLaunchOptions() {
  const candidates = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ];
  const executablePath = candidates.find((p) => existsSync(p));
  return executablePath ? { headless: true, executablePath } : { headless: true };
}

const { server, url } = await startServer();
let browser;
try {
  browser = await chromium.launch(getLaunchOptions());
  const context = await browser.newContext();
  const page = await context.newPage();

  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto(url, { waitUntil: 'networkidle' });
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise((r) => {
        navigator.serviceWorker.addEventListener('controllerchange', r, { once: true });
      });
    }
  });

  // 1. Offline mode: setOffline(true)
  await context.setOffline(true);
  await page.reload({ waitUntil: 'load', timeout: 5000 });
  const offlineTitle = await page.textContent('#level-title');
  const offlineBoxes = await page.locator('#box-stream .box-item').count();
  assert.match(offlineTitle, /Level 1/, `Unexpected offline title: ${offlineTitle}`);
  assert.ok(offlineBoxes > 0, 'Expected box stream items to render offline');
  console.log(`PASS setOffline(true): "${offlineTitle}", ${offlineBoxes} boxes`);

  // 2. Hanging network: context.route that never answers
  await context.setOffline(false);
  await context.route('**/*', () => {
    // Intentionally never fulfill or abort: simulates connected-but-dead network.
  });

  const t0 = Date.now();
  await page.reload({ waitUntil: 'load', timeout: 5000 });
  const reloadMs = Date.now() - t0;
  const hangTitle = await page.textContent('#level-title');
  const hangBoxes = await page.locator('#box-stream .box-item').count();
  assert.match(hangTitle, /Level 1/, `Unexpected hanging-network title: ${hangTitle}`);
  assert.ok(hangBoxes > 0, 'Expected box stream items to render on hanging network');
  assert.ok(reloadMs < 3000, `Cached reload took too long (${reloadMs}ms)`);
  console.log(`PASS hanging network reload: ${reloadMs}ms, "${hangTitle}", ${hangBoxes} boxes`);

  // 3. Uncached request on hanging network must time out at ~4s (504), not hang
  const probe = await page.evaluate(async () => {
    const start = performance.now();
    const res = await fetch('/uncached-probe.txt');
    return { status: res.status, elapsedMs: Math.round(performance.now() - start) };
  });
  assert.equal(probe.status, 504, `Expected 504 on timed-out uncached request, got ${probe.status}`);
  assert.ok(
    probe.elapsedMs >= 3500 && probe.elapsedMs < 6500,
    `Expected ~4000ms timeout, got ${probe.elapsedMs}ms`
  );
  console.log(`PASS uncached hanging request: status ${probe.status} in ${probe.elapsedMs}ms`);

  assert.deepEqual(errors, [], `Page errors observed: ${errors.join('; ')}`);
} finally {
  if (browser) await browser.close();
  server.close();
}
