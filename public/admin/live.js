// Live: who is watching right now, where and on what. Updates itself; suitable for an office TV.
import { adm, esc, icon, money, mins, county, ago, errorBox } from './ui.js';
import { renderMap, countryName } from '/js/map.js';

export async function render({ main, me }) {
  let mapKind = 'ke';
  let seenSales = new Set();
  main.innerHTML = `<div class="actions"><span class="badge badge--live">Live</span><span class="small soft" data-updated></span><span class="spacer"></span>
    <div class="seg" role="group" aria-label="Map"><button type="button" data-kind="ke" aria-pressed="true">Kenya</button><button type="button" data-kind="world" aria-pressed="false">World</button></div>
    <button class="btn btn--quiet btn--small" type="button" data-tv>${icon('tv')}Office TV view</button></div>
    <div class="grid-stats" data-stats></div>
    <div class="live-wall">
      <section class="panel" aria-labelledby="lv-map"><header><h2 id="lv-map">Where people are watching</h2><span class="small soft">Pulses sit at county or country centres, never at a street location</span></header><div data-map></div></section>
      <section class="panel" aria-labelledby="lv-sales" data-sales-panel><header><h2 id="lv-sales">Sales today</h2></header><div class="feed" data-sales></div></section>
    </div>
    <section class="panel" aria-labelledby="lv-now"><header><h2 id="lv-now">Watching now</h2></header>
      <div class="table-wrap"><table class="data stack"><thead><tr><th>Viewer</th><th>Film</th><th>Place</th><th>Device</th><th>Network</th><th class="n">How far in</th><th class="n">Minutes watched</th></tr></thead><tbody data-rows></tbody></table></div>
    </section>`;
  main.querySelector('[data-tv]').addEventListener('click', async () => {
    document.body.classList.toggle('tv-mode');
    if (document.body.classList.contains('tv-mode')) await document.documentElement.requestFullscreen?.().catch(() => {});
    else if (document.fullscreenElement) document.exitFullscreen();
  });
  main.querySelectorAll('[data-kind]').forEach((b) => b.addEventListener('click', () => {
    mapKind = b.dataset.kind;
    main.querySelectorAll('[data-kind]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    tick(true);
  }));

  let last = null;
  async function tick(force) {
    let d;
    try { d = await adm('/live'); } catch (e) { main.querySelector('[data-rows]').innerHTML = `<tr><td colspan="7">${errorBox(e)}</td></tr>`; return; }
    main.querySelector('[data-updated]').textContent = `Updated ${new Date(d.now).toLocaleTimeString('en-KE', { timeZone: 'Africa/Nairobi', hour: '2-digit', minute: '2-digit', second: '2-digit' })}`;
    const films = new Set(d.watching.map((w) => w.film)).size;
    main.querySelector('[data-stats]').innerHTML = `
      <div class="stat stat--hero"><span class="stat-label">Watching now</span><span class="stat-value num">${d.watching.length}</span><span class="stat-note soft">across ${films} film${films === 1 ? '' : 's'}</span></div>
      ${d.revenueToday !== undefined ? `<div class="stat"><span class="stat-label">Revenue today</span><span class="stat-value num">${money(d.revenueToday)}</span><span class="stat-note soft">${d.paidToday} payments</span></div>` : ''}
      <div class="stat"><span class="stat-label">In Kenya</span><span class="stat-value num">${d.watching.filter((w) => w.country === 'KE').length}</span></div>
      <div class="stat"><span class="stat-label">Outside Kenya</span><span class="stat-value num">${d.watching.filter((w) => w.country && w.country !== 'KE').length}</span></div>`;
    const rows = await Promise.all(d.watching.map(async (w) => `<tr>
      <td data-label="Viewer" class="primary">${w.viewer === 'Private viewer' ? `${icon('eye-off')} Private viewer` : esc(w.viewer)}</td>
      <td data-label="Film">${esc(w.film)}</td>
      <td data-label="Place">${esc(w.country === 'KE' ? county(w.place) : await countryName(w.place))} <span class="soft small">${w.placeSource === 'told' ? 'told us' : 'estimated'}</span></td>
      <td data-label="Device">${esc([w.model || w.os, w.device].filter(Boolean).join(' · '))}</td>
      <td data-label="Network">${esc(w.network || '—')}</td>
      <td data-label="How far in" class="n num">${mins(w.position)}${w.duration ? ` <span class="soft">(${Math.round((w.position / w.duration) * 100)}%)</span>` : ''}</td>
      <td data-label="Minutes watched" class="n num">${w.minutes}</td></tr>`));
    main.querySelector('[data-rows]').innerHTML = rows.join('') || '<tr><td colspan="7" class="soft">Nobody is watching right now. Viewers appear here within a minute of pressing play.</td></tr>';
    const salesEl = main.querySelector('[data-sales]');
    if (d.sales) {
      salesEl.innerHTML = d.sales.length ? d.sales.map((s) => `<div class="${seenSales.size && !seenSales.has(`${s.at}${s.film}`) ? 'new' : ''}"><strong>${esc(s.name)}</strong><strong class="num">${money(s.amountCents)}</strong>
        <span class="soft">${esc(s.film)} · ${s.method === 'mpesa' ? 'M-PESA' : s.method === 'card' ? 'Card' : 'Promo'} · ${esc(county(s.place))}</span><span class="soft">${ago(s.at)}</span></div>`).join('') : '<p class="soft">No sales yet today.</p>';
      seenSales = new Set(d.sales.map((s) => `${s.at}${s.film}`));
    } else main.querySelector('[data-sales-panel]').hidden = true;
    const key = JSON.stringify(d.pulses) + mapKind;
    if (force || key !== last) {
      last = key;
      const pulses = {};
      for (const [k, v] of Object.entries(d.pulses)) {
        if (mapKind === 'ke' && k.startsWith('KE-')) pulses[k] = v;
        if (mapKind === 'world') { const c = k.startsWith('KE') ? 'KE' : k; pulses[c] = (pulses[c] || 0) + v; }
      }
      const values = {};
      for (const w of d.watching) {
        const id = mapKind === 'ke' ? (w.country === 'KE' ? w.place : null) : w.country;
        if (id) values[id] = (values[id] || 0) + 1;
      }
      await renderMap(main.querySelector('[data-map]'), { kind: mapKind, values, pulses, title: 'Live viewers', metric: 'Watching now', onSelect: (id) => { if (mapKind === 'world' && id === 'KE') main.querySelector('[data-kind="ke"]').click(); } });
    }
  }
  await tick(true);
  const t = setInterval(() => { if (!document.hidden) tick(false); }, 15000);
  return { destroy: () => { clearInterval(t); document.body.classList.remove('tv-mode'); } };
}
