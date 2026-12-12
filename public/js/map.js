// SVG maps (no tiles, no Google Maps): Kenya's 47 counties and the world.
// Choropleth with a one-hue sequential scale, hover/tap figures, click to filter,
// zoom/pan/pinch, live pulses at county or country centres, and a sortable table.
const cache = {};
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export async function loadMap(kind) {
  cache[kind] ||= fetch(kind === 'ke' ? '/maps/ke-counties.json' : '/maps/world.json').then((r) => r.json());
  return cache[kind];
}
export async function population() {
  cache.pop ||= fetch('/maps/ke-population-2019.json').then((r) => r.json());
  return cache.pop;
}

function classes(values) {
  const v = values.filter((x) => x > 0).sort((a, b) => a - b);
  if (!v.length) return [];
  const q = (p) => v[Math.min(v.length - 1, Math.floor(p * v.length))];
  return [...new Set([q(0.2), q(0.4), q(0.6), q(0.8)])];
}
const bucket = (v, br) => (v > 0 ? 1 + br.filter((b) => v > b).length : 0);

export async function renderMap(el, { kind, values = {}, format = (v) => v.toLocaleString('en-KE'), title, metric = 'Viewers', pulses = {}, selected, onSelect, unknown, extraRows = [] }) {
  const map = await loadMap(kind);
  const vals = map.features.map((f) => values[f.id] || 0);
  const br = classes(vals);
  const [, , W, H] = map.viewBox.split(' ').map(Number);
  const pulseDots = map.features.filter((f) => pulses[f.id]).map((f) => {
    const r = Math.min(18, 5 + Math.sqrt(pulses[f.id]) * 3);
    return `<g class="pulse" transform="translate(${f.cx} ${f.cy})"><circle r="${r}" class="pulse-ring"/><circle r="${Math.max(3, r / 3)}" class="pulse-core"/></g>`;
  }).join('');
  const rows = map.features.map((f) => ({ id: f.id, name: f.name, v: values[f.id] || 0 })).concat(extraRows);
  const legend = br.length
    ? [0, ...br].map((b, i) => `<span><i class="sw seq-${i + 1}"></i>${i === 0 ? `up to ${esc(format(br[0] ?? b))}` : i === br.length ? `over ${esc(format(b))}` : `${esc(format(b))}–${esc(format(br[i]))}`}</span>`).join('')
    : '';
  el.innerHTML = `<div class="map" style="position:relative">
    <div class="map-tools"><button class="btn btn--quiet btn--small btn--icon" type="button" data-z="in" aria-label="Zoom in"><svg class="icon"><use href="/img/icons.svg#plus"/></svg></button>
      <button class="btn btn--quiet btn--small btn--icon" type="button" data-z="out" aria-label="Zoom out"><svg class="icon"><use href="/img/icons.svg#minus"/></svg></button>
      <button class="btn btn--quiet btn--small" type="button" data-z="reset">Reset</button></div>
    <svg viewBox="${map.viewBox}" role="img" aria-label="${esc(title)}" class="map-svg">
      <g class="map-g">${map.features.map((f, i) => `<path d="${f.d}" data-id="${f.id}" class="area seq-${bucket(vals[i], br)}${selected === f.id ? ' is-selected' : ''}" tabindex="-1"><title>${esc(f.name)}: ${esc(format(vals[i]))}</title></path>`).join('')}
      ${pulseDots}</g></svg>
    <div class="map-legend" aria-hidden="true"><span><i class="sw seq-0"></i>None</span>${legend}</div>
    ${unknown !== undefined ? `<p class="map-unknown"><strong class="num">${esc(format(unknown))}</strong> ${esc(metric.toLowerCase())} with an unknown county (shown separately, never added to Nairobi)</p>` : ''}
    <p class="map-credit soft">${esc(map.credit)}</p>
  </div>
  <details class="chart-table" open><summary>Table: ${esc(metric)} by ${kind === 'ke' ? 'county' : 'country'}</summary>
    <table class="data sortable"><caption class="visually-hidden">${esc(title)}</caption><thead><tr>
      <th scope="col"><button type="button" data-sort="name">${kind === 'ke' ? 'County' : 'Country'}</button></th>
      <th scope="col" class="n"><button type="button" data-sort="v" aria-sort="descending">${esc(metric)}</button></th></tr></thead>
    <tbody></tbody></table></details>`;

  // Sortable table with the same numbers.
  const tbody = el.querySelector('tbody');
  let sortKey = 'v', dir = -1;
  const drawTable = () => {
    const list = rows.filter((r) => r.v > 0 || kind === 'ke').sort((a, b) => (sortKey === 'v' ? (a.v - b.v) * dir || a.name.localeCompare(b.name) : a.name.localeCompare(b.name) * dir));
    tbody.innerHTML = list.map((r) => `<tr${r.id === selected ? ' class="is-selected"' : ''}><th scope="row">${onSelect && r.id ? `<button type="button" class="linkish" data-pick="${esc(r.id)}">${esc(r.name)}</button>` : esc(r.name)}</th><td class="n num">${esc(format(r.v))}</td></tr>`).join('') || `<tr><td colspan="2" class="soft">No ${esc(metric.toLowerCase())} in this period.</td></tr>`;
  };
  drawTable();
  el.querySelectorAll('[data-sort]').forEach((b) => b.addEventListener('click', () => {
    if (sortKey === b.dataset.sort) dir = -dir; else { sortKey = b.dataset.sort; dir = sortKey === 'v' ? -1 : 1; }
    el.querySelectorAll('[data-sort]').forEach((x) => x.removeAttribute('aria-sort'));
    b.setAttribute('aria-sort', dir === 1 ? 'ascending' : 'descending');
    drawTable();
  }));
  tbody.addEventListener('click', (e) => { const p = e.target.closest('[data-pick]'); if (p && onSelect) onSelect(p.dataset.pick); });

  // Hover / tap figures and click-to-filter.
  const svg = el.querySelector('svg');
  const g = svg.querySelector('.map-g');
  const tip = document.createElement('div');
  tip.className = 'chart-tip';
  tip.hidden = true;
  el.querySelector('.map').append(tip);
  const byId = Object.fromEntries(map.features.map((f, i) => [f.id, { f, v: vals[i] }]));
  svg.addEventListener('pointermove', (e) => {
    const a = e.target.closest('.area');
    if (!a) { tip.hidden = true; return; }
    const { f, v } = byId[a.dataset.id];
    const r = el.querySelector('.map').getBoundingClientRect();
    tip.innerHTML = `<strong>${esc(f.name)}</strong><br>${esc(metric)}: ${esc(format(v))}${pulses[f.id] ? `<br>Watching now: ${pulses[f.id]}` : ''}`;
    tip.hidden = false;
    tip.style.left = `${Math.min(r.width - tip.offsetWidth - 4, e.clientX - r.left + 12)}px`;
    tip.style.top = `${Math.max(0, e.clientY - r.top - tip.offsetHeight - 8)}px`;
  });
  svg.addEventListener('pointerleave', () => { tip.hidden = true; });

  // Zoom, pan and pinch by changing the viewBox.
  let vb = [0, 0, W, H];
  const setVb = () => svg.setAttribute('viewBox', vb.map((n) => n.toFixed(1)).join(' '));
  const zoom = (k, cx = vb[0] + vb[2] / 2, cy = vb[1] + vb[3] / 2) => {
    const nw = Math.min(W, Math.max(W / 12, vb[2] / k)), nh = nw * (H / W);
    vb = [cx - ((cx - vb[0]) * nw) / vb[2], cy - ((cy - vb[1]) * nh) / vb[3], nw, nh];
    vb[0] = Math.min(Math.max(vb[0], -W * 0.1), W - vb[2] + W * 0.1);
    vb[1] = Math.min(Math.max(vb[1], -H * 0.1), H - vb[3] + H * 0.1);
    setVb();
  };
  const toMap = (clientX, clientY) => { const r = svg.getBoundingClientRect(); return [vb[0] + ((clientX - r.left) / r.width) * vb[2], vb[1] + ((clientY - r.top) / r.height) * vb[3]]; };
  el.querySelector('[data-z="in"]').addEventListener('click', () => zoom(1.5));
  el.querySelector('[data-z="out"]').addEventListener('click', () => zoom(1 / 1.5));
  el.querySelector('[data-z="reset"]').addEventListener('click', () => { vb = [0, 0, W, H]; setVb(); });
  svg.addEventListener('wheel', (e) => { if (!e.ctrlKey && !e.metaKey && !e.altKey && vb[2] === W) return; e.preventDefault(); zoom(e.deltaY < 0 ? 1.2 : 1 / 1.2, ...toMap(e.clientX, e.clientY)); }, { passive: false });
  const ptrs = new Map();
  let moved = false, pinch0 = 0;
  svg.addEventListener('pointerdown', (e) => { ptrs.set(e.pointerId, [e.clientX, e.clientY]); moved = false; if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch0 = Math.hypot(a[0] - b[0], a[1] - b[1]); } });
  svg.addEventListener('pointermove', (e) => {
    if (!ptrs.has(e.pointerId)) return;
    const prev = ptrs.get(e.pointerId);
    ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pinch0) zoom(d / pinch0, ...toMap((a[0] + b[0]) / 2, (a[1] + b[1]) / 2));
      pinch0 = d; moved = true;
      return;
    }
    const r = svg.getBoundingClientRect();
    const dx = ((e.clientX - prev[0]) / r.width) * vb[2], dy = ((e.clientY - prev[1]) / r.height) * vb[3];
    if (Math.abs(e.clientX - prev[0]) + Math.abs(e.clientY - prev[1]) > 2) moved = true;
    if (vb[2] < W) { vb[0] -= dx; vb[1] -= dy; setVb(); }
  });
  const up = (e) => { ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch0 = 0; };
  svg.addEventListener('pointerup', (e) => {
    up(e);
    if (moved || !onSelect) return;
    const a = e.target.closest('.area');
    if (a) onSelect(a.dataset.id === selected ? null : a.dataset.id);
  });
  svg.addEventListener('pointercancel', up);
  svg.style.touchAction = 'pan-y';
  svg.addEventListener('pointerdown', () => { if (vb[2] < W) svg.style.touchAction = 'none'; });
  return { zoomTo(id) { const f = byId[id]?.f; if (f) { vb = [0, 0, W, H]; zoom(3, f.cx, f.cy); } } };
}

export async function countyName(id) {
  if (!id) return '';
  if (id === 'unknown') return 'Unknown county';
  if (id === 'OUT') return 'Outside Kenya';
  const m = await loadMap('ke');
  return m.features.find((f) => f.id === id)?.name || id;
}
export async function countryName(id) {
  if (!id) return '';
  const m = await loadMap('world');
  return m.features.find((f) => f.id === id)?.name || id;
}
