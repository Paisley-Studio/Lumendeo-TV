// Hand-built, accessible SVG charts for the admin. One clear message each, direct labels,
// recessive grid, a hover/crosshair tooltip, a table view, both themes and honest empty states.
// Colours come from CSS tokens (--chart-mark, --chart-grid, --seq-*), never raw values.
const NS = 'http://www.w3.org/2000/svg';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDefault = (v) => (v ?? 0).toLocaleString('en-KE');

function niceMax(v) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((m) => m >= v);
}

function tooltip(host) {
  let tip = host.querySelector('.chart-tip');
  if (!tip) { tip = document.createElement('div'); tip.className = 'chart-tip'; tip.setAttribute('role', 'status'); host.append(tip); }
  return {
    show(html, x, y) { tip.innerHTML = html; tip.hidden = false; const w = host.clientWidth; tip.style.left = `${Math.min(Math.max(8, x), w - tip.offsetWidth - 8)}px`; tip.style.top = `${Math.max(0, y - tip.offsetHeight - 10)}px`; },
    hide() { tip.hidden = true; },
  };
}

function tableView(caption, head, rows) {
  return `<details class="chart-table"><summary>Show as table</summary><table class="data"><caption class="visually-hidden">${esc(caption)}</caption>
  <thead><tr>${head.map((h, i) => `<th scope="col"${i ? ' class="n"' : ''}>${esc(h)}</th>`).join('')}</tr></thead>
  <tbody>${rows.map((r) => `<tr>${r.map((c, i) => (i ? `<td class="n num">${esc(c)}</td>` : `<th scope="row">${esc(c)}</th>`)).join('')}</tr>`).join('')}</tbody></table></details>`;
}

export function empty(el, message = 'No data for this period yet.') {
  el.innerHTML = `<div class="chart-empty"><svg class="icon" aria-hidden="true"><use href="/img/icons.svg#chart"/></svg><p>${esc(message)}</p></div>`;
}

function onResize(el, draw) {
  if (el._ro) el._ro.disconnect();
  let w = 0;
  el._ro = new ResizeObserver(() => { if (Math.abs(el.clientWidth - w) > 8) { w = el.clientWidth; draw(); } });
  el._ro.observe(el);
}

