import { test, chromium } from '@playwright/test';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { extname, join, normalize } from 'node:path';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const root = new URL('..', import.meta.url).pathname;
test.only('perf', async () => {
  test.setTimeout(280_000);
  const cache = new Map();
  const server = http.createServer(async (req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
    const file = join(root, normalize(p));
    try {
      if (!cache.has(file)) { const raw = await readFile(file); const z = !/png|woff2/.test(extname(file)); cache.set(file, { z, body: z ? gzipSync(raw) : raw }); }
      const { z, body } = cache.get(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'content-length': body.length, 'cache-control': 'max-age=600', ...(z ? { 'content-encoding': 'gzip' } : {}) }); res.end(body);
    } catch { res.writeHead(404); res.end(); }
  }).listen(8899);
  const browser = await chromium.launch();
  for (const [name, hash] of [['home', '#home'], ['saa', '#saa']]) {
    const rows = [];
    for (let run = 0; run < 4; run += 1) {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block', locale: 'ja-JP' });
      const page = await ctx.newPage(); page.on('pageerror', (e) => console.log('@P ERR ' + e.message)); page.on('console', (m) => { if (m.type() === 'error') console.log('@P CON ' + m.text().slice(0, 200)); });
      const cdp = await ctx.newCDPSession(page);
      await cdp.send('Network.enable');
      const urls = {}; const bytes = {}; const files = [];
      cdp.on('Network.responseReceived', (e) => { urls[e.requestId] = e.response.url; });
      cdp.on('Network.loadingFinished', (e) => { const u = new URL(urls[e.requestId] || 'http://x/'); bytes[u.host] = (bytes[u.host] || 0) + e.encodedDataLength; files.push([Math.round(e.encodedDataLength / 1024), u.host + u.pathname]); });
      await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 });
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      await page.addInitScript(() => {
        window.__p = { cls: 0, lcp: 0, el: '', shifts: [], tbt: 0 };
        new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) { window.__p.cls += e.value; window.__p.shifts.push([Math.round(e.startTime), +e.value.toFixed(3), e.sources.slice(0, 3).map((s) => s.node && (s.node.id || String(s.node.className?.baseVal ?? s.node.className ?? s.node.nodeName).slice(0, 40))).join('|')]); } }).observe({ type: 'layout-shift', buffered: true });
        new PerformanceObserver((l) => { for (const e of l.getEntries()) { window.__p.lcp = Math.round(e.startTime); window.__p.el = (e.element?.id || e.element?.className || e.element?.tagName || '').toString().slice(0, 60); } }).observe({ type: 'largest-contentful-paint', buffered: true });
        new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__p.tbt += Math.max(0, e.duration - 50); }).observe({ type: 'longtask', buffered: true });
      });
      await page.goto(`http://localhost:8899/${hash}`, { waitUntil: 'load', timeout: 90_000 });
      await page.waitForFunction(() => window.__APP_READY__ === true, null, { timeout: 40_000 });
      const ready = await page.evaluate(() => Math.round(performance.now()));
      await page.waitForTimeout(2500);
      const p = await page.evaluate(() => ({ ...window.__p, tbt: Math.round(window.__p.tbt), cls: +window.__p.cls.toFixed(3), fcp: Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime || 0) }));
      if (run) rows.push({ fcp: p.fcp, lcp: p.lcp, ready, cls: p.cls, tbt: p.tbt });
      if (run === 1) { console.log(`@P ${name} lcpEl=${p.el} shifts=${JSON.stringify(p.shifts.sort((a, b) => b[1] - a[1]).slice(0, 6))}`); console.log(`@P ${name} kB=${JSON.stringify(Object.fromEntries(Object.entries(bytes).map(([k, v]) => [k, Math.round(v / 1024)])))} n=${files.length}`); console.log(`@P ${name} top=${files.sort((a, b) => b[0] - a[0]).slice(0, 22).map((f) => f.join(' ')).join(' ; ')}`); }
      await ctx.close();
    }
    console.log(`@P ${name} ${JSON.stringify(rows)}`);
  }
  await browser.close(); server.close();
});
