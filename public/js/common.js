// Shared by every public page: theme, menus, referral clicks, service worker.
import './bubble.js';
import { initTheme } from './theme.js';
import { arrival } from './track.js';

export function initCommon() {
  initTheme();
  // Popover menus fall back to a simple toggle where the Popover API is missing.
  document.querySelectorAll('[popovertarget]').forEach((b) => {
    const pop = document.getElementById(b.getAttribute('popovertarget'));
    if (!pop) return;
    if (!('popover' in HTMLElement.prototype)) {
      b.addEventListener('click', () => { pop.hidden = !pop.hidden; });
      pop.hidden = true;
      return;
    }
    pop.addEventListener('beforetoggle', (e) => {
      if (e.newState !== 'open') return;
      const r = b.getBoundingClientRect();
      pop.style.top = `${r.bottom + 8}px`;
      pop.style.right = `${Math.max(8, innerWidth - r.right)}px`;
      pop.style.left = 'auto';
      b.setAttribute('aria-expanded', 'true');
    });
    pop.addEventListener('toggle', (e) => { if (e.newState === 'closed') b.setAttribute('aria-expanded', 'false'); });
  });

  // Count a referral click once per code per browser (de-duplicated again on the server).
  const a = arrival();
  if (a.ref && !sessionStorage.getItem(`ld-rc-${a.ref}`)) {
    sessionStorage.setItem(`ld-rc-${a.ref}`, '1');
    fetch('/api/referrals/click', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: a.ref }), keepalive: true }).catch(() => {});
  }
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
  }
}
