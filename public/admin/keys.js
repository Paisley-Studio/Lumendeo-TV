// Keys and health. Secrets are write-only: the panel shows only the last four characters,
// who changed them and when. Blank fields keep the stored value.
import { adm, esc, icon, dt, ago, errorBox, loading, act, toast } from './ui.js';

export async function render({ main }) {
  loading(main);
  let keys, health;
  try { [keys, health] = await Promise.all([adm('/keys'), adm('/health')]); } catch (e) { main.innerHTML = errorBox(e); return; }
  const P = keys.providers;
  const card = (id) => {
    const p = P[id];
    return `<section class="panel key-card" aria-labelledby="k-${id}"><header><h2 id="k-${id}">${esc(p.label)}</h2>
      ${p.complete ? `<span class="badge badge--good">${icon('check')}Saved</span>` : '<span class="badge badge--bad">Not set up</span>'}
      ${id === 'paystack' && p.mode ? `<span class="badge ${p.mode === 'live' ? 'badge--light' : ''}">${p.mode === 'live' ? 'Live mode: real money' : 'Test mode'}</span>` : ''}</header>
      <form class="form-grid" data-card="${id}" autocomplete="off">
        ${Object.entries(p.fields).map(([name, f]) => `<div class="field"><label for="k-${id}-${name}">${esc(f.label)}</label>
          ${f.multiline ? `<textarea class="textarea mono" id="k-${id}-${name}" name="${name}" rows="4" spellcheck="false" placeholder="${esc(f.placeholder)}"></textarea>`
            : `<input class="input mono" id="k-${id}-${name}" name="${name}" ${f.secret ? 'type="password"' : ''} spellcheck="false" autocomplete="off" placeholder="${esc(f.placeholder)}" value="${f.secret ? '' : esc(f.plain || '')}">`}
          <span class="hint">${f.set ? (f.secret ? `Saved, ending in …${esc(f.last4)}. Leave blank to keep it.` : 'Saved.') : `Expected format: ${esc(f.placeholder.split('\n')[0])}`}</span></div>`).join('')}
        <p class="small soft">${p.updatedAt ? `Last changed by ${esc(p.updatedBy)} ${ago(p.updatedAt)}.` : 'Never saved.'} ${p.lastTest ? `Last test ${p.lastTest.ok ? 'passed' : 'failed'} ${ago(p.lastTest.at)}.` : ''}</p>
        <div data-result></div>
        <div class="actions"><button class="btn" type="submit">Save</button><button class="btn btn--quiet" type="button" data-test>${icon('refresh')}Test connection</button></div>
      </form></section>`;
  };
  main.innerHTML = `<div class="notice">${icon('shield')}<span>Keys are encrypted before they are stored and can never be read back, only replaced. Saving needs a sign-in within the last 5 minutes. Every change is written to the audit log without the value.</span></div>
    <div class="grid-3">${card('paystack')}${card('aws')}${card('cloudfront')}</div>
    <div class="grid-2">
      <section class="panel"><h2>Payments and webhook</h2><dl class="kv">
        <dt>Webhook URL</dt><dd class="mono">${esc(health.webhook.url)}<br><span class="small soft">Paste this in Paystack &gt; Settings &gt; API keys and webhooks.</span></dd>
        <dt>Last notification</dt><dd>${health.webhook.lastAt ? `${ago(health.webhook.lastAt)} (${esc(health.webhook.lastEvent)})` : 'None received yet'}</dd>
        <dt>Refused notifications</dt><dd>${health.webhook.rejected ? `${health.webhook.rejected}, last ${ago(health.webhook.lastRejectedAt)}` : 'None'}</dd>
        <dt>Waiting over 15 minutes</dt><dd>${health.payments.stuckPending} payment${health.payments.stuckPending === 1 ? '' : 's'}${health.payments.stuckPending ? ' (re-checked nightly; you can re-check from Payments)' : ''}</dd>
        <dt>Nightly check</dt><dd>${health.reconcile ? (health.reconcile.ok ? `Payments and reports agree for ${esc(health.reconcile.date)}` : health.reconcile.error ? esc(health.reconcile.error) : `Mismatch for ${esc(health.reconcile.date)}: see Overview`) : 'Not run yet'}</dd></dl></section>
      <section class="panel"><h2>Storage, database and Worker</h2><dl class="kv">
        <dt>Storage</dt><dd>${health.storage.configured ? 'Configured' : 'Not configured'}${health.storage.cloudfront ? ` · last test ${health.storage.cloudfront.ok ? 'passed' : 'failed'}` : ''}</dd>
        <dt>Database</dt><dd>${health.database.ok ? `${icon('check')} Reachable` : 'Unreachable'}</dd>
        <dt>Worker requests today</dt><dd class="num">${health.usage ? `about ${health.usage.requests.toLocaleString()} (free plan: 100,000 a day)` : 'Not measured yet'}</dd></dl>
        <h3>Recent Worker errors</h3>${health.errors.length ? `<div class="feed">${health.errors.map((e) => `<div><span class="mono">${esc(e.route)}</span><span class="num">×${e.count}</span><span class="soft">${esc(e.message)} · ${dt(e.at)}</span></div>`).join('')}</div>` : `<p>${icon('check')} No errors.</p>`}</section>
    </div>`;
  main.querySelectorAll('[data-card]').forEach((form) => {
    const id = form.dataset.card;
    const result = form.querySelector('[data-result]');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const body = Object.fromEntries([...new FormData(form)].filter(([, v]) => String(v).trim()));
      if (!Object.keys(body).length) { toast('Nothing to save: every field is blank.'); return; }
      try {
        const r = await act(form.querySelector('[type=submit]'), () => adm(`/keys/${id}`, { method: 'PUT', body }));
        result.innerHTML = `<div class="notice notice--good">${icon('check')}<span>Saved ${r.changed.length} field${r.changed.length === 1 ? '' : 's'}. Press Test connection to check them.</span></div>`;
        form.querySelectorAll('[type=password], textarea').forEach((i) => { i.value = ''; });
      } catch (err) { result.innerHTML = errorBox(err); }
    });
    form.querySelector('[data-test]').addEventListener('click', async (e) => {
      try {
        const r = await act(e.currentTarget, () => adm(`/keys/${id}/test`, { method: 'POST' }));
        result.innerHTML = `<div class="notice notice--${r.ok ? 'good' : 'bad'}">${icon(r.ok ? 'check' : 'alert')}<span>${esc(r.message)}</span></div>`;
      } catch (err) { result.innerHTML = errorBox(err); }
    });
  });
}
