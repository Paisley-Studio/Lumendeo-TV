// The site configuration: defaults, validation and the CSS it produces.
// Shared by the Worker (which injects the published theme into every page),
// the admin site editor and its live preview. Contains no secrets.
//
// Every value is checked against a range, a pattern or a list. Nothing from the
// panel is ever written into a page as raw CSS, HTML or script.

export const FONTS = {
  quicksand: { label: 'Quicksand', file: 'quicksand.woff2', weights: '300 700', fallback: { sizeAdjust: 104, ascent: 96.15, descent: 24.04, lineGap: 0 }, serif: false },
  nunito: { label: 'Nunito', file: 'nunito.woff2', weights: '200 1000', fallback: { sizeAdjust: 98.43, ascent: 102.71, descent: 35.86, lineGap: 0 }, serif: false },
  figtree: { label: 'Figtree', file: 'figtree.woff2', weights: '300 900', fallback: { sizeAdjust: 100.36, ascent: 94.66, descent: 24.91, lineGap: 0 }, serif: false },
  outfit: { label: 'Outfit', file: 'outfit.woff2', weights: '100 900', fallback: { sizeAdjust: 99.01, ascent: 101, descent: 26.26, lineGap: 0 }, serif: false },
  'plus-jakarta-sans': { label: 'Plus Jakarta Sans', file: 'plus-jakarta-sans.woff2', weights: '200 800', fallback: { sizeAdjust: 104.25, ascent: 99.57, descent: 21.29, lineGap: 0 }, serif: false },
  lora: { label: 'Lora', file: 'lora.woff2', weights: '400 700', fallback: { sizeAdjust: 105.41, ascent: 95.44, descent: 25.99, lineGap: 0 }, serif: true },
  fraunces: { label: 'Fraunces', file: 'fraunces.woff2', weights: '100 900', fallback: { sizeAdjust: 115.38, ascent: 84.76, descent: 22.1, lineGap: 0 }, serif: true },
};

export const COLOR_TOKENS = ['bg', 'surface', 'feature', 'text', 'textSoft', 'light', 'onLight', 'controlLine', 'focus', 'good', 'bad'];
const CSS_NAME = { bg: 'bg', surface: 'surface', feature: 'feature', text: 'text', textSoft: 'text-soft', light: 'light', onLight: 'on-light', controlLine: 'control-line', focus: 'focus', good: 'good', bad: 'bad' };

export const TEXT_ROLES = {
  title: { label: 'Film title', min: 1.5, max: 10 },
  h1: { label: 'Large headings', min: 1.25, max: 6 },
  h2: { label: 'Section headings', min: 1, max: 4 },
  body: { label: 'Body text', min: 0.9375, max: 1.5 },
  small: { label: 'Small text', min: 0.8125, max: 1.125 },
  button: { label: 'Buttons', min: 0.9375, max: 1.375 },
  menu: { label: 'Menu', min: 0.875, max: 1.375 },
};

// Pairs whose contrast is checked before publishing: [text token, background token, label].
export const CONTRAST_PAIRS = [
  ['text', 'bg', 'Text on page'],
  ['textSoft', 'bg', 'Secondary text on page'],
  ['text', 'surface', 'Text on panels'],
  ['textSoft', 'surface', 'Secondary text on panels'],
  ['onLight', 'light', 'Text on mustard buttons'],
  ['light', 'feature', 'Mustard on blue sections'],
];

