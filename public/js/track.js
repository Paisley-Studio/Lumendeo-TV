// One small beacon per page visit and funnel step. No personal details:
// a random visitor ID that changes every day, the step, the film and how the visitor arrived.
// Tracking failures are ignored; nothing here can block the page or playback.
const today = () => new Date().toISOString().slice(0, 10);

function visitor() {
  try {
    const v = JSON.parse(localStorage.getItem('ld-v') || 'null');
    if (v && v.d === today()) return { id: v.id, ret: !!v.r };
    const id = crypto.getRandomValues(new Uint32Array(3)).join('').slice(0, 20);
    localStorage.setItem('ld-v', JSON.stringify({ d: today(), id, r: !!v }));
    return { id, ret: !!v };
  } catch { return { id: '', ret: false }; }
}

export function arrival() {
  try {
    const saved = sessionStorage.getItem('ld-src');
    if (saved) return JSON.parse(saved);
    const q = new URLSearchParams(location.search);
    let src = 'direct';
    const tag = q.get('s');
    const ref = (q.get('r') || '').slice(0, 16);
    const r = document.referrer;
    if (tag && /^(wa|fb|ig|x|tt|em|sms)$/.test(tag)) src = { wa: 'whatsapp', fb: 'facebook', ig: 'instagram', x: 'x', tt: 'tiktok', em: 'email', sms: 'sms' }[tag];
    else if (ref) src = 'referral';
    else if (/whatsapp/i.test(r)) src = 'whatsapp';
    else if (/facebook\.com|fb\.com|fbclid/i.test(r + location.search)) src = 'facebook';
    else if (/instagram/i.test(r)) src = 'instagram';
    else if (/google\.|bing\.|duckduckgo|yahoo\./i.test(r)) src = 'search';
    else if (/t\.co|twitter|x\.com/i.test(r)) src = 'x';
    else if (/tiktok/i.test(r)) src = 'tiktok';
    else if (r && !r.startsWith(location.origin)) src = 'other';
    const a = { src, ref: ref && /^[A-Za-z0-9]+$/.test(ref) ? ref : '' };
    sessionStorage.setItem('ld-src', JSON.stringify(a));
    if (a.ref) localStorage.setItem('ld-ref', JSON.stringify({ code: a.ref, at: Date.now() }));
    return a;
  } catch { return { src: 'direct', ref: '' }; }
}

export function track(step, film = '') {
  try {
    if (navigator.webdriver) return;
    const v = visitor();
    const a = arrival();
    let first = false;
    if (step === 'visit' && localStorage.getItem('ld-vf') !== today()) { first = true; localStorage.setItem('ld-vf', today()); }
    const body = JSON.stringify({
      step, film, src: a.src, vid: v.id, ret: v.ret, first, touch: navigator.maxTouchPoints > 1,
      sw: Math.round(screen.width), sh: Math.round(screen.height),
      app: matchMedia('(display-mode: standalone)').matches,
    });
    if (!(navigator.sendBeacon && navigator.sendBeacon('/api/track', new Blob([body], { type: 'application/json' })))) {
      fetch('/api/track', { method: 'POST', body, keepalive: true, headers: { 'content-type': 'application/json' } }).catch(() => {});
    }
  } catch { /* never break the page */ }
}

export const visitorId = () => visitor().id;
