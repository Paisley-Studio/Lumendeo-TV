// Admin data table: search, filters, sorting, saved views, column choice, bulk actions,
// paging by cursor and CSV export. Becomes a readable list on phones.
import { esc, icon, downloadCsv, confirmDialog } from './ui.js';

export function createTable(el, opts) {
  const key = `ld-adm-table-${opts.id}`;
  const saved = JSON.parse(localStorage.getItem(key) || '{}');
  const state = {
    q: '', filters: {}, sort: opts.defaultSort || null, dir: -1,
    hidden: new Set(saved.hidden || opts.columns.filter((c) => c.hidden).map((c) => c.key)),
    views: saved.views || {}, rows: [], next: null, selected: new Set(), loading: false,
  };
  const persist = () => localStorage.setItem(key, JSON.stringify({ hidden: [...state.hidden], views: state.views }));
  const cols = () => opts.columns.filter((c) => !state.hidden.has(c.key));

  el.innerHTML = `<div class="table-tools">
      ${opts.search !== false ? `<input class="input" type="search" placeholder="${esc(opts.searchPlaceholder || 'Search')}" aria-label="Search" data-q>` : ''}
      ${(opts.filters || []).map((f) => `<select class="select" data-f="${f.key}" aria-label="${esc(f.label)}"><option value="">${esc(f.label)}: all</option>${f.options.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('')}</select>`).join('')}
      <select class="select" data-views aria-label="Saved views" style="flex:0 1 11rem"><option value="">Saved views</option></select>
      <button class="btn btn--quiet btn--small" type="button" data-cols aria-haspopup="true">${icon('columns')}Columns</button>
      ${opts.csv ? `<button class="btn btn--quiet btn--small" type="button" data-csv>${icon('download')}CSV</button>` : ''}
    </div>
    <div class="bulk-bar" data-bulk hidden></div>
    <div class="table-wrap"><table class="data stack"><thead></thead><tbody></tbody></table></div>
    <div class="pager"><span class="small soft" data-count></span><button class="btn btn--quiet btn--small" type="button" data-more hidden>Load more</button></div>`;
  const $ = (s) => el.querySelector(s);
  const thead = $('thead'), tbody = $('tbody');

  function drawViews() {
    const sel = $('[data-views]');
    sel.innerHTML = `<option value="">Saved views</option>${Object.keys(state.views).map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join('')}<option value="__save">Save this view…</option>${Object.keys(state.views).length ? '<option value="__delete">Delete a view…</option>' : ''}`;
  }
  function drawHead() {
    thead.innerHTML = `<tr>${opts.bulk ? `<th class="check"><input type="checkbox" aria-label="Select all" data-all></th>` : ''}${cols().map((c) => `<th scope="col"${c.num ? ' class="n"' : ''}>${c.sortable !== false ? `<button type="button" data-sort="${c.key}"${state.sort === c.key ? ` aria-sort="${state.dir === 1 ? 'ascending' : 'descending'}"` : ''}>${esc(c.label)}</button>` : esc(c.label)}</th>`).join('')}</tr>`;
  }
  function sorted() {
    if (!state.sort) return state.rows;
    const c = opts.columns.find((x) => x.key === state.sort);
    const val = c?.sortValue || ((r) => r[state.sort]);
    return [...state.rows].sort((a, b) => { const x = val(a), y = val(b); return (x > y ? 1 : x < y ? -1 : 0) * state.dir; });
  }
  function drawBody() {
    const rows = sorted();
    tbody.innerHTML = rows.length ? rows.map((r) => `<tr${opts.rowHref ? ` data-href="${esc(opts.rowHref(r))}"` : ''}>
      ${opts.bulk ? `<td class="check"><input type="checkbox" data-sel="${esc(opts.rowId(r))}" ${state.selected.has(opts.rowId(r)) ? 'checked' : ''} aria-label="Select row"></td>` : ''}
      ${cols().map((c, i) => `<td data-label="${esc(c.label)}" class="${c.num ? 'n num' : ''}${i === 0 ? ' primary' : ''}">${c.render ? c.render(r) : esc(r[c.key] ?? '')}</td>`).join('')}</tr>`).join('')
      : `<tr><td colspan="${cols().length + (opts.bulk ? 1 : 0)}" class="soft">${state.loading ? 'Loading…' : esc(opts.empty || 'Nothing here yet.')}</td></tr>`;
    $('[data-count]').textContent = rows.length ? `${rows.length}${state.next ? '+' : ''} shown` : '';
    $('[data-more]').hidden = !state.next;
    drawBulk();
  }
  function drawBulk() {
    const b = $('[data-bulk]');
    if (!opts.bulk || !state.selected.size) { b.hidden = true; return; }
    b.hidden = false;
    b.innerHTML = `<strong>${state.selected.size} selected</strong>${opts.bulk.map((a, i) => `<button class="btn btn--quiet btn--small" type="button" data-bulk-i="${i}">${esc(a.label)}</button>`).join('')}<button class="btn btn--quiet btn--small" type="button" data-clear>Clear</button>`;
  }
  async function load(reset = true) {
    if (reset) { state.rows = []; state.next = null; state.selected.clear(); }
    state.loading = true;
    drawBody();
    try {
      const res = await opts.fetch({ cursor: reset ? null : state.next, q: state.q, filters: state.filters });
      state.rows = reset ? res.rows : state.rows.concat(res.rows);
      state.next = res.next || null;
    } catch (e) {
      tbody.innerHTML = `<tr><td colspan="9"><div class="notice notice--bad">${icon('alert')}<span>${esc(e.message || 'Could not load')}</span></div></td></tr>`;
      state.loading = false;
      return;
    }
    state.loading = false;
    drawBody();
  }

  let t;
  $('[data-q]')?.addEventListener('input', (e) => { clearTimeout(t); t = setTimeout(() => { state.q = e.target.value.trim(); load(); }, 300); });
  el.querySelectorAll('[data-f]').forEach((s) => s.addEventListener('change', () => { state.filters[s.dataset.f] = s.value; load(); }));
  thead.addEventListener('click', (e) => {
    const b = e.target.closest('[data-sort]');
    if (b) { state.dir = state.sort === b.dataset.sort ? -state.dir : -1; state.sort = b.dataset.sort; drawHead(); drawBody(); }
  });
  thead.addEventListener('change', (e) => {
    if (e.target.matches('[data-all]')) { state.rows.forEach((r) => (e.target.checked ? state.selected.add(opts.rowId(r)) : state.selected.delete(opts.rowId(r)))); drawBody(); }
  });
  tbody.addEventListener('change', (e) => {
    const s = e.target.closest('[data-sel]');
    if (s) { s.checked ? state.selected.add(s.dataset.sel) : state.selected.delete(s.dataset.sel); drawBulk(); }
  });
  tbody.addEventListener('click', (e) => {
    if (e.target.closest('a, button, input, label')) return;
    const tr = e.target.closest('tr[data-href]');
    if (tr) location.hash = tr.dataset.href;
  });
  $('[data-bulk]').addEventListener('click', async (e) => {
    if (e.target.closest('[data-clear]')) { state.selected.clear(); drawBody(); return; }
    const b = e.target.closest('[data-bulk-i]');
    if (!b) return;
    const picked = state.rows.filter((r) => state.selected.has(opts.rowId(r)));
    const changed = await opts.bulk[b.dataset.bulkI].action(picked, b);
    if (changed) load();
  });
  $('[data-more]').addEventListener('click', () => load(false));
  $('[data-cols]').addEventListener('click', (e) => {
    let m = el.querySelector('.cols-menu');
    if (m) { m.remove(); return; }
    m = document.createElement('div');
    m.className = 'popover cols-menu';
    m.style.cssText = 'position:absolute;display:grid;z-index:20';
    m.innerHTML = opts.columns.map((c, i) => `<label class="choice" style="padding:0 0.6rem"><input type="checkbox" data-col="${c.key}" ${state.hidden.has(c.key) ? '' : 'checked'} ${i === 0 ? 'disabled' : ''}><span>${esc(c.label)}</span></label>`).join('');
    e.currentTarget.after(m);
    m.addEventListener('change', (ev) => { const k = ev.target.dataset.col; ev.target.checked ? state.hidden.delete(k) : state.hidden.add(k); persist(); drawHead(); drawBody(); });
  });
  $('[data-views]').addEventListener('change', async (e) => {
    const v = e.target.value;
    if (v === '__save') {
      const r = await confirmDialog({ title: 'Save this view', body: '<p>Saves the current search, filters and sorting on this device.</p>', confirm: 'Save', fields: '<div class="field"><label for="vw-name">Name</label><input class="input" id="vw-name" name="name" maxlength="40" required></div>' });
      if (r?.name) { state.views[r.name.slice(0, 40)] = { q: state.q, filters: { ...state.filters }, sort: state.sort, dir: state.dir }; persist(); }
    } else if (v === '__delete') {
      const r = await confirmDialog({ title: 'Delete a saved view', body: '', confirm: 'Delete', fields: `<div class="field"><label for="vw-del">View</label><select class="select" id="vw-del" name="name">${Object.keys(state.views).map((n) => `<option>${esc(n)}</option>`).join('')}</select></div>` });
      if (r?.name && state.views[r.name]) { delete state.views[r.name]; persist(); }
    } else if (state.views[v]) {
      Object.assign(state, { q: state.views[v].q, filters: { ...state.views[v].filters }, sort: state.views[v].sort, dir: state.views[v].dir });
      if ($('[data-q]')) $('[data-q]').value = state.q;
      el.querySelectorAll('[data-f]').forEach((s) => { s.value = state.filters[s.dataset.f] || ''; });
      drawHead();
      load();
    }
    drawViews();
  });
  $('[data-csv]')?.addEventListener('click', () => {
    const c = cols().filter((x) => x.csv !== false);
    downloadCsv(opts.csv, c.map((x) => x.label), sorted().map((r) => c.map((x) => (x.csvValue ? x.csvValue(r) : r[x.key]))));
  });

  drawViews();
  drawHead();
  load();
  return { reload: () => load() };
}
