// First-load weight of the home page on a phone (compressed, as delivered by Cloudflare).
// Budget: under 200 KB in total including font and hero image; under 35 KB of JavaScript.
import { chromium } from 'playwright-core';
import { gzipSync } from 'node:zlib';

const BASE = process.env.BASE || 'http://localhost:8788';
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2 });
const items = [];
page.on('response', async (r) => {
  try {
    const b = await r.body();
    const type = r.request().resourceType();
    const compressible = /text|javascript|json|css|svg|html/.test(r.headers()['content-type'] || '');
    items.push({ url: r.url().replace(BASE, ''), type, bytes: compressible ? gzipSync(b).length : b.length });
  } catch {}
});
await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
await page.waitForTimeout(500);
const sum = (f) => items.filter(f).reduce((s, i) => s + i.bytes, 0);
for (const i of items.sort((a, b) => b.bytes - a.bytes)) console.log(`${(i.bytes / 1024).toFixed(1).padStart(7)} KB  ${i.type.padEnd(10)} ${i.url}`);
const total = sum(() => true), js = sum((i) => i.type === 'script');
console.log(`\nTotal ${(total / 1024).toFixed(1)} KB (budget 200)   JavaScript ${(js / 1024).toFixed(1)} KB (budget 35)`);
await browser.close();
process.exit(total > 200 * 1024 || js > 35 * 1024 ? 1 : 0);