export const COPY = {
  'nav.films': 'Films',
  'nav.earn': 'Earn credits',
  'nav.account': 'My films',
  'menu.label': 'Menu',
  'theme.label': 'Theme',
  'theme.light': 'Light',
  'theme.dark': 'Dark',
  'theme.system': 'Match my device',
  'textsize.label': 'Text size',
  'textsize.normal': 'Normal',
  'textsize.large': 'Large',
  'textsize.xlarge': 'Extra large',
  'hero.eyebrow': 'Film of the month',
  'hero.watch': 'Watch for {price}',
  'hero.watchOwned': 'Watch now',
  'hero.trailer': 'Watch trailer',
  'hero.free': 'Watch free',
  'hero.empty.title': 'A new film is on its way',
  'hero.empty.body': 'We are preparing the next film of the month. Tell us what you would love to watch.',
  'story.heading': 'The story',
  'story.cast': 'Cast',
  'story.theme': 'Theme',
  'story.runtime': 'Running time',
  'story.year': 'Year',
  'story.genre': 'Genre',
  'shelf.heading': 'More films',
  'invite.heading': 'Bring a friend, watch free',
  'invite.body': 'Share your link. When a friend pays for their first film, you get {credits} free films to use within {days} days.',
  'invite.whatsapp': 'Share on WhatsApp',
  'invite.copy': 'Copy your link',
  'invite.copied': 'Link copied',
  'invite.needAccount': 'Save your films to an account to get your own invite link.',
  'invite.message': 'I am watching {film} on LumenDeo.TV. Watch it with me:',
  'suggest.heading': 'What should we show next?',
  'suggest.body': 'Suggest a film, or tell us what you thought of this one.',
  'suggest.button': 'Suggest a film',
  'suggest.title': 'Suggest a film',
  'suggest.type': 'What would you like to do?',
  'suggest.type.request': 'Request a film',
  'suggest.type.review': 'Review a film',
  'suggest.type.other': 'Something else',
  'suggest.film': 'Film title',
  'suggest.rating': 'Your rating',
  'suggest.message': 'Your message',
  'suggest.name': 'Your name (optional)',
  'suggest.email': 'Email, if you would like a reply (optional)',
  'suggest.send': 'Send',
  'suggest.thanks': 'Thank you. We read every suggestion.',
  'suggest.closed': 'Suggestions are closed for now.',
  'checkout.title': 'Watch {film}',
  'checkout.name': 'Your name',
  'checkout.phone': 'M-PESA number',
  'checkout.phoneHint': 'Safaricom number starting 07, 01 or 254',
  'checkout.pay': 'Pay {price}',
  'checkout.card': 'Pay by card',
  'checkout.credit': 'Use a free credit ({count} left)',
  'checkout.promo': 'Have a promo code?',
  'checkout.promoLabel': 'Promo code',
  'checkout.promoApply': 'Apply',
  'checkout.secure': 'Payments are handled securely by Paystack.',
  'checkout.unavailable': 'Payments are not available yet. Please check back soon.',
  'checkout.sending': 'Sending the M-PESA prompt to your phone…',
  'checkout.wait.title': 'Check your phone',
  'checkout.wait.body': 'Enter your M-PESA PIN on the prompt sent to {phone}.',
  'checkout.wait.step1': 'Unlock your phone and look for the M-PESA prompt',
  'checkout.wait.step2': 'Check the amount is {price}',
  'checkout.wait.step3': 'Enter your M-PESA PIN',
  'checkout.wait.switch': 'You can switch apps. This page keeps checking.',
  'checkout.checking': 'Checking one last time…',
  'checkout.expired.title': 'The prompt timed out',
  'checkout.expired.body': 'We did not receive a payment. Nothing was taken from your M-PESA.',
  'checkout.retry': 'Send a new prompt',
  'checkout.success.title': 'You are in',
  'checkout.success.body': 'Payment received. Enjoy the film.',
  'checkout.watchNow': 'Watch now',
  'checkout.err.phone': 'Enter a Kenyan mobile number, for example 0712 345 678.',
  'checkout.err.name': 'Please enter your name.',
  'checkout.err.cancelled': 'The payment was cancelled on your phone. You can try again.',
  'checkout.err.funds': 'There was not enough money in M-PESA. Top up, then try again.',
  'checkout.err.pin': 'The PIN was not accepted. Try again and check your PIN.',
  'checkout.err.busy': 'Your phone could not be reached. Check it is on and has signal, then try again.',
  'checkout.err.generic': 'The payment did not go through. Nothing was charged. Please try again.',
  'checkout.err.network': 'We could not reach the server. Check your connection and try again.',
  'checkout.err.rate': 'Too many attempts. Please wait a minute and try again.',
  'checkout.owned': 'You already have this film.',
  'save.title': 'Save your film to an account',
  'save.body': 'Right now your film is only available in this browser. Save it to Google or email to watch on any device and get your own invite link.',
  'save.google': 'Continue with Google',
  'save.email': 'Use email and password',
  'save.later': 'Not now',
  'consent.question': 'Can LumenDeo link what you watch to your account to improve our films?',
  'consent.detail': 'You can change this at any time on your account page. Watching never depends on it.',
  'consent.yes': 'Yes, link it',
  'consent.no': 'No, keep it private',
  'county.question': 'Which county are you watching from?',
  'county.skip': 'Skip',
  'county.outside': 'Outside Kenya',
  'account.title': 'My films',
  'account.empty': 'You have not unlocked any films yet.',
  'account.credits': 'Free credits',
  'account.invite': 'Your invite link',
  'account.privacy': 'Privacy',
  'account.export': 'Download my data',
  'account.delete': 'Delete my account',
  'watch.resume': 'Resume from {time}',
  'watch.startOver': 'Start over',
  'watch.locked': 'Unlock this film to watch it.',
  'watch.limit': 'This account is already watching on {count} devices. Stop one of them to watch here.',
  'watch.blocked': 'This account cannot watch films. Please contact us.',
  'watch.expired': 'Your access to this film has ended.',
  'watch.error': 'The film could not load. Check your connection and try again.',
  'film.unavailable': 'This film is not available right now.',
  'maintenance.title': 'We will be right back',
  'maintenance.body': 'LumenDeo.TV is being updated. Please check back shortly.',
  'footer.tagline': 'Christian faith, scriptures, saints and more.',
  'footer.copyright': '© {year} LumenDeo.TV',
  'notfound.title': 'This page has wandered off',
  'notfound.body': 'The link may be old. The film of the month is on the home page.',
  'notfound.home': 'Go to the home page',
};

