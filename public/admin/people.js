// People: search, profiles with purchases, credits, devices and (with consent) viewing history;
// grant or remove access and credits, block, notes, export or delete their data.
import { adm, esc, icon, money, dt, date, ago, badge, county, errorBox, loading, confirmDialog, act, toast, REASONS } from './ui.js';
import { createTable } from './table.js';

export async function render(ctx) {
  if (ctx.params[0]) return profile(ctx, ctx.params[0]);
  ctx.main.innerHTML = '<section class="panel"><header><h2>People</h2></header><div data-table></div></section>';
  createTable(ctx.main.querySelector('[data-table]'), {
    id: 'people', csv: 'people', searchPlaceholder: 'Phone number, email or name',
    filters: [{ key: 'filter', label: 'Show', options: [['paying', 'Paying viewers'], ['blocked', 'Blocked']] }],
    columns: [
      { key: 'name', label: 'Name', render: (r) => `<a href="#/people/${esc(r.uid)}">${esc(r.name || r.email || 'Viewer')}</a>${r.blocked ? ' <span class="badge badge--bad">Blocked</span>' : ''}` },
      { key: 'phone', label: 'Phone', render: (r) => esc(r.phone ? `0${r.phone.slice(3)}` : '—') },
      { key: 'email', label: 'Email', render: (r) => esc(r.email || '—') },
      { key: 'paidCount', label: 'Films bought', num: true },
      { key: 'paidCents', label: 'Spent', num: true, render: (r) => money(r.paidCents), csvValue: (r) => r.paidCents / 100 },
      { key: 'credits', label: 'Credits', num: true },
      { key: 'createdAt', label: 'Joined', render: (r) => date(r.createdAt), csvValue: (r) => new Date(r.createdAt || 0).toISOString() },
    ],
    rowHref: (r) => `#/people/${r.uid}`, rowId: (r) => r.uid,
    bulk: ctx.me.perms.includes('people') ? [{ label: 'Block', action: async (rows) => {
      const ok = await confirmDialog({ title: `Block ${rows.length} people?`, body: `<p>Blocked people cannot pay, use credits or watch, and they are signed out on every device straight away.</p><ul>${rows.slice(0, 10).map((r) => `<li>${esc(r.name || r.email || r.phone || r.uid)}</li>`).join('')}${rows.length > 10 ? `<li>and ${rows.length - 10} more</li>` : ''}</ul>`, confirm: `Block ${rows.length}`, danger: true, fields: '<div class="field"><label for="bk-r">Reason</label><input class="input" id="bk-r" name="reason" maxlength="200"></div>' });
      if (!ok) return false;
      for (const r of rows) await adm(`/people/${encodeURIComponent(r.uid)}/block`, { method: 'POST', body: { blocked: true, reason: ok.reason } }).catch((e) => toast(e.message));
      toast('Blocked');
      return true;
    } }] : null,
    empty: 'No people found.',
    fetch: async ({ cursor, q, filters }) => {
      const p = new URLSearchParams({ ...(q ? { q } : {}), ...(filters.filter ? { filter: filters.filter } : {}), ...(cursor ? { cursor } : {}) });
      const r = await adm(`/people?${p}`);
      return { rows: r.people, next: r.next };
    },
  });
}

