// Site editor: typography, look, content, pages, menus, SEO and business rules.
// Everything edits a draft with a live preview (phone, tablet, desktop; light and dark).
// Publish makes it live within a minute; every publish is a version that can be restored.
// Values are validated by the same schema the Worker uses; no raw CSS or HTML is accepted.
import { adm, esc, icon, dt, ago, errorBox, loading, confirmDialog, act, toast, busy } from './ui.js';
import { FONTS, TEXT_ROLES, COLOR_TOKENS, COPY, SECTIONS, PAGES, SEO_PAGES, SOCIALS, contrastReport, publishBlockers } from '/js/site-schema.js';
import { uploadAsset } from './upload.js';

const TABS = [['type', 'Typography'], ['look', 'Colours and look'], ['content', 'Words'], ['layout', 'Sections and menus'], ['pages', 'Pages'], ['seo', 'Sharing and search'], ['rules', 'Business rules'], ['versions', 'Versions']];
const TOKEN_LABEL = { bg: 'Page background', surface: 'Panels and forms', feature: 'Solid brand sections', text: 'Text', textSoft: 'Secondary text', light: 'The disc and primary buttons', onLight: 'Text on mustard', controlLine: 'Input borders', focus: 'Focus ring', good: 'Success', bad: 'Error' };
const ROLE_PROPS = [['m', 'Size on phones', 'rem'], ['d', 'Size on desktop', 'rem'], ['w', 'Weight', ''], ['lh', 'Line height', ''], ['ls', 'Letter spacing', 'em']];
const get = (o, path) => path.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
const set = (o, path, v) => { const ks = path.split('.'); const last = ks.pop(); ks.reduce((a, k) => (a[k] ??= {}), o)[last] = v; };

