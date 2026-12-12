// Theme and text-size switch. The first paint is handled by the inline head script;
// this module wires up the menu and animates changes.
const root = document.documentElement;
const KEY = 'ld-theme';
const TEXT_KEY = 'ld-text';
const mq = matchMedia('(prefers-color-scheme: dark)');

export const pref = () => localStorage.getItem(KEY) || root.dataset.default || 'light';
const resolve = (p) => (p === 'system' ? (mq.matches ? 'dark' : 'light') : p);

function syncMeta() {
  const bg = getComputedStyle(root).getPropertyValue('--bg').trim();
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta && bg) meta.content = bg;
}

function apply(p, origin) {
  const next = resolve(p);
  root.dataset.pref = p;
  if (root.dataset.theme === next) return;
  const swap = () => { root.dataset.theme = next; syncMeta(); };
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!document.startViewTransition || reduce || root.dataset.lock === 'dark') return swap();
  if (origin) {
    const r = origin.getBoundingClientRect();
    root.style.setProperty('--vt-x', `${r.left + r.width / 2}px`);
    root.style.setProperty('--vt-y', `${r.top + r.height / 2}px`);
  }
  document.startViewTransition(swap);
}

export function setTheme(p, origin) {
  localStorage.setItem(KEY, p);
  apply(p, origin);
  refreshMenus();
}

export function setTextSize(scale) {
  if (scale === 1) localStorage.removeItem(TEXT_KEY); else localStorage.setItem(TEXT_KEY, String(scale));
  root.style.setProperty('--user-scale', String(scale));
  refreshMenus();
}
export const textSize = () => Number(localStorage.getItem(TEXT_KEY) || 1);

function refreshMenus() {
  document.querySelectorAll('[data-set-theme]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.setTheme === pref())));
  document.querySelectorAll('[data-set-text]').forEach((b) => {
    const on = Number(b.dataset.setText) === textSize();
    b.setAttribute(b.getAttribute('role') === 'menuitemradio' ? 'aria-checked' : 'aria-pressed', String(on));
  });
  const btn = document.querySelector('[data-theme-button] use');
  if (btn) btn.setAttribute('href', `/img/icons.svg#${root.dataset.theme === 'dark' ? 'moon' : 'sun'}`);
}

export function initTheme() {
  mq.addEventListener('change', () => { if (pref() === 'system') apply('system'); refreshMenus(); });
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-set-theme]');
    if (t) setTheme(t.dataset.setTheme, document.querySelector('[data-theme-button]') || t);
    const s = e.target.closest('[data-set-text]');
    if (s) setTextSize(Number(s.dataset.setText));
  });
  // Another tab changed the preference.
  addEventListener('storage', (e) => { if (e.key === KEY) { apply(pref()); refreshMenus(); } });
  syncMeta();
  refreshMenus();
}
