// Promo codes with limits and expiry; referral leaderboard; suspicious patterns.
import { adm, esc, icon, money, dt, errorBox, loading, confirmDialog, act } from './ui.js';

const localInput = (ms) => (ms ? new Date(ms + 3 * 3600e3).toISOString().slice(0, 16) : '');
const fromLocal = (v) => (v ? Date.parse(`${v}:00+03:00`) : null);

export async function render({ main, me }) {
  loading(main);
  let promos, refs, films = [];
  try {
    [promos, refs, films] = await Promise.all([adm('/promos'), me.perms.includes('referrals') ? adm('/referrals') : null, adm('/films').then((r) => r.films).catch(() => [])]);
  } catch (e) { main.innerHTML = errorBox(e); return; }
  const filmTitle = (id) => films.find((f) => f.id === id)?.title || 'Any film';
  main.innerHTML = `<section class="panel"><header><h2>Promo codes</h2><button class="btn btn--small" type="button" data-new>${icon('plus')}New code</button></header>
    ${promos.promos.length ? `<div class="table-wrap"><table class="data stack"><thead><tr><th>Code</th><th>Discount</th><th>Film</th><th class="n">Used</th><th>Expires</th><th>Status</th><th></th></tr></thead><tbody>
    ${promos.promos.map((p) => `<tr><td class="primary mono" data-label="Code">${esc(p.code)}</td><td data-label="Discount">${p.kind === 'percent' ? `${p.value}%${p.value === 100 ? ' (free)' : ''}` : money(p.value)}</td><td data-label="Film">${esc(filmTitle(p.filmId))}</td>
      <td class="n num" data-label="Used">${p.uses || 0}${p.maxUses ? ` / ${p.maxUses}` : ''}</td><td data-label="Expires">${p.expiresAt ? dt(p.expiresAt) : 'Never'}</td>
      <td data-label="Status">${p.active ? (p.expiresAt && p.expiresAt < Date.now() ? '<span class="badge">Expired</span>' : '<span class="badge badge--good">Active</span>') : '<span class="badge">Off</span>'}</td>
      <td data-label=""><button class="btn btn--quiet btn--small" type="button" data-toggle="${esc(p.code)}" data-on="${p.active ? 1 : 0}">${p.active ? 'Turn off' : 'Turn on'}</button></td></tr>`).join('')}</tbody></table></div>`
    : '<p class="soft">No promo codes yet. A 100% code unlocks a film without payment, counted against its use limit.</p>'}</section>
  ${refs ? `<div class="grid-2"><section class="panel"><h2>Referral leaderboard</h2>
    ${refs.leaderboard.length ? `<div class="table-wrap"><table class="data stack"><thead><tr><th>Referrer</th><th class="n">Clicks</th><th class="n">Friends who paid</th><th class="n">Credits</th><th></th></tr></thead><tbody>
      ${refs.leaderboard.map((r) => `<tr><td class="primary" data-label="Referrer">${r.uid ? `<a href="#/people/${esc(r.uid)}">${esc(r.name)}</a>` : esc(r.name)} <span class="mono soft small">${esc(r.code)}</span></td><td class="n num" data-label="Clicks">${r.clicks}</td><td class="n num" data-label="Paid">${r.conversions}</td><td class="n num" data-label="Credits">${r.creditsEarned}</td>
      <td><button class="btn btn--quiet btn--small" type="button" data-ref="${esc(r.code)}" data-off="${r.disabled ? 1 : 0}">${r.disabled ? 'Enable' : 'Disable'}</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="soft">No referral links yet.</p>'}</section>
    <section class="panel"><h2>Unusual referral patterns</h2><p class="small soft">Last 30 days. A credit costs you ${money(refs.creditValueCents)} only if it is used.</p>
      ${refs.flags.length ? `<div class="alert-list">${refs.flags.map((f) => `<div class="alert-item">${icon('alert')}<span><strong class="mono">${esc(f.code)}</strong>: ${esc(f.message)}</span><span></span></div>`).join('')}</div>` : `<p>${icon('check')} Nothing unusual.</p>`}</section></div>` : ''}`;
  const reload = () => render({ main, me });
  main.querySelector('[data-new]').addEventListener('click', async () => {
    const ok = await confirmDialog({ title: 'New promo code', body: '', confirm: 'Create code',
      fields: `<div class="form-grid form-grid--2"><div class="field"><label for="pc-code">Code</label><input class="input mono" id="pc-code" name="code" maxlength="24" pattern="[A-Za-z0-9]+" required placeholder="EASTER"></div>
      <div class="field"><label for="pc-kind">Discount type</label><select class="select" id="pc-kind" name="kind"><option value="percent">Percent off</option><option value="fixed">KES off</option></select></div>
      <div class="field"><label for="pc-val">Amount</label><input class="input num" id="pc-val" name="value" type="number" min="1" value="100"><span class="hint">100% makes the film free.</span></div>
      <div class="field"><label for="pc-film">Film</label><select class="select" id="pc-film" name="filmId"><option value="">Any film</option>${films.map((f) => `<option value="${esc(f.id)}">${esc(f.title)}</option>`).join('')}</select></div>
      <div class="field"><label for="pc-max">Use limit</label><input class="input num" id="pc-max" name="maxUses" type="number" min="1" placeholder="No limit"></div>
      <div class="field"><label for="pc-exp">Expires (Nairobi time)</label><input class="input" id="pc-exp" name="expiresAt" type="datetime-local"></div>
      <label class="choice wide"><input type="checkbox" name="oncePerViewer" checked><span>Once per viewer</span></label></div>` });
    if (!ok) return;
    const value = Number(ok.value);
    await act(null, () => adm('/promos', { method: 'POST', body: { code: ok.code, kind: ok.kind, value: ok.kind === 'fixed' ? Math.round(value * 100) : value, filmId: ok.filmId || null, maxUses: ok.maxUses ? Number(ok.maxUses) : null, expiresAt: fromLocal(ok.expiresAt), oncePerViewer: ok.oncePerViewer } }), 'Code created');
    reload();
  });
  main.querySelectorAll('[data-toggle]').forEach((b) => b.addEventListener('click', async () => { await act(b, () => adm(`/promos/${encodeURIComponent(b.dataset.toggle)}`, { method: 'PATCH', body: { active: b.dataset.on !== '1' } }), 'Updated'); reload(); }));
  main.querySelectorAll('[data-ref]').forEach((b) => b.addEventListener('click', async () => {
    const off = b.dataset.off !== '1';
    const ok = await confirmDialog({ title: off ? `Disable referral link ${b.dataset.ref}?` : 'Enable this link?', body: off ? '<p>Friends who pay through this link will no longer earn the referrer credits. Credits already given are kept.</p>' : '<p>Payments through this link will earn credits again.</p>', confirm: off ? 'Disable' : 'Enable', danger: off });
    if (ok) { await act(b, () => adm(`/referrals/${encodeURIComponent(b.dataset.ref)}`, { method: 'PATCH', body: { disabled: off } }), 'Updated'); reload(); }
  }));
}