export async function render({ main, params }) {
  const tab = TABS.some(([k]) => k === params[0]) ? params[0] : 'type';
  loading(main);
  let data;
  try { data = await adm('/site'); } catch (e) { main.innerHTML = errorBox(e); return; }
  const draft = data.draft;
  const D = data.defaults;
  const view = JSON.parse(sessionStorage.getItem('ld-prev') || '{"page":"home","device":"phone","theme":"light"}');

  main.innerHTML = `<nav class="tabs" aria-label="Site editor sections">${TABS.map(([k, l]) => `<a href="#/site/${k}"${k === tab ? ' aria-current="page"' : ''}>${l}</a>`).join('')}</nav>
    <div class="actions"><span class="small soft" data-saved>${data.draftSavedAt ? `Draft saved ${ago(data.draftSavedAt)}` : 'No changes yet'} · Live version published ${data.publishedAt ? ago(data.publishedAt) : 'never'}</span><span class="spacer"></span>
      <button class="btn btn--quiet btn--small" type="button" data-discard>Discard draft</button><button class="btn btn--small" type="button" data-publish>${icon('upload')}Publish</button></div>
    <div data-blockers></div>
    <div class="editor"><div class="grid" data-pane></div>
      <aside class="editor-preview panel" aria-label="Preview"><header><h2>Preview</h2><div class="actions">
        <select class="select" data-pv="page" aria-label="Page" style="width:auto;min-height:40px">${[['home', 'Home'], ['film', 'Film page'], ['account', 'My films'], ['privacy', 'Privacy'], ['about', 'About'], ['help', 'Help'], ['terms', 'Terms'], ['notfound', 'Not found']].map(([k, l]) => `<option value="${k}"${view.page === k ? ' selected' : ''}>${l}</option>`).join('')}</select>
        <div class="seg" role="group" aria-label="Device">${['phone', 'tablet', 'desktop'].map((d) => `<button type="button" data-dev="${d}" aria-pressed="${view.device === d}">${d[0].toUpperCase() + d.slice(1)}</button>`).join('')}</div>
        <div class="seg" role="group" aria-label="Theme">${['light', 'dark'].map((t) => `<button type="button" data-th="${t}" aria-pressed="${view.theme === t}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div></div></header>
        <div class="preview-frame-wrap" data-wrap><iframe class="preview-frame" title="Site preview" sandbox="allow-same-origin" data-frame></iframe></div>
        <p class="small soft">The preview shows the draft. Visitors see it after you publish (within a minute).</p></aside></div>`;
  const pane = main.querySelector('[data-pane]');
  const frame = main.querySelector('[data-frame]');
  const wrap = main.querySelector('[data-wrap]');

  // ---------- preview ----------
  let pvTimer, pvSeq = 0;
  const WIDTH = { phone: 375, tablet: 768, desktop: 1280 };
  async function preview() {
    const seq = ++pvSeq;
    try {
      const { loadFirebase } = await import('/js/firebase.js');
      const fb = await loadFirebase();
      const token = fb.auth.currentUser ? await fb.auth.currentUser.getIdToken() : 'mock';
      const res = await fetch('/api/admin/site/preview', { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ config: draft, page: view.page, theme: view.theme }) });
      if (seq !== pvSeq) return;
      frame.srcdoc = await res.text();
    } catch { /* keep the last preview */ }
    const w = WIDTH[view.device];
    const avail = wrap.clientWidth - 24;
    const scale = Math.min(1, avail / w);
    frame.style.width = `${w}px`;
    frame.style.height = `${Math.round(Math.min(900, view.device === 'phone' ? 740 : 820))}px`;
    frame.style.transform = `scale(${scale})`;
    wrap.style.height = `${Math.round(Number.parseInt(frame.style.height, 10) * scale) + 24}px`;
  }
  const schedulePreview = () => { clearTimeout(pvTimer); pvTimer = setTimeout(preview, 350); };
  main.querySelector('[data-pv="page"]').addEventListener('change', (e) => { view.page = e.target.value; sessionStorage.setItem('ld-prev', JSON.stringify(view)); preview(); });
  main.querySelectorAll('[data-dev]').forEach((b) => b.addEventListener('click', () => { view.device = b.dataset.dev; main.querySelectorAll('[data-dev]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); sessionStorage.setItem('ld-prev', JSON.stringify(view)); preview(); }));
  main.querySelectorAll('[data-th]').forEach((b) => b.addEventListener('click', () => { view.theme = b.dataset.th; main.querySelectorAll('[data-th]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); sessionStorage.setItem('ld-prev', JSON.stringify(view)); preview(); }));

  // ---------- saving the draft ----------
  let saveTimer;
  const saved = main.querySelector('[data-saved]');
  function changed() {
    schedulePreview();
    drawBlockers();
    clearTimeout(saveTimer);
    saved.textContent = 'Saving draft…';
    saveTimer = setTimeout(async () => {
      try {
        const r = await adm('/site/draft', { method: 'PUT', body: { config: draft } });
        saved.textContent = r.errors.length ? `Draft saved, but ${r.errors.length} value${r.errors.length === 1 ? ' was' : 's were'} not accepted: ${r.errors.map((x) => x.msg).join('; ')}` : 'Draft saved just now';
      } catch (e) { saved.textContent = `Could not save the draft: ${e.message}`; }
    }, 700);
  }
  function drawBlockers() {
    const b = publishBlockers(draft);
    main.querySelector('[data-blockers]').innerHTML = b.length ? `<div class="notice notice--bad blocker" role="alert">${icon('alert')}<div><strong>Publishing is blocked: some text would be hard to read.</strong>
      <ul>${b.map((x) => `<li>${esc(x.label)} in ${x.mode} mode: ${x.ratio.toFixed(2)}:1 (needs 4.5:1). <button class="linkish" type="button" data-fix="${x.mode}.${x.fg}" data-to="${x.suggestion}">Use ${x.suggestion}</button></li>`).join('')}</ul></div></div>` : '';
    main.querySelectorAll('[data-fix]').forEach((btn) => btn.addEventListener('click', () => { const [mode, k] = btn.dataset.fix.split('.'); draft.theme[mode][k] = btn.dataset.to; if (tab === 'look') drawPane(); changed(); }));
  }
  main.querySelector('[data-publish]').addEventListener('click', async (e) => {
    if (publishBlockers(draft).length) { toast('Fix the highlighted colours first.'); return; }
    const ok = await confirmDialog({ title: 'Publish the draft?', body: '<p>Everyone sees the new version within a minute. The current live version is kept and can be restored from Versions.</p>', confirm: 'Publish', fields: '<div class="field"><label for="pb-note">Note (what changed)</label><input class="input" id="pb-note" name="note" maxlength="200"></div>' });
    if (!ok) return;
    clearTimeout(saveTimer);
    await adm('/site/draft', { method: 'PUT', body: { config: draft } });
    await act(e.currentTarget, () => adm('/site/publish', { method: 'POST', body: { note: ok.note } }), 'Published. Live within a minute.');
    render({ main, params });
  });
  main.querySelector('[data-discard]').addEventListener('click', async () => {
    const ok = await confirmDialog({ title: 'Discard the draft?', body: '<p>The draft goes back to the version that is live now. Nothing on the live site changes.</p>', confirm: 'Discard draft', danger: true });
    if (!ok) return;
    await adm('/site/draft', { method: 'PUT', body: { config: data.published } });
    render({ main, params });
  });

  // ---------- controls ----------
  const range = (path, label, min, max, step, unit = '', fmt = (v) => v) => {
    const v = get(draft, path), def = get(D, path);
    return `<div class="field" data-range="${path}"><label for="r-${path}">${esc(label)}</label><div class="range-row">
      <input type="range" id="r-${path}" min="${min}" max="${max}" step="${step}" value="${v}" aria-describedby="h-${path}">
      <input class="input num" type="number" min="${min}" max="${max}" step="${step}" value="${v}" aria-label="${esc(label)} value">
      <button class="reset-btn" type="button" data-reset="${def}">Reset</button></div><span class="hint" id="h-${path}">${unit ? `${esc(fmt(v))} ${unit}` : ''} Default ${def}${unit ? ` ${unit}` : ''}.</span></div>`;
  };
  const wireRanges = () => pane.querySelectorAll('[data-range]').forEach((box) => {
    const path = box.dataset.range;
    const [slider, numBox] = box.querySelectorAll('input');
    const apply = (v) => { const n = Number(v); if (!Number.isFinite(n)) return; slider.value = n; numBox.value = n; set(draft, path, n); changed(); };
    slider.addEventListener('input', () => apply(slider.value));
    numBox.addEventListener('change', () => apply(numBox.value));
    box.querySelector('[data-reset]').addEventListener('click', (e) => apply(e.currentTarget.dataset.reset));
  });
  const select = (path, label, options, hint = '') => `<div class="field"><label for="s-${path}">${esc(label)}</label><select class="select" id="s-${path}" data-sel="${path}">${options.map(([v, l]) => `<option value="${esc(v)}"${String(get(draft, path)) === String(v) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>${hint ? `<span class="hint">${esc(hint)}</span>` : ''}</div>`;
  const text = (path, label, { area = false, max = 400, hint = '', placeholder = '' } = {}) => {
    const v = get(draft, path) ?? '';
    return `<div class="field"><label for="t-${path}">${esc(label)}</label>${area ? `<textarea class="textarea" id="t-${path}" data-txt="${path}" maxlength="${max}" rows="${max > 2000 ? 14 : 3}" placeholder="${esc(placeholder)}">${esc(v)}</textarea>` : `<input class="input" id="t-${path}" data-txt="${path}" maxlength="${max}" value="${esc(v)}" placeholder="${esc(placeholder)}">`}${hint ? `<span class="hint">${esc(hint)}</span>` : ''}</div>`;
  };
  const toggle = (path, label, hint) => `<label class="toggle"><span><strong>${esc(label)}</strong>${hint ? `<br><span class="small soft">${esc(hint)}</span>` : ''}</span><input type="checkbox" data-tog="${path}" ${get(draft, path) ? 'checked' : ''}></label>`;
  const upload = (path, label, purpose, accept) => `<div class="field"><span class="label">${esc(label)}</span><div class="actions">${get(draft, path) ? `<img src="${esc(get(draft, path))}" alt="" style="height:44px;max-width:8rem;object-fit:contain;background:var(--wash);border-radius:8px">` : '<span class="soft small">Default</span>'}
    <label class="btn btn--quiet btn--small">${icon('upload')}Upload<input type="file" accept="${accept}" hidden data-upl="${path}" data-purpose="${purpose}"></label>${get(draft, path) ? `<button class="reset-btn" type="button" data-clear="${path}">Use default</button>` : ''}</div></div>`;
  const wireCommon = () => {
    wireRanges();
    pane.querySelectorAll('[data-sel]').forEach((s) => s.addEventListener('change', () => { const v = s.value; set(draft, s.dataset.sel, /^\d+$/.test(v) && s.dataset.num ? Number(v) : v); changed(); if (s.dataset.redraw) drawPane(); }));
    pane.querySelectorAll('[data-txt]').forEach((t) => t.addEventListener('input', () => { set(draft, t.dataset.txt, t.value); changed(); }));
    pane.querySelectorAll('[data-tog]').forEach((t) => t.addEventListener('change', () => { set(draft, t.dataset.tog, t.checked); changed(); }));
    pane.querySelectorAll('[data-upl]').forEach((i) => i.addEventListener('change', async () => {
      const lbl = i.closest('label');
      busy(lbl, true);
      try { set(draft, i.dataset.upl, await uploadAsset(i.files[0], i.dataset.purpose)); changed(); drawPane(); } catch (e) { toast(e.message); busy(lbl, false); }
    }));
    pane.querySelectorAll('[data-clear]').forEach((b) => b.addEventListener('click', () => { set(draft, b.dataset.clear, null); changed(); drawPane(); }));
  };

  function drawPane() {
    if (tab === 'type') {
      const fonts = Object.entries(FONTS).map(([k, f]) => [k, f.label]).concat(draft.type.customFont ? [['custom', `${draft.type.customFont.name} (uploaded)`]] : []);
      pane.innerHTML = `<section class="panel"><h2>Fonts</h2>
        ${select('type.headingFont', 'Headings and film titles', fonts)}${select('type.bodyFont', 'Body text, buttons and menus', fonts, 'Only the fonts in use are downloaded by visitors.')}
        <div class="field"><span class="label">Custom font</span><div class="actions">${draft.type.customFont ? `<span>${esc(draft.type.customFont.name)}</span>` : '<span class="soft small">None</span>'}
          <input class="input" data-fontname placeholder="Font name" maxlength="40" style="width:12rem" value="${esc(draft.type.customFont?.name || '')}"><label class="btn btn--quiet btn--small">${icon('upload')}Upload WOFF2<input type="file" accept=".woff2" hidden data-font></label></div>
          <span class="hint">A single variable WOFF2 file with a Latin character set works best. Check you have a licence to use it on the web.</span></div>
        ${range('type.scale', 'Overall text size for the whole site', 0.8, 1.3, 0.01, '×')}</section>
        ${Object.entries(TEXT_ROLES).map(([role, lim]) => `<section class="panel"><h2>${esc(lim.label)}</h2>${ROLE_PROPS.map(([k, l, u]) => {
          const [mn, mx, st] = k === 'm' || k === 'd' ? [lim.min, lim.max, 0.0625] : k === 'w' ? [300, 900, 50] : k === 'lh' ? [0.8, 2.2, 0.01] : [-0.06, 0.12, 0.005];
          return range(`type.roles.${role}.${k}`, l, mn, mx, st, u === 'rem' ? 'rem (× 16 px)' : u);
        }).join('')}</section>`).join('')}`;
      wireCommon();
      pane.querySelector('[data-font]').addEventListener('change', async (e) => {
        const name = pane.querySelector('[data-fontname]').value.trim();
        if (!/^[A-Za-z0-9 \-]{2,40}$/.test(name)) { toast('Give the font a name first (letters, numbers, spaces).'); return; }
        try { const url = await uploadAsset(e.target.files[0], 'font'); draft.type.customFont = { name, url }; changed(); drawPane(); toast('Font uploaded. Choose it in the lists above.'); } catch (err) { toast(err.message); }
      });
    }
    if (tab === 'look') {
      const rep = contrastReport(draft);
      const ratio = (mode, k) => rep.filter((r) => r.mode === mode && r.fg === k);
      pane.innerHTML = `${['light', 'dark'].map((mode) => `<section class="panel"><h2>${mode === 'light' ? 'Light' : 'Dark'} colours</h2>
        ${COLOR_TOKENS.map((k) => `<div class="field"><label for="c-${mode}-${k}">${esc(TOKEN_LABEL[k])}</label><div class="color-row">
          <input type="color" id="c-${mode}-${k}" value="${draft.theme[mode][k]}" data-color="${mode}.${k}" aria-label="${esc(TOKEN_LABEL[k])} picker">
          <input class="input mono" value="${draft.theme[mode][k]}" maxlength="7" data-hex="${mode}.${k}" aria-label="${esc(TOKEN_LABEL[k])} hex">
          <button class="reset-btn" type="button" data-creset="${mode}.${k}">Reset</button></div>
          ${ratio(mode, k).map((r) => `<span class="contrast ${r.ok ? '' : 'field-error'}">${icon(r.ok ? 'check' : 'alert')}${esc(r.label)}: ${r.ratio.toFixed(1)}:1${r.ok ? '' : ` (needs 4.5:1, try ${r.suggestion})`}</span>`).join('')}</div>`).join('')}</section>`).join('')}
        <section class="panel"><h2>Look</h2>
          ${select('theme.default', 'Theme for first-time visitors', [['light', 'Light'], ['dark', 'Dark'], ['system', 'Match their device']])}
          ${range('look.radius', 'Button corners', 8, 20, 1, 'px')}
          ${select('look.spacing', 'Spacing', [['compact', 'Compact'], ['normal', 'Normal'], ['roomy', 'Roomy']])}
          ${select('look.bubble', 'Button bubble animation', [['full', 'Full'], ['gentle', 'Gentle'], ['off', 'Off']])}
          ${upload('look.logoLight', 'Logo on light backgrounds', 'logo', '.svg,.png,.webp')}${upload('look.logoDark', 'Logo on dark backgrounds', 'logo', '.svg,.png,.webp')}
          ${upload('look.favicon', 'Browser tab icon', 'favicon', '.svg,.png')}${upload('look.shareImage', 'Share image (WhatsApp, Facebook)', 'share', 'image/*')}</section>`;
      wireCommon();
      const setColor = (path, v) => { const [m, k] = path.split('.'); if (!/^#[0-9A-Fa-f]{6}$/.test(v)) return; draft.theme[m][k] = v.toUpperCase(); changed(); };
      pane.querySelectorAll('[data-color]').forEach((i) => i.addEventListener('change', () => { setColor(i.dataset.color, i.value); drawPane(); }));
      pane.querySelectorAll('[data-hex]').forEach((i) => i.addEventListener('change', () => { setColor(i.dataset.hex, i.value.trim()); drawPane(); }));
      pane.querySelectorAll('[data-creset]').forEach((b) => b.addEventListener('click', () => { const [m, k] = b.dataset.creset.split('.'); draft.theme[m][k] = D.theme[m][k]; changed(); drawPane(); }));
    }
    if (tab === 'content') {
      const groups = {};
      for (const k of Object.keys(COPY)) (groups[k.split('.')[0]] ||= []).push(k);
      const NAMES = { nav: 'Menu', menu: 'Menu', theme: 'Theme switch', textsize: 'Text size', hero: 'Film of the month', story: 'The story', shelf: 'More films', invite: 'Invite a friend', suggest: 'Suggest a film', checkout: 'Checkout', save: 'Save to an account', consent: 'Privacy question', county: 'County question', account: 'My films page', watch: 'Player', film: 'Film page', maintenance: 'Maintenance', footer: 'Footer', notfound: 'Page not found' };
      pane.innerHTML = `<section class="panel"><h2>Every public word</h2><input class="input" type="search" placeholder="Find text…" data-find aria-label="Find text">
        <p class="small soft">Words in curly brackets, like {price} or {film}, are filled in automatically. Keep them.</p></section>
        ${Object.entries(groups).map(([g, keys]) => `<section class="panel" data-group><h2>${esc(NAMES[g] || g)}</h2>${keys.map((k) => `<div class="field" data-key="${k}"><label for="cp-${k}">${esc(COPY[k])}</label>
          <textarea class="textarea" id="cp-${k}" rows="${COPY[k].length > 90 ? 3 : 1}" maxlength="400" data-copy="${k}" placeholder="${esc(COPY[k])}" style="min-height:52px">${esc(draft.copy[k] || '')}</textarea>
          <span class="hint">${draft.copy[k] ? `Default: ${esc(COPY[k])} · <button class="reset-btn" type="button" data-creset="${k}">Reset to default</button>` : 'Using the default. Type to change it.'}</span></div>`).join('')}</section>`).join('')}`;
      pane.querySelectorAll('[data-copy]').forEach((t) => t.addEventListener('input', () => { if (t.value.trim()) draft.copy[t.dataset.copy] = t.value; else delete draft.copy[t.dataset.copy]; changed(); }));
      pane.querySelectorAll('[data-creset]').forEach((b) => b.addEventListener('click', () => { delete draft.copy[b.dataset.creset]; changed(); drawPane(); }));
      pane.querySelector('[data-find]').addEventListener('input', (e) => {
        const q = e.target.value.toLowerCase();
        pane.querySelectorAll('[data-key]').forEach((f) => { f.hidden = q && !(`${COPY[f.dataset.key]} ${draft.copy[f.dataset.key] || ''}`.toLowerCase().includes(q)); });
        pane.querySelectorAll('[data-group]').forEach((g) => { g.hidden = ![...g.querySelectorAll('[data-key]')].some((f) => !f.hidden); });
      });
    }
    if (tab === 'layout') {
      const SNAME = { hero: 'Film of the month (always first)', story: 'The story', shelf: 'More films', invite: 'Invite a friend', suggest: 'Suggest a film' };
      const linkRows = (k) => draft.menus[k].map((m, i) => `<div class="form-grid form-grid--2" data-link="${k}.${i}" style="align-items:end"><div class="field"><label>Label</label><input class="input" data-l="label" value="${esc(m.label)}" maxlength="40"></div>
        <div class="field"><label>Link</label><div class="copy-field"><input class="input" data-l="href" value="${esc(m.href)}" placeholder="/p/about or https://…"><button class="btn btn--quiet btn--small btn--icon" type="button" data-del aria-label="Remove link">${icon('trash')}</button></div></div></div>`).join('');
      pane.innerHTML = `<section class="panel"><h2>Home page sections</h2><ol style="list-style:none;padding:0;margin:0" data-sections>${draft.sections.map((s, i) => `<li class="film-row" style="grid-template-columns:1fr auto" data-i="${i}">
          <label class="choice"><input type="checkbox" ${s.show ? 'checked' : ''} ${s.id === 'hero' ? 'disabled' : ''} data-show><span>${esc(SNAME[s.id])}</span></label>
          <span class="actions">${s.id === 'hero' ? '' : `<button class="drag-handle" type="button" data-mv="-1" aria-label="Move up" ${i <= 1 ? 'disabled' : ''}>▲</button><button class="drag-handle" type="button" data-mv="1" aria-label="Move down" ${i === draft.sections.length - 1 ? 'disabled' : ''}>▼</button>`}</span></li>`).join('')}</ol>
          <p class="small soft">"More films" hides itself when only one film is published.</p></section>
        ${['header', 'footer'].map((k) => `<section class="panel"><header><h2>${k === 'header' ? 'Top menu' : 'Footer links'}</h2><button class="btn btn--quiet btn--small" type="button" data-add="${k}">${icon('plus')}Add link</button></header>${linkRows(k)}</section>`).join('')}
        <section class="panel"><h2>Social links</h2>${SOCIALS.map((s) => text(`social.${s}`, s === 'x' ? 'X' : s[0].toUpperCase() + s.slice(1), { max: 300, placeholder: 'https://…' })).join('')}</section>
        <section class="panel"><h2>Contact details</h2>${text('contact.email', 'Email', { max: 120 })}${text('contact.phone', 'Phone', { max: 30, placeholder: '+254 7…' })}${text('contact.address', 'Address', { max: 200 })}</section>
        <section class="panel"><h2>Announcement bar</h2>${text('announcement.text', 'Message', { max: 200, hint: 'Leave empty for no bar.' })}${text('announcement.href', 'Link (optional)', { max: 300 })}
          <div class="form-grid form-grid--2"><div class="field"><label for="an-s">Starts (Nairobi time)</label><input class="input" type="datetime-local" id="an-s" data-dt="announcement.start" value="${draft.announcement.start ? new Date(Date.parse(draft.announcement.start) + 3 * 3600e3).toISOString().slice(0, 16) : ''}"></div>
          <div class="field"><label for="an-e">Ends (Nairobi time)</label><input class="input" type="datetime-local" id="an-e" data-dt="announcement.end" value="${draft.announcement.end ? new Date(Date.parse(draft.announcement.end) + 3 * 3600e3).toISOString().slice(0, 16) : ''}"></div></div></section>`;
      wireCommon();
      pane.querySelectorAll('[data-dt]').forEach((i) => i.addEventListener('change', () => { set(draft, i.dataset.dt, i.value ? new Date(Date.parse(`${i.value}:00+03:00`)).toISOString() : null); changed(); }));
      const secs = pane.querySelector('[data-sections]');
      secs.addEventListener('change', (e) => { const li = e.target.closest('li'); draft.sections[li.dataset.i].show = e.target.checked; changed(); });
      secs.addEventListener('click', (e) => {
        const b = e.target.closest('[data-mv]');
        if (!b) return;
        const i = Number(b.closest('li').dataset.i), j = i + Number(b.dataset.mv);
        if (j < 1 || j >= draft.sections.length) return;
        [draft.sections[i], draft.sections[j]] = [draft.sections[j], draft.sections[i]];
        changed();
        drawPane();
      });
      pane.querySelectorAll('[data-link]').forEach((row) => {
        const [k, i] = row.dataset.link.split('.');
        row.querySelectorAll('[data-l]').forEach((inp) => inp.addEventListener('input', () => { draft.menus[k][i][inp.dataset.l] = inp.value; changed(); }));
        row.querySelector('[data-del]').addEventListener('click', () => { draft.menus[k].splice(i, 1); changed(); drawPane(); });
      });
      pane.querySelectorAll('[data-add]').forEach((b) => b.addEventListener('click', () => { if (draft.menus[b.dataset.add].length >= 8) return toast('Up to 8 links.'); draft.menus[b.dataset.add].push({ label: 'New link', href: '/' }); changed(); drawPane(); }));
    }
    if (tab === 'pages') {
      pane.innerHTML = `<section class="panel"><h2>How to format pages</h2><p class="small">Start a line with <span class="mono">## </span> for a heading and <span class="mono">- </span> for a list item. Leave a blank line between paragraphs. Links: <span class="mono">[label](https://…)</span>. Bold: <span class="mono">**words**</span>. Nothing else is interpreted, so pasted code or HTML shows as plain text.</p></section>
        ${PAGES.map((k) => `<section class="panel"><header><h2>${esc(draft.pages[k].title)}</h2><a class="btn btn--quiet btn--small" href="/p/${k}" target="_blank" rel="noopener">${icon('external')}Live page</a></header>
          ${k === 'privacy' || k === 'terms' ? `<p class="draft-flag">${icon('alert')}Draft for review by a Kenyan advocate before relying on it</p>` : ''}
          ${text(`pages.${k}.title`, 'Title', { max: 120 })}${text(`pages.${k}.body`, 'Text', { area: true, max: 30000 })}</section>`).join('')}`;
      wireCommon();
    }
    if (tab === 'seo') {
      const PN = { home: 'Home', film: 'Film pages', account: 'My films', terms: 'Terms', privacy: 'Privacy', about: 'About', help: 'Help' };
      pane.innerHTML = `<section class="panel"><p class="small">Titles and descriptions appear in search results and when links are shared on WhatsApp. On film pages, <span class="mono">{film}</span> and <span class="mono">{synopsis}</span> are filled in.</p></section>
        ${SEO_PAGES.map((k) => `<section class="panel"><h2>${PN[k]}</h2>${text(`seo.${k}.title`, 'Title', { max: 120 })}${text(`seo.${k}.description`, 'Description', { area: true, max: 300 })}${upload(`seo.${k}.image`, 'Share image', 'share', 'image/*')}</section>`).join('')}`;
      wireCommon();
    }
    if (tab === 'rules') {
      const r = draft.rules;
      pane.innerHTML = `<section class="panel"><h2>Prices and access</h2>
        <div class="field"><label for="ru-price">Default price (KES)</label><input class="input num" id="ru-price" type="number" min="0" step="1" value="${r.priceCents / 100}" data-cents="rules.priceCents"><span class="hint">Used for films without their own price.</span></div>
        ${range('rules.accessDays', 'Access lasts after buying (days; 0 = until the film leaves the site)', 0, 365, 1, 'days')}
        ${range('rules.streamLimit', 'Devices watching at the same time per account', 1, 10, 1)}</section>
      <section class="panel"><h2>Referrals and credits</h2>${range('rules.creditsPerReferral', 'Credits for each friend who pays for the first time', 0, 20, 1)}${range('rules.creditExpiryDays', 'Credits expire after', 1, 365, 1, 'days')}</section>
      <section class="panel"><h2>Switches</h2>${toggle('rules.mpesa', 'M-PESA payments')}${toggle('rules.card', 'Card payments')}${toggle('rules.credits', 'Free credits can be used')}${toggle('rules.referrals', 'Invite links and referral credits')}${toggle('rules.suggestions', 'Film suggestions')}${toggle('rules.signups', 'New viewers can sign up', 'Turn off to stop new accounts while keeping existing viewers.')}
        ${toggle('rules.maintenance', 'Maintenance mode', 'Visitors see a "we will be right back" page. Signed-in staff can still see the site.')}</section>
      <section class="panel"><h2>Data and costs</h2>${range('rules.retentionDays', 'Keep detailed viewing records for', 30, 180, 1, 'days')}
        <p class="small soft">After this, individual viewing sessions are deleted. Anonymous totals are kept.</p>
        ${range('rules.bitrateKbps', 'Average film bitrate (for bandwidth estimates)', 200, 20000, 50, 'kbps')}
        <div class="field"><label for="ru-bw">Bandwidth price per GB (KES)</label><input class="input num" id="ru-bw" type="number" min="0" step="0.01" value="${r.bandwidthCentsPerGb / 100}" data-cents="rules.bandwidthCentsPerGb"></div></section>`;
      wireCommon();
      pane.querySelectorAll('[data-cents]').forEach((i) => i.addEventListener('change', () => { set(draft, i.dataset.cents, Math.round(Number(i.value) * 100)); changed(); }));
    }
    if (tab === 'versions') {
      pane.innerHTML = `<section class="panel"><h2>Published versions</h2>${data.versions.length ? `<div class="feed">${data.versions.map((v, i) => `<div><span><strong>${i === 0 ? 'Live now' : dt(v.at)}</strong> ${i === 0 ? `<span class="badge badge--good">${icon('check')}Live</span>` : ''}</span>
        ${i === 0 ? '<span></span>' : `<button class="btn btn--quiet btn--small" type="button" data-restore="${esc(v.id)}">Restore</button>`}<span class="soft">${esc(v.by || '')} · ${dt(v.at)}${v.note ? ` · ${esc(v.note)}` : ''}</span></div>`).join('')}</div>` : '<p class="soft">Nothing has been published yet. The site uses the built-in defaults.</p>'}</section>`;
      pane.querySelectorAll('[data-restore]').forEach((b) => b.addEventListener('click', async () => {
        const ok = await confirmDialog({ title: 'Restore this version?', body: '<p>It becomes the live site within a minute, and the draft is replaced with it. The current version stays in this list.</p>', confirm: 'Restore' });
        if (ok) { await act(b, () => adm(`/site/restore/${b.dataset.restore}`, { method: 'POST' }), 'Restored'); render({ main, params }); }
      }));
    }
  }

  drawPane();
  drawBlockers();
  preview();
  const onResize = () => schedulePreview();
  addEventListener('resize', onResize);
  return { destroy: () => removeEventListener('resize', onResize) };
}