export const SECTIONS = ['hero', 'story', 'shelf', 'invite', 'suggest'];
export const PAGES = ['terms', 'privacy', 'about', 'help'];
export const SEO_PAGES = ['home', 'film', 'account', 'terms', 'privacy', 'about', 'help'];
export const SOCIALS = ['whatsapp', 'facebook', 'instagram', 'youtube', 'tiktok', 'x'];

export const DEFAULTS = {
  theme: {
    default: 'light',
    light: { bg: '#F5FEFE', surface: '#FFFFFF', feature: '#01294A', text: '#01406D', textSoft: '#2C6386', light: '#FF7A0F', onLight: '#01294A', controlLine: '#2C6386', focus: '#01406D', good: '#0B6B3A', bad: '#B3261E' },
    dark: { bg: '#012C4C', surface: '#01406D', feature: '#01294A', text: '#F5FEFE', textSoft: '#B6D3DE', light: '#FF7A0F', onLight: '#01294A', controlLine: '#01B4BA', focus: '#01B4BA', good: '#5FD39A', bad: '#FF8A80' },
  },
  type: {
    headingFont: 'quicksand',
    bodyFont: 'quicksand',
    customFont: null, // { name, url } — a WOFF2 uploaded to images/fonts/
    scale: 1,
    roles: {
      title: { m: 2.75, d: 8, w: 700, lh: 0.94, ls: -0.02 },
      h1: { m: 2, d: 3.5, w: 700, lh: 1.08, ls: -0.01 },
      h2: { m: 1.5, d: 2.25, w: 700, lh: 1.15, ls: -0.005 },
      body: { m: 1.0625, d: 1.1875, w: 500, lh: 1.6, ls: 0 },
      small: { m: 0.9375, d: 0.9375, w: 600, lh: 1.45, ls: 0.005 },
      button: { m: 1.0625, d: 1.0625, w: 700, lh: 1.2, ls: 0.005 },
      menu: { m: 1, d: 1.0625, w: 600, lh: 1.2, ls: 0.005 },
    },
  },
  look: {
    radius: 14,
    spacing: 'normal',
    bubble: 'full',
    logoLight: null,
    logoDark: null,
    favicon: null,
    shareImage: null,
  },
  copy: {},
  sections: SECTIONS.map((id) => ({ id, show: true })),
  menus: {
    header: [
      { label: 'Films', href: '/#films' },
      { label: 'Earn credits', href: '/#invite' },
    ],
    footer: [
      { label: 'About', href: '/p/about' },
      { label: 'Help', href: '/p/help' },
      { label: 'Terms', href: '/p/terms' },
      { label: 'Privacy', href: '/p/privacy' },
    ],
  },
  social: { whatsapp: '', facebook: '', instagram: '', youtube: '', tiktok: '', x: '' },
  contact: { email: '', phone: '', address: '' },
  announcement: { text: '', href: '', start: null, end: null },
  pages: {
    about: { title: 'About LumenDeo.TV', body: 'LumenDeo.TV brings one carefully chosen Christian film to you each month, along with films about faith, scripture and the saints.\n\nWe are based in Kenya and built for watching on your phone, even on mobile data.' },
    help: { title: 'Help', body: '## Paying\nTap Watch, enter your M-PESA number and enter your PIN on the prompt. If the prompt does not appear, check your phone has signal and try again. Nothing is charged unless you enter your PIN.\n\n## Watching on another device\nAfter paying, save your film to a Google or email account. Then sign in with the same account on any device.\n\n## Free credits\nShare your invite link. When a friend pays for their first film, you receive free credits.' },
    terms: { title: 'Terms of use', body: 'DRAFT FOR LEGAL REVIEW\n\n## Using LumenDeo.TV\nWhen you pay for a film you can watch it for the period shown at checkout, for personal viewing only. Please do not record, copy or share the film.\n\n## Payments and refunds\nPayments are processed by Paystack. If something goes wrong with a payment, contact us and we will put it right.' },
    privacy: { title: 'Privacy notice', body: '' }, // filled from PRIVACY_DRAFT below
  },
  seo: {
    home: { title: 'LumenDeo.TV — Watch Christian Films Online in Kenya', description: 'Watch a new Christian film every month on LumenDeo.TV. Faith, scriptures, saints and more, streamed on your phone in HD. Pay easily with M-PESA or card.', image: null },
    film: { title: '{film} — LumenDeo.TV', description: '{synopsis}', image: null },
    account: { title: 'My films — LumenDeo.TV', description: 'Your films, credits and invite link.', image: null },
    terms: { title: 'Terms — LumenDeo.TV', description: 'Terms of use for LumenDeo.TV.', image: null },
    privacy: { title: 'Privacy — LumenDeo.TV', description: 'How LumenDeo.TV handles your information.', image: null },
    about: { title: 'About — LumenDeo.TV', description: 'LumenDeo.TV brings a new Christian film to your phone every month: faith, scriptures, saints and more, paid with M-PESA.', image: null },
    help: { title: 'Help — LumenDeo.TV', description: 'Help with paying by M-PESA or card and watching the film of the month on LumenDeo.TV.', image: null },
  },
  rules: {
    priceCents: 1000,
    currency: 'KES',
    creditsPerReferral: 3,
    creditExpiryDays: 30,
    accessDays: 0, // 0 = until the film leaves the site
    streamLimit: 2,
    retentionDays: 90,
    bitrateKbps: 1150, // average film bitrate, for bandwidth cost estimates (720p, ~1 GB per 2 h)
    bandwidthCentsPerGb: 1420, // CloudFront price per GB in KES cents (about USD 0.11)
    mpesa: true,
    card: true,
    credits: true,
    referrals: true,
    suggestions: true,
    signups: true,
    maintenance: false,
  },
};

