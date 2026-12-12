// Screenshots of every public and admin screen at 360, 768 and 1440 px in light and dark.
// Needs the local preview server running (npm run dev). Uses the installed Chrome.
//   node scripts/screenshots.mjs [filter]
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const BASE = process.env.BASE || 'http://localhost:8788';
const OUT = 'screenshots';
mkdirSync(OUT, { recursive: true });
const filter = process.argv[2] || '';
const WIDTHS = (process.env.WIDTHS || '360,768,1440').split(',').map(Number);
const THEMES = (process.env.THEMES || 'light,dark').split(',');
const PAGES = [
  ['home', '/'], ['film', '/film/war-room'], ['account', '/account'], ['privacy', '/p/privacy'], ['404', '/nope'],
  ['checkout', '/', async (p) => { await p.click('[data-watch]'); await p.waitForSelector('dialog[open] form, dialog[open] .notice', { timeout: 15000 }).catch(() => {}); await p.waitForTimeout(600); }],
  ['textxl', '/', async (p) => { await p.evaluate(() => { localStorage.setItem('ld-text', '1.3'); }); await p.reload(); await p.waitForTimeout(300); }],
  ['adm-overview', '/admin/?mock#/overview'], ['adm-live', '/admin/?mock#/live'], ['adm-analytics', '/admin/?mock#/analytics/audience'], ['adm-map', '/admin/?mock#/analytics/map'],
  ['adm-money', '/admin/?mock#/analytics/money'], ['adm-films', '/admin/?mock#/films'], ['adm-film', '/admin/?mock#/films/warroom0000000000001'], ['adm-people', '/admin/?mock#/people'],
  ['adm-payments', '/admin/?mock#/payments'], ['adm-site', '/admin/?mock#/site/look'], ['adm-keys', '/admin/?mock#/keys'], ['adm-team', '/admin/?mock#/team'],
];

const browser = await chromium.launch({ channel: 'chrome', headless: true });
for (const theme of THEMES) {
  for (const w of WIDTHS) {
    const ctx = await browser.newContext({ viewport: { width: w, height: w < 500 ? 780 : w < 1000 ? 1024 : 900 }, deviceScaleFactor: 1, colorScheme: theme, reducedMotion: 'reduce' });
    await ctx.addInitScript((t) => { localStorage.setItem('ld-theme', t); sessionStorage.setItem('ld-rose', '1'); }, theme);
    for (const [name, path, act] of PAGES) {
      if (filter && !name.includes(filter)) continue;
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
      await page.goto(BASE + path, { waitUntil: 'networkidle' });
      if (act) await act(page);
      if (!name.startsWith('checkout')) { await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 40)); } scrollTo(0, 0); }); }
      await page.waitForTimeout(name.startsWith('adm') ? 900 : 250);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      await page.screenshot({ path: `${OUT}/${name}-${w}-${theme}.png`, fullPage: !name.startsWith('checkout') });
      console.log(`${name}-${w}-${theme}${overflow > 0 ? `  OVERFLOW ${overflow}px` : ''}${errors.length ? `  ERRORS: ${errors.slice(0, 3).join(' | ')}` : ''}`);
      await page.close();
    }
    await ctx.close();
  }
}
await browser.close();
