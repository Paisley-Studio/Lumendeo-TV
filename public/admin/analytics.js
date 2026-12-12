// Analytics: Audience, Films, Money, Funnel, Referrals, Playback health and Maps.
// Every report has a date range, a comparison with the previous period, filters and CSV export.
import { adm, esc, icon, money, num, county, errorBox, loading, toIsoDay, REASONS } from './ui.js';
import { lineChart, barChart, columns, retention, funnel, stat, empty } from '/js/charts.js';
import { renderMap, population, countryName, loadMap } from '/js/map.js';
import { COUNTIES } from '/js/counties.js';

const TABS = [['audience', 'Audience'], ['films', 'Films'], ['money', 'Money'], ['funnel', 'Funnel'], ['referrals', 'Referrals'], ['health', 'Playback health'], ['map', 'Maps']];
const DEVICES = [['phone', 'Phone'], ['tablet', 'Tablet'], ['computer', 'Computer'], ['tv', 'TV']];
const SOURCES = [['direct', 'Direct'], ['whatsapp', 'WhatsApp'], ['facebook', 'Facebook'], ['search', 'Search'], ['referral', 'Referral code'], ['instagram', 'Instagram'], ['x', 'X'], ['tiktok', 'TikTok'], ['other', 'Other']];
const label = (list, v) => list.find(([k]) => k === v)?.[1] || v;
const hours = (s) => Math.round((s / 3600) * 10) / 10;

