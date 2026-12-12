// The bubble press for every .btn: squash in, spring back, pop small bubbles.
// Transform and opacity only, delegated, and it never delays the action.
const root = document.documentElement;
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
// A spring sampled into CSS linear(): 0.94 → 1.04 → 1.
const SPRING = 'linear(0,0.25 6%,0.62 13%,1.1 21%,1.48 29%,1.66 36%,1.62 42%,1.42 49%,1.17 56%,0.98 63%,0.9 70%,0.92 77%,0.98 85%,1.01 92%,1)';
const ok = CSS.supports('animation-timing-function', SPRING);
let held = null;

const mode = () => (reduce.matches ? 'off' : root.dataset.bubble || 'full');

function press(btn, x, y) {
  if (mode() === 'off' || btn.disabled) return;
  held = btn;
  btn.getAnimations().forEach((a) => a.id === 'bub' && a.cancel());
  const a = btn.animate([{ transform: 'scale(1)' }, { transform: 'scale(0.955, 0.925)' }], { duration: 90, easing: 'ease-out', fill: 'forwards' });
  a.id = 'bub';
  const r = btn.getBoundingClientRect();
  let layer = btn.querySelector(':scope > .bubble-swell');
  if (!layer) { layer = document.createElement('span'); layer.className = 'bubble-swell'; btn.prepend(layer); }
  const dot = document.createElement('i');
  dot.style.left = `${x - r.left}px`;
  dot.style.top = `${y - r.top}px`;
  layer.append(dot);
  const size = Math.hypot(r.width, r.height) / 8;
  dot.animate([{ transform: 'scale(0.4)' }, { transform: `scale(${size})` }], { duration: 380, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'forwards' });
  btn._dot = dot;
}

function release(btn, x, y) {
  if (held !== btn) return;
  held = null;
  const m = mode();
  btn.getAnimations().forEach((a) => a.id === 'bub' && a.cancel());
  const a = btn.animate([{ transform: 'scale(0.94)' }, { transform: 'scale(1)' }], ok
    ? { duration: 420, easing: SPRING }
    : { duration: 420, easing: 'cubic-bezier(.3,1.6,.5,1)' });
  a.id = 'bub';
  const dot = btn._dot;
  if (dot) dot.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, fill: 'forwards' }).finished.then(() => dot.remove());
  if (m !== 'full') return;
  const n = 5 + Math.floor(Math.random() * 3);
  for (let i = 0; i < n; i++) {
    const b = document.createElement('span');
    b.className = 'bubble-pop';
    b.style.left = `${x}px`;
    b.style.top = `${y}px`;
    document.body.append(b);
    const ang = (i / n) * Math.PI * 2 + Math.random() * 0.6;
    const d = 26 + Math.random() * 26;
    const s = 0.6 + Math.random() * 0.9;
    b.animate([
      { transform: `translate(0,0) scale(${s * 0.4})`, opacity: 1 },
      { transform: `translate(${Math.cos(ang) * d}px,${Math.sin(ang) * d}px) scale(${s})`, opacity: 0 },
    ], { duration: 420 + Math.random() * 160, easing: 'cubic-bezier(.15,.7,.3,1)', fill: 'forwards' }).finished.then(() => b.remove());
  }
}

const target = (e) => e.target.closest?.('.btn');

addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  const b = target(e);
  if (b) press(b, e.clientX, e.clientY);
}, { passive: true });
addEventListener('pointerup', (e) => { if (held) release(held, e.clientX, e.clientY); }, { passive: true });
addEventListener('pointercancel', () => { if (held) release(held, ...centre(held)); }, { passive: true });

const centre = (b) => { const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { const b = target(e); if (b) press(b, ...centre(b)); }
});
addEventListener('keyup', (e) => {
  if (e.key === 'Enter' || e.key === ' ') { const b = target(e); if (b) release(b, ...centre(b)); }
});

// Keep a loading button the same width while its label is hidden.
export function busy(btn, on) {
  if (on) { btn.style.minWidth = `${btn.offsetWidth}px`; btn.setAttribute('aria-busy', 'true'); btn.disabled = true; }
  else { btn.removeAttribute('aria-busy'); btn.disabled = false; btn.style.minWidth = ''; }
}
