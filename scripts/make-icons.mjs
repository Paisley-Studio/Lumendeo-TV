// Builds the favicon, app icons and default share image from the traced logo mark.
//   node scripts/make-icons.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const mark = readFileSync('public/img/logo-mark.svg', 'utf8');
const d = mark.match(/ d="([^"]+)"/)[1];
const BLUE = '#002583', MUSTARD = '#FFB800', GREY = '#E5E8EF';
const path = (color) => `<path fill="${color}" fill-rule="evenodd" d="${d}"/>`;

const favicon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><circle cx="200" cy="200" r="200" fill="${MUSTARD}"/><g transform="translate(200 205) scale(0.86) translate(-128 -157.5)">${path(BLUE)}</g></svg>`;
writeFileSync('public/img/favicon.svg', favicon);

const font = `@font-face{font-family:Q;src:url(data:font/woff2;base64,${readFileSync('public/fonts/quicksand.woff2').toString('base64')})}`;
const jobs = [
  ['public/img/icon-512.png', 512, 512, `<div style="width:512px;height:512px">${favicon}</div>`, true],
  ['public/img/icon-192.png', 192, 192, `<div style="width:192px;height:192px">${favicon}</div>`, true],
  ['public/img/icon-maskable-512.png', 512, 512, `<div style="width:512px;height:512px;background:${MUSTARD};display:grid;place-items:center"><svg viewBox="0 0 256 315" width="240" height="295">${path(BLUE)}</svg></div>`, false],
  ['public/img/share.png', 1200, 630, `<style>${font}</style><div style="width:1200px;height:630px;background:${GREY};position:relative;overflow:hidden;font-family:Q;color:${BLUE}">
    <div style="position:absolute;right:-40px;top:40px;width:640px;height:640px;border-radius:50%;background:${MUSTARD}"></div>
    <svg viewBox="0 0 256 315" width="300" height="369" style="position:absolute;right:130px;top:150px">${path(BLUE)}</svg>
    <div style="position:absolute;left:80px;top:205px"><div style="font-size:92px;font-weight:700;letter-spacing:-2px">LumenDeo.TV</div>
    <div style="font-size:36px;font-weight:600;margin-top:18px;line-height:1.3">Christian faith, scriptures,<br>saints and more</div></div></div>`, false],
];
const browser = await chromium.launch({ channel: 'chrome' });
for (const [file, w, h, html, transparent] of jobs) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.setContent(`<html><body style="margin:0;background:transparent">${transparent ? html.replace('<svg ', '<svg width="100%" height="100%" ') : html}</body></html>`);
  await page.waitForTimeout(150);
  await page.screenshot({ path: file, omitBackground: transparent });
  await page.close();
  console.log('wrote', file);
}
await browser.close();