export async function render({ main, params, setTitle }) {
  const tab = TABS.some(([k]) => k === params[0]) ? params[0] : 'audience';
  const today = new Date();
  const state = JSON.parse(sessionStorage.getItem('ld-an') || 'null') || { from: toIsoDay(new Date(today - 6 * 864e5)), to: toIsoDay(today), film: '', county: '', country: '', device: '', src: '' };
  if (tab === 'map' && params[1]) state.county = params[1];
  let films = [];
  try { films = (await adm('/films?archived=1')).films; } catch { /* analysts cannot list films; ids are shown instead */ }
  const world = await loadMap('world');

  main.innerHTML = `<nav class="tabs" aria-label="Reports">${TABS.map(([k, l]) => `<a href="#/analytics/${k}"${k === tab ? ' aria-current="page"' : ''}>${l}</a>`).join('')}</nav>
    <form class="filters panel" data-filters>
      <div class="field"><label for="an-range">Period</label><select class="select" id="an-range" name="preset"><option value="">Custom</option><option value="0">Today</option><option value="6">Last 7 days</option><option value="29">Last 30 days</option><option value="89">Last 90 days</option><option value="364">Last year</option></select></div>
      <div class="field"><label for="an-from">From</label><input class="input" type="date" id="an-from" name="from" value="${state.from}"></div>
      <div class="field"><label for="an-to">To</label><input class="input" type="date" id="an-to" name="to" value="${state.to}"></div>
      <div class="field"><label for="an-film">Film</label><select class="select" id="an-film" name="film"><option value="">All films</option>${films.map((f) => `<option value="${esc(f.id)}"${state.film === f.id ? ' selected' : ''}>${esc(f.title)}</option>`).join('')}</select></div>
      <div class="field"><label for="an-county">County</label><select class="select" id="an-county" name="county"><option value="">All counties</option>${COUNTIES.map(([c, n]) => `<option value="${c}"${state.county === c ? ' selected' : ''}>${n}</option>`).join('')}<option value="unknown"${state.county === 'unknown' ? ' selected' : ''}>Unknown</option></select></div>
      <div class="field"><label for="an-country">Country</label><select class="select" id="an-country" name="country"><option value="">All countries</option>${world.features.map((f) => `<option value="${esc(f.id)}"${state.country === f.id ? ' selected' : ''}>${esc(f.name)}</option>`).join('')}</select></div>
      <div class="field"><label for="an-device">Device</label><select class="select" id="an-device" name="device"><option value="">All devices</option>${DEVICES.map(([k, l]) => `<option value="${k}"${state.device === k ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="field"><label for="an-src">Source</label><select class="select" id="an-src" name="src"><option value="">All sources</option>${SOURCES.map(([k, l]) => `<option value="${k}"${state.src === k ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
      <button class="btn btn--quiet btn--small" type="button" data-csv>${icon('download')}CSV</button>
    </form>
    <div data-report class="grid"></div>`;
  setTitle(`Analytics: ${TABS.find(([k]) => k === tab)[1]}`);
  const form = main.querySelector('[data-filters]');
  const out = main.querySelector('[data-report]');
  const filmName = (id) => films.find((f) => f.id === id)?.title || id;

  const qs = () => new URLSearchParams(Object.fromEntries(Object.entries(state).filter(([, v]) => v))).toString();
  form.addEventListener('change', (e) => {
    const f = new FormData(form);
    if (e.target.name === 'preset' && e.target.value !== '') {
      const n = Number(e.target.value);
      state.from = toIsoDay(new Date(Date.now() - n * 864e5));
      state.to = toIsoDay(new Date());
      form.from.value = state.from; form.to.value = state.to;
    } else {
      for (const k of ['from', 'to', 'film', 'county', 'country', 'device', 'src']) state[k] = String(f.get(k) || '');
      if (['from', 'to'].includes(e.target.name)) form.preset.value = '';
    }
    sessionStorage.setItem('ld-an', JSON.stringify(state));
    draw();
  });
  form.querySelector('[data-csv]').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.setAttribute('aria-busy', 'true');
    try {
      const { auth } = await import('/js/firebase.js').then((m) => m.loadFirebase());
      const token = auth.currentUser ? await auth.currentUser.getIdToken() : 'mock';
      const res = await fetch(`/api/admin/reports/${tab}.csv?${qs()}`, { headers: { authorization: `Bearer ${token}` } });
      if (!res.ok) throw new Error('Export failed');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(await res.blob());
      a.download = `lumendeo-${tab}-${state.from}-${state.to}.csv`;
      a.click();
    } catch (err) { alertBox(err); }
    btn.removeAttribute('aria-busy');
  });
  const alertBox = (e) => out.insertAdjacentHTML('afterbegin', errorBox(e));

  async function draw() {
    loading(out);
    let d;
    try { d = await adm(`/reports/${tab}?${qs()}`); } catch (e) { out.innerHTML = errorBox(e); return; }
    const filterNote = [state.film && `film: ${filmName(state.film)}`, state.county && `county: ${county(state.county)}`, state.country && `country: ${state.country}`, state.device && `device: ${label(DEVICES, state.device)}`, state.src && `source: ${label(SOURCES, state.src)}`].filter(Boolean);
    const head = `<p class="small soft">${esc(d.range.from)} to ${esc(d.range.to)}, compared with ${esc(d.range.prevFrom)} to ${esc(d.range.prevTo)}${filterNote.length ? ` · Filtered by ${esc(filterNote.join(', '))}` : ''}</p>`;
    if (tab === 'audience') {
      out.innerHTML = `${head}<div class="grid-stats">${stat('Viewers', d.viewers.now, { prev: d.viewers.prev })}${stat('Viewing sessions', d.sessions.now, { prev: d.sessions.prev })}${stat('Page visits', d.visits.now, { prev: d.visits.prev })}
        ${stat('New visitors', d.newVsReturning?.new || 0)}${stat('Returning visitors', d.newVsReturning?.returning || 0)}</div>
        <section class="panel"><h2>Viewers per day</h2><div data-c="day"></div><p class="chart-def">${esc(d.notes.viewers)}</p></section>
        <div class="grid-2"><section class="panel"><h2>Peak hours (Nairobi time)</h2><div data-c="hours"></div><p class="chart-def">Viewing sessions started in each hour.</p></section>
        <section class="panel"><h2>Peak days</h2><div data-c="days"></div></section></div>
        <div class="grid-2"><section class="panel"><h2>Devices</h2><div data-c="dev"></div></section><section class="panel"><h2>Operating systems</h2><div data-c="os"></div></section>
        <section class="panel"><h2>Browsers</h2><div data-c="br"></div></section><section class="panel"><h2>Networks</h2><div data-c="net"></div></section>
        <section class="panel"><h2>How viewers arrived</h2><div data-c="src"></div></section><section class="panel"><h2>Installed app or browser</h2><div data-c="app"></div><p class="chart-def">Visits from the installed app (home-screen icon) compared with the browser.</p></section></div>`;
      const c = (k) => out.querySelector(`[data-c="${k}"]`);
      lineChart(c('day'), { title: 'Viewers per day', points: d.perDay.map((p) => ({ label: p.date.slice(5), value: p.value })) });
      columns(c('hours'), { title: 'Sessions by hour', items: d.hoursNairobi.map((v, h) => ({ label: `${String(h).padStart(2, '0')}`, value: v })) });
      columns(c('days'), { title: 'Sessions by weekday', items: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((l, i) => ({ label: l, value: d.weekdays[i] })) });
      const bars = (k, obj, fmt = (x) => x) => barChart(c(k), { title: k, items: Object.entries(obj).map(([l, o]) => ({ label: fmt(l), value: o.viewers ?? o })) });
      bars('dev', d.devices, (l) => label(DEVICES, l)); bars('os', d.os); bars('br', d.browsers); bars('net', d.networks); bars('src', d.sources, (l) => label(SOURCES, l));
      barChart(c('app'), { title: 'Installed app', items: Object.entries(d.installed || {}).map(([k, v]) => ({ label: k === 'yes' ? 'Installed app' : 'Browser', value: v })) });
    }
    if (tab === 'films') {
      out.innerHTML = `${head}<section class="panel"><h2>Films</h2>${d.films.length ? `<div class="table-wrap"><table class="data stack"><thead><tr><th>Film</th><th class="n">Viewers</th><th class="n">Plays</th><th class="n">vs previous</th><th class="n">Finish rate</th><th class="n">Average minutes</th><th class="n">Hours watched</th></tr></thead><tbody>
        ${d.films.map((f) => `<tr><td class="primary" data-label="Film">${esc(f.title)}</td><td class="n num" data-label="Viewers">${num(f.viewers)}</td><td class="n num" data-label="Plays">${num(f.plays)}</td><td class="n num" data-label="vs previous">${num(f.prevPlays)}</td><td class="n num" data-label="Finish rate">${f.finishRate ?? '—'}%</td><td class="n num" data-label="Average minutes">${f.avgMinutes ?? '—'}${f.runtimeMinutes ? ` <span class="soft">of ${f.runtimeMinutes}</span>` : ''}</td><td class="n num" data-label="Hours">${hours(f.seconds)}</td></tr>`).join('')}</tbody></table></div>` : '<div data-empty></div>'}
        <p class="chart-def">${esc(d.notes.play)} ${esc(d.notes.finish)}</p></section>
        ${Object.entries(d.retention).map(([id, r]) => `<section class="panel"><h2>Where people stop: ${esc(filmName(id))}</h2><div data-ret="${esc(id)}"></div><p class="chart-def">${esc(d.notes.retention)}</p></section>`).join('')}`;
      if (!d.films.length) empty(out.querySelector('[data-empty]'), 'No plays in this period.');
      for (const [id, r] of Object.entries(d.retention)) retention(out.querySelector(`[data-ret="${CSS.escape(id)}"]`), { title: `Retention for ${filmName(id)}`, ret: r.ret, plays: r.plays, runtimeMinutes: d.films.find((f) => f.id === id)?.runtimeMinutes });
    }
    if (tab === 'money') {
      out.innerHTML = `${head}<div class="grid-stats">${stat('Revenue', d.revenue.now, { prev: d.revenue.prev, format: money })}${stat('Payments', d.payments.now, { prev: d.payments.prev })}
        ${stat('Average per paying viewer', d.avgPerViewer, { format: money })}${stat('Paystack fees', d.fees, { format: money })}${stat('Refunded', d.refunds, { format: money })}</div>
        <section class="panel"><h2>Revenue per day</h2><div data-c="day"></div><p class="chart-def">${esc(d.notes.source)}</p></section>
        <div class="grid-2"><section class="panel"><h2>M-PESA and card</h2><div data-c="method"></div></section>
        <section class="panel"><h2>Why payments failed</h2><div data-c="fail"></div><p class="chart-def">${d.attempts} payment attempts in this period.</p></section></div>
        <section class="panel"><h2>Profit per film</h2>${d.byFilm.length ? `<div class="table-wrap"><table class="data stack"><thead><tr><th>Film</th><th class="n">Payments</th><th class="n">Revenue</th><th class="n">Paystack fees</th><th class="n">Bandwidth</th><th class="n">Bandwidth cost</th><th class="n">Profit</th></tr></thead><tbody>
          ${d.byFilm.map((f) => `<tr><td class="primary" data-label="Film">${esc(f.title || filmName(f.id))}</td><td class="n num" data-label="Payments">${num(f.n)}</td><td class="n num" data-label="Revenue">${money(f.cents)}</td><td class="n num" data-label="Fees">${money(f.fees)}</td><td class="n num" data-label="Bandwidth">${f.gb ?? 0} GB</td><td class="n num" data-label="Bandwidth cost">${money(f.bandwidthCents || 0)}</td><td class="n num" data-label="Profit"><strong>${money(f.profitCents)}</strong></td></tr>`).join('')}</tbody></table></div>` : '<p class="soft">No paid films in this period.</p>'}
          <p class="chart-def">${esc(d.notes.bandwidth)}</p></section>`;
      const c = (k) => out.querySelector(`[data-c="${k}"]`);
      lineChart(c('day'), { title: 'Revenue per day', points: d.byDay.map((p) => ({ label: p.date.slice(5), value: p.value })), format: (v) => money(v) });
      barChart(c('method'), { title: 'Revenue by method', items: Object.entries(d.byMethod).map(([k, o]) => ({ label: k === 'mpesa' ? 'M-PESA' : k === 'card' ? 'Card' : 'Promo', value: o.cents, sub: `${o.n} payments` })), format: (v) => money(v) });
      barChart(c('fail'), { title: 'Failures by reason', items: Object.entries(d.failures).map(([k, v]) => ({ label: REASONS[k] || k, value: v })), empty: 'No failed payments. Good.' });
    }
    if (tab === 'funnel') {
      out.innerHTML = `${head}<section class="panel"><h2>From visit to finished film</h2><div data-c="f"></div><p class="chart-def">${esc(d.notes.filter)} A play counts after 30 seconds; a finish at 90%.</p></section>`;
      funnel(out.querySelector('[data-c="f"]'), { title: 'Funnel', steps: d.steps, empty: 'No visits in this period yet.' });
    }
    if (tab === 'referrals') {
      out.innerHTML = `${head}<div class="grid-stats">${stat('Link clicks', d.clicks)}${stat('Friends who paid', d.conversions)}${stat('Credits given', d.creditsGiven, { note: money(d.valueGivenCents) })}${stat('Credits used', d.creditsUsed, { note: money(d.valueUsedCents) })}</div>
        <section class="panel"><h2>Top referrers (all time)</h2><div data-c="top"></div><p class="chart-def">${esc(d.notes.value)}</p></section>`;
      barChart(out.querySelector('[data-c="top"]'), { title: 'Top referrers', items: d.top.map((t) => ({ label: t.name, value: t.conversions, sub: `${t.clicks} clicks` })), empty: 'No referrals have led to a payment yet.' });
    }
    if (tab === 'health') {
      const t = d.totals;
      out.innerHTML = `${head}<div class="grid-stats">${stat('Viewing sessions', t.sessions)}${stat('Slow starts', t.slowStarts, { note: t.sessions ? `${Math.round((t.slowStarts / t.sessions) * 100)}% of sessions` : '' })}${stat('Stalls', t.stalls)}${stat('Playback errors', t.errors)}${stat('Average start', t.avgStartMs ? Math.round(t.avgStartMs / 100) / 10 : 0, { format: (v) => `${v} s` })}</div>
        <div class="grid-2"><section class="panel"><h2>Slow starts by network</h2><div data-c="net"></div></section><section class="panel"><h2>Slow starts by device</h2><div data-c="dev"></div></section>
        <section class="panel"><h2>Stalls per session by network</h2><div data-c="stall"></div></section><section class="panel"><h2>Slow starts by county</h2><div data-c="cnt"></div></section></div>
        <p class="chart-def">${esc(d.notes.slow)}</p>`;
      const c = (k) => out.querySelector(`[data-c="${k}"]`);
      const pct = (v) => `${v}%`;
      barChart(c('net'), { title: 'Slow starts by network', items: Object.entries(d.byNetwork).map(([k, o]) => ({ label: k, value: o.slowPct, sub: `${o.sessions} sessions` })), format: pct, empty: 'No slow starts.' });
      barChart(c('dev'), { title: 'Slow starts by device', items: Object.entries(d.byDevice).map(([k, o]) => ({ label: label(DEVICES, k), value: o.slowPct, sub: `${o.sessions} sessions` })), format: pct, empty: 'No slow starts.' });
      barChart(c('stall'), { title: 'Stalls per session', items: Object.entries(d.byNetwork).map(([k, o]) => ({ label: k, value: o.stallsPerSession })), format: (v) => String(v), empty: 'No stalls.' });
      barChart(c('cnt'), { title: 'Slow starts by county', items: Object.entries(d.byCounty).filter(([k]) => k).map(([k, o]) => ({ label: county(k), value: o.slowPct, sub: `${o.sessions} sessions` })), format: pct, empty: 'No slow starts.' });
    }
    if (tab === 'map') await drawMaps(d, head);
  }

  async function drawMaps(d, head) {
    const pop = await population();
    let source = 'estimated', metric = 'viewers', kind = 'ke';
    out.innerHTML = `${head}<section class="panel"><header><h2>Audience map</h2>
      <div class="switch-row"><div class="seg" role="group" aria-label="Map"><button type="button" data-k="ke" aria-pressed="true">Kenya</button><button type="button" data-k="world" aria-pressed="false">World</button></div>
      <div class="seg" role="group" aria-label="Location source" data-src-group><button type="button" data-s="told" aria-pressed="false">Told us</button><button type="button" data-s="estimated" aria-pressed="true">Estimated from network</button></div>
      <select class="select" data-m aria-label="Measure" style="width:auto;min-height:44px"><option value="viewers">Viewers</option><option value="plays">Plays</option><option value="hours">Hours watched</option><option value="revenue">Revenue</option><option value="per100k">Viewers per 100,000 people</option></select></div></header>
      <p class="small" data-cov></p><div data-map></div><p class="chart-def" data-note></p></section>
      <section class="panel"><h2>Diaspora: top countries outside Kenya</h2><div data-dia></div></section>`;
    const draw = async () => {
      const isKe = kind === 'ke';
      out.querySelector('[data-src-group]').hidden = !isKe;
      out.querySelector('[data-m] option[value="per100k"]').hidden = !isKe;
      if (!isKe && metric === 'per100k') metric = 'viewers';
      const src = isKe ? (source === 'told' ? d.told : d.estimated) : d.countries;
      const values = {};
      let unknown = 0;
      for (const [k, o] of Object.entries(src)) {
        let v = metric === 'hours' ? hours(o.seconds) : metric === 'per100k' ? (pop.counties[k] ? Math.round((o.viewers / pop.counties[k]) * 1e5 * 10) / 10 : 0) : o[metric] || 0;
        if (metric === 'revenue') v = (isKe ? d.revenueByCounty[k] : d.revenueByCountry[k]) || 0;
        if (k === 'unknown' || (isKe && !k)) unknown += v; else values[k] = v;
      }
      if (metric === 'revenue') {
        const r = isKe ? d.revenueByCounty : d.revenueByCountry;
        for (const [k, v] of Object.entries(r)) if (k !== 'unknown') values[k] = v;
        if (isKe) unknown = r.unknown || 0;
      }
      const fmt = metric === 'revenue' ? (v) => money(v) : metric === 'per100k' ? (v) => String(v) : (v) => num(v);
      out.querySelector('[data-cov]').innerHTML = isKe ? `<strong>Told us</strong> covers ${d.coverage.toldPct}% of Kenyan viewing; <strong>estimated</strong> places ${d.coverage.estimatedPct}%. The two are never blended.` : '';
      out.querySelector('[data-note]').textContent = isKe ? (source === 'told' ? d.notes.told : d.notes.estimated) + (metric === 'per100k' ? ` Population: ${pop.source}` : '') : 'Countries are estimated from the network.';
      await renderMap(out.querySelector('[data-map]'), {
        kind, values, format: fmt, metric: out.querySelector('[data-m]').selectedOptions[0].textContent, title: `${metric} by ${isKe ? 'county' : 'country'}`,
        unknown: isKe && metric !== 'per100k' ? unknown : undefined, selected: isKe ? state.county : state.country,
        onSelect: (id) => {
          if (!isKe && id === 'KE') { kind = 'ke'; out.querySelectorAll('[data-k]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.k === 'ke'))); draw(); return; }
          // Click to filter the whole dashboard to that place.
          if (isKe) { state.county = id || ''; form.county.value = state.county; } else { state.country = id || ''; form.country.value = state.country; }
          sessionStorage.setItem('ld-an', JSON.stringify(state));
          location.hash = '#/analytics/audience';
        },
      });
    };
    out.querySelectorAll('[data-k]').forEach((b) => b.addEventListener('click', () => { kind = b.dataset.k; out.querySelectorAll('[data-k]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); draw(); }));
    out.querySelectorAll('[data-s]').forEach((b) => b.addEventListener('click', () => { source = b.dataset.s; out.querySelectorAll('[data-s]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); draw(); }));
    out.querySelector('[data-m]').addEventListener('change', (e) => { metric = e.target.value; draw(); });
    const dia = await Promise.all(Object.entries(d.countries).filter(([k]) => k !== 'KE' && k !== 'XX').map(async ([k, o]) => ({ label: await countryName(k), value: o.viewers, sub: `${o.plays} plays` })));
    barChart(out.querySelector('[data-dia]'), { title: 'Diaspora', items: dia, empty: 'No viewers outside Kenya in this period.' });
    await draw();
  }
  await draw();
}