export const PRIVACY_DRAFT = `DRAFT FOR REVIEW BY A KENYAN ADVOCATE. NOT YET IN FORCE.

## Who we are
LumenDeo.TV shows Christian films. We are the data controller for the information described here.

## What we collect
- When you pay: your name, M-PESA number or card payment reference, the film and the amount. We keep this as a sales record.
- If you save your films to an account: your email address.
- When you watch: which film, how far you got, your device type, browser and an estimate of your area based on your internet connection. We never use GPS and we never store your IP address.
- If you choose to tell us your county.

## Sensitive information
What you watch could reveal your religious beliefs, which the Data Protection Act, 2019 treats as sensitive personal data. So we only link what you watch to your name or account if you say yes. If you say no, your viewing is counted anonymously and cannot be traced back to you. You can change your answer at any time on your account page, and watching never depends on it.

## How long we keep it
Detailed viewing records are deleted after 90 days. We keep anonymous totals. Payment records are kept for as long as the law requires.

## Your rights
You can download all the data we hold about you, or delete your account, from your account page. You can also contact us to correct your data or to complain. You may complain to the Office of the Data Protection Commissioner.

## Who we share it with
Paystack processes payments. Our films and images are stored with Amazon Web Services and our data with Google Firebase. Pages are delivered by Cloudflare. We do not sell your data and we do not use third-party advertising or tracking.`;
DEFAULTS.pages.privacy.body = PRIVACY_DRAFT;

