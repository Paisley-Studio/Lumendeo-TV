// Unit tests for security-critical pure code (no network). Run: npm test
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { normalisePhone, timingSafeEqual } from '../../worker/src/util.js';
import { validateSite, themeCss, contrast, publishBlockers, DEFAULTS, safeHref } from '../../public/js/site-schema.js';
import { renderHome, renderProse, esc } from '../../worker/src/render.js';
import { classify } from '../../worker/src/paystack.js';
import { readFileSync } from 'node:fs';

describe('Kenyan phone numbers', () => {
  it('accepts 07, 01, 254 and +254 forms', () => {
    for (const p of ['0712345678', '0712 345 678', '254712345678', '+254712345678', '+254 712-345-678']) expect(normalisePhone(p)).toBe('254712345678');
    expect(normalisePhone('0112345678')).toBe('254112345678');
  });
  it('rejects anything else', () => {
    for (const p of ['', '12345', '0812345678', '25471234567', '+1 202 555 0100', '07123456789']) expect(normalisePhone(p)).toBeNull();
  });
});

describe('site settings never let raw CSS, HTML or script through', () => {
  it('rejects injected colours, fonts and links', () => {
    const { value, errors } = validateSite({
      theme: { light: { bg: 'red;}</style><script>alert(1)</script>', text: '#002583' } },
      type: { headingFont: 'x"};body{display:none', customFont: { name: 'a";}', url: 'javascript:alert(1)' }, roles: { title: { m: 'calc(100vw)' } } },
      look: { radius: 999, logoLight: 'https://evil.example/x.png"onerror=alert(1)' },
      menus: { header: [{ label: 'x', href: 'javascript:alert(1)' }] },
    });
    expect(errors.length).toBeGreaterThan(3);
    const css = themeCss(value);
    expect(css).not.toMatch(/<|script|javascript|display:none/);
    expect(value.menus.header).toEqual([]);
    expect(value.look.radius).toBe(14);
  });
  it('only allows safe link schemes', () => {
    expect(safeHref('/p/about')).toBe('/p/about');
    expect(safeHref('https://wa.me/254700000000')).toBe('https://wa.me/254700000000');
    expect(safeHref('javascript:alert(1)')).toBe('');
    expect(safeHref('//evil.example')).toBe('');
  });
  it('blocks publishing unreadable text and accepts the brand defaults', () => {
    expect(publishBlockers(DEFAULTS)).toEqual([]);
    const bad = structuredClone(DEFAULTS);
    bad.theme.light.text = '#FFB800';
    expect(publishBlockers(bad).length).toBeGreaterThan(0);
    expect(contrast('#FFB800', '#FFFFFF')).toBeLessThan(2);
  });
});

describe('pages render typed script as plain text', () => {
  const tpl = readFileSync('public/index.html', 'utf8');
  it('escapes film fields and copy, and the boot JSON cannot close its script tag', () => {
    const evil = '<script>alert(1)</script>';
    const cfg = validateSite({ copy: { 'hero.eyebrow': evil }, announcement: { text: evil } }).value;
    const films = [{ id: 'f1', slug: 'x', title: evil, tagline: evil, synopsis: evil, cast: [evil], priceCents: 1000, featured: true, poster: null }];
    const html = renderHome(tpl, { cfg, films, url: new URL('https://lumendeo.tv/'), payments: {}, copy: { x: evil } });
    const body = html.slice(html.indexOf('<body>'));
    expect(body).not.toContain('<script>alert(1)</script>');
    expect(body.match(/<\/script>/g).length).toBe(1); // only the boot JSON's own closing tag
    expect(body).toContain('&lt;script&gt;');
  });
  it('page markup allows only headings, lists, paragraphs and safe links', () => {
    const out = renderProse('## Hi\n\n<img src=x onerror=alert(1)>\n\n[click](javascript:alert(1)) [ok](https://example.com)');
    expect(out).not.toMatch(/<img|href="javascript/);
    expect(out).toContain('href="https://example.com"');
  });
  it('esc covers the five HTML characters', () => expect(esc(`<>&"'`)).toBe('&lt;&gt;&amp;&quot;&#39;'));
});

describe('Paystack', () => {
  it('turns gateway responses into actionable reasons', () => {
    expect(classify('Request cancelled by user')).toBe('cancelled');
    expect(classify('Insufficient balance')).toBe('insufficient_funds');
    expect(classify('DS timeout')).toBe('unreachable');
  });
  it('compares signatures in constant time', () => {
    expect(timingSafeEqual('abc', 'abc')).toBe(true);
    expect(timingSafeEqual('abc', 'abd')).toBe(false);
  });
});
