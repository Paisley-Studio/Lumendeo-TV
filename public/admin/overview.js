import { adm, esc, icon, money, num, ago, county, errorBox, loading } from './ui.js';
import { stat } from '/js/charts.js';
import { renderMap } from '/js/map.js';

export async function render({ main, me }) {
  loading(main);
  let d;
  try { d = await adm('/overview'); } catch (e) { main.innerHTML = errorBox(e); return; }
  // Setup reminders (missing keys, test mode) live in Keys and health, not here.
  const alerts = d.alerts || [];
  const h = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Africa/Nairobi' }).format(new Date()));
  const first = String(me.name || '').trim().split(/\s+/)[0] || 'there';
  const bits = [
    d.watchingNow !== undefined && `${num(d.watchingNow)} watching now`,
    d.revenue && `${money(d.revenue.today)} today`,
    d.newSuggestions && `${num(d.newSuggestions)} new suggestion${d.newSuggestions === 1 ? '' : 's'}`,
  ].filter(Boolean);
  const welcome = `<section class="welcome"><div><h2>Good ${h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening'}, ${esc(first)}</h2>
    <p>${bits.length ? esc(bits.join(' · ')) : 'Here is how LumenDeo.TV is doing today.'}</p></div>
    <div class="welcome-actions">${d.watchingNow !== undefined ? `<a class="btn" href="#/live">${icon('live')}Live</a>` : ''}<a class="btn" href="/" target="_blank" rel="noopener">${icon('external')}Website</a></div></section>`;
  main.innerHTML = `
    ${welcome}
    ${alerts.length ? `<section class="panel" aria-labelledby="ov-attn"><header><h2 id="ov-attn">Needs attention</h2></header><div class="alert-list">${alerts.map((a) => `
      <div class="alert-item${a.info ? ' alert-item--info' : ''}">${icon(a.info ? 'info' : 'alert')}<span>${esc(a.message)}${a.href ? ` <a href="${a.href}">${esc(a.cta)}</a>` : ''}</span>
      ${a.info ? '' : `<button class="btn btn--quiet btn--small" type="button" data-ack="${esc(a.id)}">Dismiss</button>`}</div>`).join('')}</div></section>` : ''}
    <div class="grid-stats">
      ${d.watchingNow !== undefined ? `<a href="#/live" style="text-decoration:none">${stat('Watching now', d.watchingNow, { note: 'Heartbeat in the last 2 minutes' }).replace('class="stat"', 'class="stat stat--hero"')}</a>` : ''}
      ${d.revenue ? stat("Today's revenue", d.revenue.today, { prev: d.revenue.lastWeek, format: (v) => money(v), note: 'Compared with the same day last week' }) : ''}
      ${d.plays ? stat('Plays today', d.plays.today, { prev: d.plays.lastWeek, note: 'A play counts after 30 seconds' }) : ''}
      ${d.visits ? stat('Visits today', d.visits.today, { prev: d.visits.lastWeek }) : ''}
      ${d.revenue ? stat('Payments today', d.revenue.paidToday, { note: `${d.revenue.failedToday} failed` }) : ''}
      ${d.films ? stat('Films live', d.films.published, { note: `${d.films.drafts} in draft` }) : ''}
      ${d.newSuggestions !== undefined ? `<a href="#/suggestions" style="text-decoration:none">${stat('New suggestions', d.newSuggestions)}</a>` : ''}
    </div>
    <div class="grid-2">
      ${d.map ? `<section class="panel" aria-labelledby="ov-map"><header><h2 id="ov-map">Kenya today</h2>
        <span class="small soft">Plays by county, estimated from the network</span></header><div data-map></div></section>` : ''}
      ${d.latestSales ? `<section class="panel" aria-labelledby="ov-sales"><header><h2 id="ov-sales">Latest sales</h2><a class="btn btn--quiet btn--small" href="#/payments">All payments</a></header>
        ${d.latestSales.length ? `<div class="feed">${d.latestSales.map((s) => `<div><strong>${esc(s.name)}</strong><strong class="num">${money(s.amountCents)}</strong>
          <span class="soft">${esc(s.film)} · ${s.method === 'mpesa' ? 'M-PESA' : s.method === 'card' ? 'Card' : 'Promo'} · ${esc(s.county ? county(s.county) : s.country || '')}</span><span class="soft">${ago(s.at)}</span></div>`).join('')}</div>`
          : '<div class="chart-empty"><p>No sales yet. They appear here the moment a payment is confirmed.</p></div>'}</section>` : ''}
    </div>`;
  main.querySelectorAll('[data-ack]').forEach((b) => b.addEventListener('click', async () => { await adm(`/alerts/${encodeURIComponent(b.dataset.ack)}/ack`, { method: 'POST' }).catch(() => {}); b.closest('.alert-item').remove(); }));
  const mapEl = main.querySelector('[data-map]');
  if (mapEl) {
    const vals = { ...d.map.estimated };
    const unknown = vals.unknown || 0;
    delete vals.unknown;
    await renderMap(mapEl, { kind: 'ke', values: vals, title: 'Plays today by county (estimated)', metric: 'Plays', pulses: d.pulses || {}, unknown, onSelect: (id) => { if (id) location.hash = `#/analytics/map/${id}`; } });
  }
  const t = setInterval(async () => {
    if (document.hidden) return;
    try { const n = await adm('/overview'); const el = main.querySelector('.stat--hero .stat-value'); if (el && n.watchingNow !== undefined) el.textContent = num(n.watchingNow); } catch {}
  }, 30000);
  return { destroy: () => clearInterval(t) };
}