// Line over time, optionally with the previous period as a dashed comparison.
export function lineChart(el, { title, points, previous, format = fmtDefault, empty: emptyMsg }) {
  if (!points?.length || points.every((p) => !p.value) && !(previous || []).some((p) => p.value)) return empty(el, emptyMsg);
  const draw = () => {
    const W = Math.max(280, el.clientWidth || 600), H = 220, L = 8, R = 56, T = 16, B = 28;
    const max = niceMax(Math.max(...points.map((p) => p.value), ...(previous || []).map((p) => p.value)));
    const x = (i) => L + (i * (W - L - R)) / Math.max(1, points.length - 1);
    const y = (v) => T + (H - T - B) * (1 - v / max);
    const path = (arr) => arr.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`).join('');
    const grid = [0, 0.5, 1].map((f) => `<line x1="${L}" x2="${W - R}" y1="${y(max * f)}" y2="${y(max * f)}" class="grid"/><text x="${W - R + 6}" y="${y(max * f) + 4}" class="axis">${esc(format(max * f))}</text>`).join('');
    const step = Math.ceil(points.length / Math.max(2, Math.floor((W - L - R) / 70)));
    const ticks = points.map((p, i) => (i % step === 0 || i === points.length - 1 ? `<text x="${x(i)}" y="${H - 8}" text-anchor="${i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle'}" class="axis">${esc(p.label)}</text>` : '')).join('');
    const last = points[points.length - 1];
    el.innerHTML = `<div class="chart" style="position:relative">
      ${previous ? `<div class="legend"><span><i class="sw"></i>This period</span><span><i class="sw sw--dash"></i>Previous period</span></div>` : ''}
      <svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="${esc(title)}">
        ${grid}${ticks}
        ${previous ? `<path d="${path(previous.slice(0, points.length))}" class="line line--prev"/>` : ''}
        <path d="${path(points)}" class="line"/>
        <circle cx="${x(points.length - 1)}" cy="${y(last.value)}" r="4" class="dot"/>
        <line class="cross" y1="${T}" y2="${H - B}" hidden/><circle class="hover-dot" r="5" hidden/>
        <rect x="${L}" y="${T}" width="${W - L - R}" height="${H - T - B}" fill="transparent" class="hit"/>
      </svg></div>
      ${tableView(title, ['Date', 'Value', ...(previous ? ['Previous'] : [])], points.map((p, i) => [p.label, format(p.value), ...(previous ? [format(previous[i]?.value ?? 0)] : [])]))}`;
    const svg = el.querySelector('svg'), cross = svg.querySelector('.cross'), hd = svg.querySelector('.hover-dot'), tip = tooltip(el.querySelector('.chart'));
    const move = (e) => {
      const r = svg.getBoundingClientRect();
      const px = ((e.clientX - r.left) / r.width) * W;
      const i = Math.max(0, Math.min(points.length - 1, Math.round(((px - L) / (W - L - R)) * (points.length - 1))));
      cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i)); cross.hidden = false;
      hd.setAttribute('cx', x(i)); hd.setAttribute('cy', y(points[i].value)); hd.hidden = false;
      tip.show(`<strong>${esc(points[i].label)}</strong><br>${esc(format(points[i].value))}${previous?.[i] ? `<br><span class="soft">Previous: ${esc(format(previous[i].value))}</span>` : ''}`, (x(i) / W) * r.width, (y(points[i].value) / H) * r.height);
    };
    svg.querySelector('.hit').addEventListener('pointermove', move);
    svg.querySelector('.hit').addEventListener('pointerleave', () => { cross.hidden = true; hd.hidden = true; tip.hide(); });
  };
  draw();
  onResize(el, draw);
}

// Horizontal bars, sorted, labelled directly. `items`: [{ label, value, sub }]
export function barChart(el, { title, items, format = fmtDefault, max: maxItems = 10, empty: emptyMsg, onSelect }) {
  const list = (items || []).filter((i) => i.value > 0).sort((a, b) => b.value - a.value);
  if (!list.length) return empty(el, emptyMsg);
  let shown = list.slice(0, maxItems);
  if (list.length > maxItems) shown.push({ label: `Other (${list.length - maxItems})`, value: list.slice(maxItems).reduce((s, i) => s + i.value, 0), other: true });
  const max = Math.max(...shown.map((i) => i.value));
  const total = list.reduce((s, i) => s + i.value, 0);
  el.innerHTML = `<div class="bars" role="list" aria-label="${esc(title)}">${shown.map((i, n) => `
    <div class="bar-row" role="listitem" ${onSelect && !i.other ? `tabindex="0" data-i="${n}"` : ''} title="${esc(i.label)}: ${esc(format(i.value))} (${Math.round((i.value / total) * 100)}%)">
      <span class="bar-label">${esc(i.label)}${i.sub ? ` <span class="soft">${esc(i.sub)}</span>` : ''}</span>
      <span class="bar-track"><span class="bar-fill" style="width:${Math.max(1.5, (i.value / max) * 100)}%"></span></span>
      <span class="bar-value num">${esc(format(i.value))}</span></div>`).join('')}</div>
    ${tableView(title, ['Group', 'Value', 'Share'], list.map((i) => [i.label, format(i.value), `${Math.round((i.value / total) * 1000) / 10}%`]))}`;
  if (onSelect) el.querySelectorAll('[data-i]').forEach((r) => {
    const go = () => onSelect(shown[r.dataset.i]);
    r.addEventListener('click', go);
    r.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
  });
}

// Vertical columns for a fixed set (hours of the day, weekdays).
export function columns(el, { title, items, format = fmtDefault, highlightMax = true, empty: emptyMsg }) {
  if (!items?.some((i) => i.value)) return empty(el, emptyMsg);
  const draw = () => {
    const W = Math.max(280, el.clientWidth || 600), H = 180, B = 24, T = 18;
    const max = niceMax(Math.max(...items.map((i) => i.value)));
    const bw = (W / items.length) - 2;
    const peak = items.reduce((a, b) => (b.value > a.value ? b : a));
    const step = Math.ceil(items.length / Math.floor(W / 44));
    el.innerHTML = `<div class="chart" style="position:relative"><svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="${esc(title)}">
      ${items.map((it, i) => {
        const h = ((H - B - T) * it.value) / max;
        const x = i * (W / items.length) + 1;
        return `<rect class="col${highlightMax && it === peak ? ' col--peak' : ''}" data-i="${i}" x="${x}" y="${H - B - h}" width="${bw}" height="${Math.max(0, h)}" rx="3"/>
        ${i % step === 0 ? `<text x="${x + bw / 2}" y="${H - 8}" text-anchor="middle" class="axis">${esc(it.label)}</text>` : ''}`;
      }).join('')}
      ${highlightMax ? `<text x="${Math.min(W - 40, items.indexOf(peak) * (W / items.length) + bw / 2)}" y="${H - B - ((H - B - T) * peak.value) / max - 5}" text-anchor="middle" class="axis axis--strong">${esc(format(peak.value))}</text>` : ''}
      </svg></div>${tableView(title, ['Group', 'Value'], items.map((i) => [i.label, format(i.value)]))}`;
    const tip = tooltip(el.querySelector('.chart'));
    const svg = el.querySelector('svg');
    svg.querySelectorAll('.col').forEach((c) => {
      c.addEventListener('pointerenter', () => {
        const it = items[c.dataset.i];
        const r = svg.getBoundingClientRect();
        tip.show(`<strong>${esc(it.label)}</strong><br>${esc(format(it.value))}`, (Number(c.getAttribute('x')) / W) * r.width, (Number(c.getAttribute('y')) / H) * r.height);
      });
      c.addEventListener('pointerleave', () => tip.hide());
    });
  };
  draw();
  onResize(el, draw);
}

// Retention: share of plays still watching at each 5% of the film.
export function retention(el, { title, ret, plays, runtimeMinutes }) {
  if (!plays) return empty(el, 'No plays yet, so there is no retention curve.');
  const pts = ret.map((n, i) => ({ label: runtimeMinutes ? `${Math.round((i * 5 * runtimeMinutes) / 100)} min` : `${i * 5}%`, value: Math.round((n / Math.max(plays, ret[0] || 1)) * 1000) / 10 }));
  const drop = pts.slice(1).map((p, i) => ({ at: p.label, d: pts[i].value - p.value })).sort((a, b) => b.d - a.d)[0];
  lineChart(el, { title, points: pts, format: (v) => `${Math.round(v)}%` });
  if (drop && drop.d > 0) el.insertAdjacentHTML('afterbegin', `<p class="chart-note">Biggest drop: <strong>${esc(drop.at)}</strong>, where ${Math.round(drop.d)}% of viewers stopped.</p>`);
}

// Funnel: each step with the drop from the step before.
export function funnel(el, { title, steps, empty: emptyMsg }) {
  if (!steps?.length || !steps[0].now) return empty(el, emptyMsg);
  const first = steps[0].now;
  el.innerHTML = `<ol class="funnel" aria-label="${esc(title)}">${steps.map((s, i) => {
    const prev = i ? steps[i - 1].now : s.now;
    const drop = i && prev ? Math.round(((prev - s.now) / prev) * 100) : 0;
    return `<li><span class="bar-label">${esc(s.label)}</span>
      <span class="bar-track"><span class="bar-fill" style="width:${Math.max(1, (s.now / first) * 100)}%"></span></span>
      <span class="bar-value num">${s.now.toLocaleString('en-KE')}</span>
      <span class="funnel-drop num">${i ? (drop > 0 ? `−${drop}%` : '0%') : ''}</span></li>`;
  }).join('')}</ol>${tableView(title, ['Step', 'This period', 'Previous period', 'Drop from previous step'], steps.map((s, i) => [s.label, s.now.toLocaleString(), s.prev.toLocaleString(), i && steps[i - 1].now ? `${Math.round(((steps[i - 1].now - s.now) / steps[i - 1].now) * 100)}%` : '']))}`;
}

// A headline number with its comparison, as a stat tile.
export function stat(label, value, { prev, format = fmtDefault, note } = {}) {
  let delta = '';
  if (prev !== undefined && prev !== null) {
    const pct = prev ? Math.round(((value - prev) / prev) * 100) : null;
    const dir = value > prev ? 'up' : value < prev ? 'down' : 'flat';
    delta = `<span class="delta delta--${dir}">${dir === 'up' ? '▲' : dir === 'down' ? '▼' : '■'} ${pct === null ? 'new' : `${Math.abs(pct)}%`} <span class="soft">vs ${esc(format(prev))}</span></span>`;
  }
  return `<div class="stat"><span class="stat-label">${esc(label)}</span><span class="stat-value num">${esc(format(value))}</span>${delta}${note ? `<span class="stat-note soft">${esc(note)}</span>` : ''}</div>`;
}