async function profile({ main, me, setTitle }, uid) {
  loading(main);
  let d, films = [];
  try { [d, films] = await Promise.all([adm(`/people/${encodeURIComponent(uid)}`), adm('/films').then((r) => r.films).catch(() => [])]); } catch (e) { main.innerHTML = errorBox(e); return; }
  const p = d.person;
  setTitle(p.name || p.email || 'Viewer');
  const owner = me.perms.includes('people.delete');
  main.innerHTML = `<div class="actions"><a class="btn btn--quiet btn--small" href="#/people">${icon('arrow-left')}People</a><span class="spacer"></span>
    <button class="btn btn--quiet btn--small" type="button" data-export>${icon('download')}Export their data</button>
    <button class="btn btn--quiet btn--small" type="button" data-block>${p.blocked ? 'Unblock' : 'Block'}</button>
    ${owner ? `<button class="btn btn--quiet btn--small" type="button" data-del style="--btn-fg:var(--bad);--btn-line:var(--bad)">${icon('trash')}Delete</button>` : ''}</div>
  <div class="grid-2">
    <section class="panel"><h2>${esc(p.name || 'Viewer')} ${p.blocked ? '<span class="badge badge--bad">Blocked</span>' : ''}</h2>
      <dl class="kv"><dt>Phone</dt><dd class="num">${esc(p.phone ? `0${p.phone.slice(3)}` : '—')}</dd><dt>Email</dt><dd>${esc(p.email || 'Not saved to an account')}</dd>
      <dt>Signs in with</dt><dd>${esc(p.providers.map((x) => ({ 'google.com': 'Google', password: 'Email and password' }[x] || x)).join(', ') || 'This browser only')}</dd>
      <dt>County</dt><dd>${esc(p.county ? county(p.county) : 'Not told')}</dd>
      <dt>Viewing linked</dt><dd>${p.consent === true ? 'Yes' : p.consent === false ? 'No, private' : 'Not asked yet'}</dd>
      <dt>Spent</dt><dd class="num">${money(p.paidCents)} on ${p.paidCount} film${p.paidCount === 1 ? '' : 's'}</dd>
      <dt>Free credits</dt><dd class="num">${p.credits}</dd><dt>Joined</dt><dd>${date(p.createdAt)}</dd><dt>Last sign-in</dt><dd>${ago(p.lastSignIn)}</dd>
      ${p.blocked && p.blockedReason ? `<dt>Blocked because</dt><dd>${esc(p.blockedReason)}</dd>` : ''}</dl></section>
    <section class="panel"><header><h2>Access</h2><button class="btn btn--quiet btn--small" type="button" data-grant>${icon('plus')}Give access</button></header>
      ${d.access.length ? `<div class="feed">${d.access.map((a) => `<div><strong>${esc(a.film)}</strong>${a.revoked ? '<span class="badge">Removed</span>' : `<button class="btn btn--quiet btn--small" type="button" data-revoke="${esc(a.filmId)}" data-title="${esc(a.film)}">Remove</button>`}
        <span class="soft">${esc({ payment: 'Paid', credit: 'Free credit', admin: 'Given by staff', promo: 'Promo code' }[a.source] || a.source)} · ${date(a.grantedAt)} · ${a.untilFilm ? 'until the film leaves' : a.expiresAt ? `until ${date(a.expiresAt)}` : 'no end date'}</span></div>`).join('')}</div>` : '<p class="soft">No films yet.</p>'}</section>
    <section class="panel"><header><h2>Credits</h2><button class="btn btn--quiet btn--small" type="button" data-credits>${icon('plus')}Adjust credits</button></header>
      ${d.credits.length ? `<div class="table-wrap"><table class="data stack"><thead><tr><th>Source</th><th>Status</th><th>Expires</th><th>Used on</th></tr></thead><tbody>${d.credits.map((c) => `<tr><td data-label="Source" class="primary">${esc(c.source)}</td><td data-label="Status">${esc(c.status)}</td><td data-label="Expires">${date(c.expiresAt)}</td><td data-label="Used on">${esc(c.usedOn || '—')}</td></tr>`).join('')}</tbody></table></div>` : '<p class="soft">No credits.</p>'}
      ${me.role === 'support' ? '<p class="small soft">Support can give up to 5 credits per person per day.</p>' : ''}</section>
    <section class="panel"><h2>Payments</h2>
      ${d.payments.length ? `<div class="table-wrap"><table class="data stack"><thead><tr><th>Reference</th><th>Film</th><th class="n">Amount</th><th>Status</th><th>When</th></tr></thead><tbody>${d.payments.map((x) => `<tr data-href="#/payments/${esc(x.ref)}"><td class="primary mono" data-label="Reference"><a href="#/payments/${esc(x.ref)}">${esc(x.ref)}</a></td><td data-label="Film">${esc(x.film)}</td><td class="n num" data-label="Amount">${money(x.amountCents)}</td><td data-label="Status">${badge(x.status)}${x.failureReason ? ` <span class="small soft">${esc(REASONS[x.failureReason] || x.failureReason)}</span>` : ''}</td><td data-label="When">${dt(x.at)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="soft">No payments.</p>'}</section>
    <section class="panel"><h2>Devices and viewing</h2>
      ${p.consent === true ? `${d.devices.length ? `<ul>${d.devices.map((x) => `<li>${esc(x.label)} <span class="soft small">last ${ago(x.lastSeen)}</span></li>`).join('')}</ul>` : ''}
        ${d.viewing.length ? `<div class="feed">${d.viewing.map((v) => `<div><strong>${esc(v.film)}</strong><span class="num">${v.minutes} min${v.finished ? ' · finished' : ''}</span><span class="soft">${dt(v.at)} · ${esc(v.device || '')} · ${esc(county(v.place))}</span></div>`).join('')}</div>` : '<p class="soft">No viewing yet.</p>'}`
        : `<p class="soft">${icon('eye-off')} This viewer has not agreed to link their viewing to their account, so it is counted anonymously and is not shown here.</p>`}</section>
    <section class="panel"><h2>Staff notes</h2>
      <form class="grid" data-note><div class="field"><label for="pn-text">Add a note</label><textarea class="textarea" id="pn-text" maxlength="1000" rows="2"></textarea></div><button class="btn btn--quiet btn--small" type="submit" style="justify-self:start">Add note</button></form>
      <div class="feed" data-notes>${d.notes.map((n) => `<div><span>${esc(n.text)}</span><span></span><span class="soft">${esc(n.by)} · ${dt(n.at)}</span></div>`).join('') || '<p class="soft">No notes.</p>'}</div></section>
  </div>`;
  const reload = () => profile({ main, me, setTitle }, uid);
  main.querySelector('[data-grant]').addEventListener('click', async () => {
    const ok = await confirmDialog({ title: 'Give access to a film', body: `<p>${esc(p.name || 'This viewer')} will be able to watch the film straight away. This is logged.</p>`, confirm: 'Give access',
      fields: `<div class="field"><label for="g-film">Film</label><select class="select" id="g-film" name="filmId">${films.map((f) => `<option value="${esc(f.id)}">${esc(f.title)}</option>`).join('')}</select></div>
        <div class="field"><label for="g-days">For how many days</label><input class="input" id="g-days" name="days" type="number" min="1" max="365" placeholder="Empty: the normal access period"></div>
        <div class="field"><label for="g-r">Reason</label><input class="input" id="g-r" name="reason" maxlength="200"></div>` });
    if (ok) { await act(null, () => adm(`/people/${encodeURIComponent(uid)}/grant`, { method: 'POST', body: { filmId: ok.filmId, days: ok.days ? Number(ok.days) : null, reason: ok.reason } }), 'Access given'); reload(); }
  });
  main.querySelectorAll('[data-revoke]').forEach((b) => b.addEventListener('click', async () => {
    const ok = await confirmDialog({ title: `Remove access to ${b.dataset.title}?`, body: '<p>They will not be able to start the film again. Any payment stays recorded; refund it separately if needed.</p>', confirm: 'Remove access', danger: true, fields: '<div class="field"><label for="rv-r">Reason</label><input class="input" id="rv-r" name="reason" maxlength="200"></div>' });
    if (ok) { await act(b, () => adm(`/people/${encodeURIComponent(uid)}/revoke`, { method: 'POST', body: { filmId: b.dataset.revoke, reason: ok.reason } }), 'Access removed'); reload(); }
  }));
  main.querySelector('[data-credits]').addEventListener('click', async () => {
    const ok = await confirmDialog({ title: 'Adjust credits', body: '<p>Use a positive number to give credits and a negative number to remove unused ones. Credits expire after the period set in Business rules.</p>', confirm: 'Apply',
      fields: '<div class="field"><label for="cr-n">Credits</label><input class="input num" id="cr-n" name="count" type="number" min="-50" max="50" value="1"></div><div class="field"><label for="cr-r">Reason (required)</label><input class="input" id="cr-r" name="reason" maxlength="200" required></div>' });
    if (ok) { await act(null, () => adm(`/people/${encodeURIComponent(uid)}/credits`, { method: 'POST', body: { count: Number(ok.count), reason: ok.reason } }), 'Credits updated'); reload(); }
  });
  main.querySelector('[data-block]').addEventListener('click', async (e) => {
    const block = !p.blocked;
    const ok = await confirmDialog({ title: block ? `Block ${p.name || 'this viewer'}?` : 'Unblock?', body: block ? '<p>They will not be able to pay, use credits, invite friends or watch. They are signed out on every device straight away. Their records are kept.</p>' : '<p>They will be able to pay and watch again.</p>', confirm: block ? 'Block' : 'Unblock', danger: block, fields: block ? '<div class="field"><label for="bl-r">Reason</label><input class="input" id="bl-r" name="reason" maxlength="200"></div>' : '' });
    if (ok) { await act(e.currentTarget, () => adm(`/people/${encodeURIComponent(uid)}/block`, { method: 'POST', body: { blocked: block, reason: ok.reason } }), block ? 'Blocked' : 'Unblocked'); reload(); }
  });
  main.querySelector('[data-export]').addEventListener('click', async (e) => {
    const data = await act(e.currentTarget, () => adm(`/people/${encodeURIComponent(uid)}/export`));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    a.download = `lumendeo-person-${uid}.json`;
    a.click();
  });
  main.querySelector('[data-del]')?.addEventListener('click', async (e) => {
    const ok = await confirmDialog({ title: 'Delete this person permanently?', body: '<p>This removes their name, email, phone, films, credits, invite link, notes and viewing history, and deletes their sign-in. Payment records are kept without their name, as sales records. This cannot be undone.</p>', confirm: 'Delete permanently', danger: true, typeToConfirm: 'DELETE' });
    if (ok) { await act(e.currentTarget, () => adm(`/people/${encodeURIComponent(uid)}`, { method: 'DELETE', body: { confirm: 'DELETE' } }), 'Deleted'); location.hash = '#/people'; }
  });
  main.querySelector('[data-note]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const t = e.target.querySelector('textarea');
    if (!t.value.trim()) return;
    await act(e.target.querySelector('button'), () => adm(`/people/${encodeURIComponent(uid)}/note`, { method: 'POST', body: { text: t.value.trim() } }), 'Note added');
    reload();
  });
}