// ---------------- helpers ----------------
const HEX = /^#[0-9A-Fa-f]{6}$/;
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const clampNum = (v, min, max, step = 0) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return step ? Math.round(n / step) * step : n;
};
const str = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').slice(0, max) : null);

// Links allowed in menus and pages: site paths, https, mailto, tel and WhatsApp.
export function safeHref(v) {
  const s = str(v, 500);
  if (!s) return '';
  if (/^\/(?!\/)[A-Za-z0-9\-._~/#?=&%]*$/.test(s)) return s;
  if (/^https:\/\/[A-Za-z0-9.-]+(?::\d+)?(\/[^\s"'<>`]*)?$/.test(s)) return s;
  if (/^mailto:[^\s"'<>`]+$/.test(s) || /^tel:\+?[0-9 ]+$/.test(s)) return s;
  return '';
}

// Media URLs must be our public CloudFront images path or a site path.
export function safeMediaUrl(v, kind = 'images') {
  const s = str(v, 500);
  if (!s) return null;
  if (new RegExp(`^https:\\/\\/[A-Za-z0-9.-]+\\/${kind}\\/[A-Za-z0-9_\\-/.]+$`).test(s)) return s;
  if (/^\/img\/[A-Za-z0-9_\-.]+$/.test(s)) return s;
  return null;
}

// ---------------- colour contrast ----------------
function lum(hex) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
export function contrast(a, b) {
  const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}
function mix(hex, toward, t) {
  const a = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const b = [1, 3, 5].map((i) => parseInt(toward.slice(i, i + 2), 16));
  return '#' + a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, '0')).join('').toUpperCase();
}
// Nearest shade of `fg` that reaches `target` contrast against `bg`.
export function suggestShade(fg, bg, target = 4.5) {
  const towardDark = lum(bg) > 0.18;
  for (let t = 0.02; t <= 1.0001; t += 0.02) {
    const c = mix(fg, towardDark ? '#000000' : '#FFFFFF', t);
    if (contrast(c, bg) >= target) return c;
  }
  return towardDark ? '#000000' : '#FFFFFF';
}
export function contrastReport(config) {
  const out = [];
  for (const mode of ['light', 'dark']) {
    const pal = config.theme[mode];
    for (const [fg, bg, label] of CONTRAST_PAIRS) {
      const ratio = contrast(pal[fg], pal[bg]);
      out.push({ mode, fg, bg, label, ratio, ok: ratio >= 4.5, suggestion: ratio >= 4.5 ? null : suggestShade(pal[fg], pal[bg]) });
    }
  }
  return out;
}

// ---------------- validation ----------------
// Returns { value, errors }. `value` is a complete, safe config built from DEFAULTS
// with each valid input applied. Invalid inputs are reported and ignored.
export function validateSite(input) {
  const errors = [];
  const err = (path, msg) => errors.push({ path, msg });
  const v = structuredClone(DEFAULTS);
  const inp = isObj(input) ? input : {};

  // theme
  if (isObj(inp.theme)) {
    if (['light', 'dark', 'system'].includes(inp.theme.default)) v.theme.default = inp.theme.default;
    else if (inp.theme.default !== undefined) err('theme.default', 'Must be light, dark or system');
    for (const mode of ['light', 'dark']) {
      const m = inp.theme[mode];
      if (!isObj(m)) continue;
      for (const k of COLOR_TOKENS) {
        if (m[k] === undefined) continue;
        if (HEX.test(m[k])) v.theme[mode][k] = m[k].toUpperCase();
        else err(`theme.${mode}.${k}`, 'Must be a colour like #002583');
      }
    }
  }
  // type
  if (isObj(inp.type)) {
    const t = inp.type;
    for (const k of ['headingFont', 'bodyFont']) {
      if (t[k] === undefined) continue;
      if (FONTS[t[k]] || t[k] === 'custom') v.type[k] = t[k];
      else err(`type.${k}`, 'Unknown font');
    }
    if (t.customFont) {
      const url = safeMediaUrl(t.customFont.url, 'images');
      const name = str(t.customFont.name, 40);
      if (url && /\.woff2$/.test(url) && name && /^[A-Za-z0-9 \-]+$/.test(name)) v.type.customFont = { name, url };
      else err('type.customFont', 'Custom font must be a WOFF2 uploaded through the panel');
    }
    if ((v.type.headingFont === 'custom' || v.type.bodyFont === 'custom') && !v.type.customFont) {
      err('type.customFont', 'Upload a custom font first');
      if (v.type.headingFont === 'custom') v.type.headingFont = 'quicksand';
      if (v.type.bodyFont === 'custom') v.type.bodyFont = 'quicksand';
    }
    if (t.scale !== undefined) {
      const s = clampNum(t.scale, 0.8, 1.3);
      if (s === null) err('type.scale', 'Overall text size must be between 80% and 130%');
      else v.type.scale = Math.round(s * 100) / 100;
    }
    if (isObj(t.roles)) {
      for (const [role, lim] of Object.entries(TEXT_ROLES)) {
        const r = t.roles[role];
        if (!isObj(r)) continue;
        const target = v.type.roles[role];
        const checks = { m: [lim.min, lim.max], d: [lim.min, lim.max], w: [300, 900], lh: [0.8, 2.2], ls: [-0.06, 0.12] };
        for (const [k, [mn, mx]] of Object.entries(checks)) {
          if (r[k] === undefined) continue;
          const n = clampNum(r[k], mn, mx);
          if (n === null) err(`type.roles.${role}.${k}`, `Must be between ${mn} and ${mx}`);
          else target[k] = k === 'w' ? Math.round(n / 50) * 50 : Math.round(n * 1000) / 1000;
        }
      }
    }
  }
  // look
  if (isObj(inp.look)) {
    const l = inp.look;
    if (l.radius !== undefined) {
      const r = clampNum(l.radius, 8, 20, 1);
      if (r === null) err('look.radius', 'Button corners must be 8 to 20 px'); else v.look.radius = r;
    }
    if (l.spacing !== undefined) { if (['compact', 'normal', 'roomy'].includes(l.spacing)) v.look.spacing = l.spacing; else err('look.spacing', 'Invalid spacing'); }
    if (l.bubble !== undefined) { if (['full', 'gentle', 'off'].includes(l.bubble)) v.look.bubble = l.bubble; else err('look.bubble', 'Invalid bubble setting'); }
    for (const k of ['logoLight', 'logoDark', 'favicon', 'shareImage']) {
      if (l[k] === undefined || l[k] === null || l[k] === '') continue;
      const u = safeMediaUrl(l[k]);
      if (u) v.look[k] = u; else err(`look.${k}`, 'Upload the image through the panel');
    }
  }
  // copy
  if (isObj(inp.copy)) {
    for (const [k, val] of Object.entries(inp.copy)) {
      if (!(k in COPY)) continue;
      const s = str(val, 400);
      if (s === null) { err(`copy.${k}`, 'Must be text'); continue; }
      if (s.trim() && s !== COPY[k]) v.copy[k] = s;
    }
  }
  // sections
  if (Array.isArray(inp.sections)) {
    const seen = new Set();
    const list = [];
    for (const s of inp.sections) {
      if (isObj(s) && SECTIONS.includes(s.id) && !seen.has(s.id)) { seen.add(s.id); list.push({ id: s.id, show: s.show !== false }); }
    }
    for (const id of SECTIONS) if (!seen.has(id)) list.push({ id, show: true });
    // The film of the month always leads the page.
    v.sections = [list.find((s) => s.id === 'hero'), ...list.filter((s) => s.id !== 'hero')];
    v.sections[0].show = true;
  }
  // menus
  if (isObj(inp.menus)) {
    for (const k of ['header', 'footer']) {
      if (!Array.isArray(inp.menus[k])) continue;
      v.menus[k] = inp.menus[k].slice(0, 8).map((m) => ({ label: str(m?.label, 40) || '', href: safeHref(m?.href) })).filter((m) => m.label && m.href);
    }
  }
  if (isObj(inp.social)) for (const k of SOCIALS) if (inp.social[k] !== undefined) v.social[k] = safeHref(inp.social[k]);
  if (isObj(inp.contact)) {
    const c = inp.contact;
    if (c.email !== undefined) { const e = str(c.email, 120); v.contact.email = e && /^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i.test(e) ? e : ''; }
    if (c.phone !== undefined) { const p = str(c.phone, 30); v.contact.phone = p && /^\+?[0-9 ]{7,20}$/.test(p) ? p : ''; }
    if (c.address !== undefined) v.contact.address = str(c.address, 200) || '';
  }
  if (isObj(inp.announcement)) {
    const a = inp.announcement;
    v.announcement = {
      text: str(a.text, 200) || '',
      href: safeHref(a.href),
      start: typeof a.start === 'string' && !Number.isNaN(Date.parse(a.start)) ? new Date(a.start).toISOString() : null,
      end: typeof a.end === 'string' && !Number.isNaN(Date.parse(a.end)) ? new Date(a.end).toISOString() : null,
    };
  }
  if (isObj(inp.pages)) {
    for (const k of PAGES) {
      const p = inp.pages[k];
      if (!isObj(p)) continue;
      v.pages[k] = { title: str(p.title, 120) || v.pages[k].title, body: str(p.body, 30000) ?? v.pages[k].body };
    }
  }
  if (isObj(inp.seo)) {
    for (const k of SEO_PAGES) {
      const p = inp.seo[k];
      if (!isObj(p)) continue;
      v.seo[k] = { title: str(p.title, 120) || v.seo[k].title, description: str(p.description, 300) || v.seo[k].description, image: safeMediaUrl(p.image) };
    }
  }
  if (isObj(inp.rules)) {
    const r = inp.rules;
    const nums = { priceCents: [0, 10000000], creditsPerReferral: [0, 20], creditExpiryDays: [1, 365], accessDays: [0, 365], streamLimit: [1, 10], retentionDays: [30, 180], bitrateKbps: [200, 20000], bandwidthCentsPerGb: [0, 100000] };
    for (const [k, [mn, mx]] of Object.entries(nums)) {
      if (r[k] === undefined) continue;
      const n = clampNum(r[k], mn, mx, 1);
      if (n === null) err(`rules.${k}`, `Must be a whole number from ${mn} to ${mx}`); else v.rules[k] = n;
    }
    for (const k of ['mpesa', 'card', 'credits', 'referrals', 'suggestions', 'signups', 'maintenance']) if (r[k] !== undefined) v.rules[k] = !!r[k];
  }
  return { value: v, errors };
}

// Errors that block publishing (contrast under 4.5:1).
export function publishBlockers(config) {
  return contrastReport(config).filter((c) => !c.ok);
}

// ---------------- copy ----------------
export function copyText(config, key, vars = {}) {
  const raw = (config?.copy && config.copy[key]) || COPY[key] || key;
  return raw.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? `{${k}}`));
}

export function formatPrice(cents, currency = 'KES') {
  const v = cents / 100;
  return `${currency} ${Number.isInteger(v) ? v.toLocaleString('en-KE') : v.toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// ---------------- CSS from config ----------------
const SPACING = { compact: 0.82, normal: 1, roomy: 1.22 };

function fontStack(cfg, key) {
  const id = cfg.type[key];
  if (id === 'custom' && cfg.type.customFont) return `"${cfg.type.customFont.name}", "Quicksand fallback", system-ui, sans-serif`;
  const f = FONTS[id] || FONTS.quicksand;
  return `"${f.label}", "${f.label} fallback", ${f.serif ? 'Georgia, serif' : 'system-ui, sans-serif'}`;
}

// Only fonts in use are declared, so only they are downloaded.
export function fontFaces(cfg) {
  const used = new Set([cfg.type.headingFont, cfg.type.bodyFont]);
  let css = '';
  for (const id of used) {
    if (id === 'quicksand') continue; // declared in tokens.css
    if (id === 'custom' && cfg.type.customFont) {
      css += `@font-face{font-family:"${cfg.type.customFont.name}";src:url("${cfg.type.customFont.url}") format("woff2");font-weight:100 900;font-display:swap}`;
      continue;
    }
    const f = FONTS[id];
    if (!f) continue;
    const fb = f.fallback;
    css += `@font-face{font-family:"${f.label}";src:url("/fonts/${f.file}") format("woff2");font-weight:${f.weights};font-display:swap}`;
    css += `@font-face{font-family:"${f.label} fallback";src:local("${f.serif ? 'Georgia' : 'Arial'}");size-adjust:${fb.sizeAdjust}%;ascent-override:${fb.ascent}%;descent-override:${fb.descent}%;line-gap-override:${fb.lineGap}%}`;
  }
  return css;
}

export function preloadFonts(cfg) {
  const ids = new Set([cfg.type.headingFont, cfg.type.bodyFont]);
  return [...ids].map((id) => (id === 'custom' ? cfg.type.customFont?.url : FONTS[id] && `/fonts/${FONTS[id].file}`)).filter(Boolean);
}

export function themeCss(cfg) {
  const vars = (pal) => COLOR_TOKENS.map((k) => `--${CSS_NAME[k]}:${pal[k]}`).join(';');
  const roles = Object.entries(cfg.type.roles).map(([r, x]) => `--${r}-m:${x.m};--${r}-d:${x.d};--${r}-w:${x.w};--${r}-lh:${x.lh};--${r}-ls:${x.ls}em`).join(';');
  let css = fontFaces(cfg);
  css += `:root{${vars(cfg.theme.light)};--font-heading:${fontStack(cfg, 'headingFont')};--font-body:${fontStack(cfg, 'bodyFont')};--text-scale:${cfg.type.scale};${roles};--radius-btn:${cfg.look.radius}px;--space-k:${SPACING[cfg.look.spacing]}}`;
  css += `[data-theme="dark"]{${vars(cfg.theme.dark)}}`;
  return css;
}

// Activity window for the announcement bar.
export function announcementActive(cfg, now = Date.now()) {
  const a = cfg.announcement;
  if (!a || !a.text) return false;
  if (a.start && Date.parse(a.start) > now) return false;
  if (a.end && Date.parse(a.end) < now) return false;
  return true;
}
