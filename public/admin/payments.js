// Payments: search by phone, name or reference; timeline; re-check with Paystack; refunds; failure reasons.
import { adm, esc, icon, money, dt, badge, county, errorBox, loading, confirmDialog, act, toast, REASONS } from './ui.js';
import { createTable } from './table.js';

export async function render(ctx) {
  if (ctx.params[0]) return detail(ctx, ctx.params[0]);
  ctx.main.innerHTML = '<section class="panel"><header><h2>Payments</h2></header><div data-table></div></section>';
  createTable(ctx.main.querySelector('[data-table]'), {
    id: 'payments', csv: 'payments', searchPlaceholder: 'Phone number, name or reference (LD…)',
    filters: [
      { key: 'status', label: 'Status', options: [['paid', 'Paid'], ['pending', 'Waiting'], ['failed', 'Failed'], ['refunded', 'Refunded'], ['review', 'Needs review']] },
      { key: 'method', label: 'Method', options: [['mpesa', 'M-PESA'], ['card', 'Card'], ['free', 'Promo']] },
    ],
    columns: [
      { key: 'ref', label: 'Reference', render: (r) => `<a class="mono" href="#/payments/${esc(r.ref)}">${esc(r.ref)}</a>` },
      { key: 'name', label: 'Name', render: (r) => esc(r.name || '—') },
      { key: 'phone', label: 'Phone', render: (r) => esc(r.phone ? `0${r.phone.slice(3)}` : '—') },
      { key: 'film', label: 'Film' },
      { key: 'amountCents', label: 'Amount', num: true, render: (r) => money(r.amountCents), csvValue: (r) => r.amountCents / 100 },
      { key: 'method', label: 'Method', render: (r) => ({ mpesa: 'M-PESA', card: 'Card', free: 'Promo' }[r.method] || r.method) },
      { key: 'status', label: 'Status', render: (r) => `${badge(r.status)}${r.failureReason ? ` <span class="small soft">${esc(REASONS[r.failureReason] || r.failureReason)}</span>` : ''}`, csvValue: (r) => r.status },
      { key: 'createdAt', label: 'Started', render: (r) => dt(r.createdAt), csvValue: (r) => new Date(r.createdAt).toISOString() },
    ],
    rowHref: (r) => `#/payments/${r.ref}`, rowId: (r) => r.ref,
    bulk: ctx.me.perms.includes('recheck') ? [{ label: 'Re-check with Paystack', action: async (rows) => {
      const pend = rows.filter((r) => ['pending', 'failed'].includes(r.status));
      const ok = await confirmDialog({ title: `Re-check ${pend.length} payments?`, body: `<p>Each waiting or failed payment is checked with Paystack. If Paystack confirms it, access is granted. Paid and refunded payments are skipped (${rows.length - pend.length}).</p>`, confirm: 'Re-check' });
      if (!ok) return false;
      let fixed = 0;
      for (const r of pend) { const x = await adm(`/payments/${encodeURIComponent(r.ref)}/recheck`, { method: 'POST' }).catch(() => null); if (x?.status === 'paid') fixed++; }
      toast(`${fixed} confirmed as paid`);
      return true;
    } }] : null,
    empty: 'No payments found.',
    fetch: async ({ cursor, q, filters }) => {
      const p = new URLSearchParams({ ...(q ? { q } : {}), ...(filters.status ? { status: filters.status } : {}), ...(filters.method ? { method: filters.method } : {}), ...(cursor ? { cursor } : {}) });
      const r = await adm(`/payments?${p}`);
      return { rows: r.payments, next: r.next };
    },
  });
}

async function detail({ main, me, setTitle }, ref) {
  loading(main);
  let d;
  try { d = await adm(`/payments/${encodeURIComponent(ref)}`); } catch (e) { main.innerHTML = errorBox(e); return; }
  const p = d.payment;
  setTitle(`Payment ${ref}`);
  const refundable = d.canRefund && p.status === 'paid' && p.amountCents > 0 && (!p.refund || p.refund.status === 'failed');
  main.innerHTML = `<div class="actions"><a class="btn btn--quiet btn--small" href="#/payments">${icon('arrow-left')}Payments</a><span class="spacer"></span>
    ${me.perms.includes('recheck') && ['pending', 'failed'].includes(p.status) ? `<button class="btn btn--quiet btn--small" type="button" data-recheck>${icon('refresh')}Re-check with Paystack</button>` : ''}
    ${refundable ? `<button class="btn btn--quiet btn--small" type="button" data-refund style="--btn-fg:var(--bad);--btn-line:var(--bad)">Refund</button>` : ''}</div>
  <div class="grid-2"><section class="panel"><h2>${money(p.amountCents)} · ${badge(p.status)}</h2>
    <dl class="kv"><dt>Reference</dt><dd class="mono">${esc(ref)}</dd><dt>Film</dt><dd>${esc(p.filmTitle)}</dd><dt>Name</dt><dd>${esc(p.name || '—')}</dd>
    <dt>Phone</dt><dd class="num">${esc(p.phone ? `0${p.phone.slice(3)}` : '—')}</dd><dt>Method</dt><dd>${esc({ mpesa: 'M-PESA', card: 'Card', free: 'Promo (free)' }[p.method] || p.method)}${p.channel && p.channel !== p.method ? ` (${esc(p.channel)})` : ''}</dd>
    <dt>Paystack fee</dt><dd class="num">${money(p.feesCents || 0)}</dd>${p.promoCode ? `<dt>Promo</dt><dd>${esc(p.promoCode)}</dd>` : ''}${p.referralCode ? `<dt>Referral</dt><dd>${esc(p.referralCode)}${p.referralRejected ? ` <span class="badge badge--bad">no credit: ${esc(p.referralRejected)}</span>` : ''}</dd>` : ''}
    <dt>Place</dt><dd>${esc(p.loc?.county ? county(p.loc.county) : p.loc?.country || '—')} · ${esc(p.loc?.network || '')}</dd>
    ${p.failureReason ? `<dt>Why it failed</dt><dd>${esc(REASONS[p.failureReason] || p.failureReason)}${p.gatewayResponse ? ` <span class="soft">(${esc(p.gatewayResponse)})</span>` : ''}</dd>` : ''}
    ${p.uid && !p.deletedUser ? `<dt>Viewer</dt><dd><a href="#/people/${esc(p.uid)}">Open profile</a></dd>` : ''}</dl></section>
  <section class="panel"><h2>Timeline</h2><ol class="timeline">${d.timeline.map((t) => `<li><strong>${esc(t.label)}</strong><br><span class="small soft">${dt(t.at)}</span></li>`).join('')}</ol></section></div>`;
  const reload = () => detail({ main, me, setTitle }, ref);
  main.querySelector('[data-recheck]')?.addEventListener('click', async (e) => { const r = await act(e.currentTarget, () => adm(`/payments/${encodeURIComponent(ref)}/recheck`, { method: 'POST' })); toast(r.status === 'paid' ? 'Paystack confirmed it. Access granted.' : `Still ${r.status}`); reload(); });
  main.querySelector('[data-refund]')?.addEventListener('click', async (e) => {
    const ok = await confirmDialog({
      title: `Refund ${money(p.amountCents)}?`,
      body: `<p>Paystack will return ${money(p.amountCents)} to ${esc(p.name || 'the viewer')}${p.method === 'mpesa' ? "'s M-PESA" : "'s card"}. The Paystack fee is not returned to you. This runs once, however many times it is pressed, and is logged.</p><p class="small soft">For your security this needs a sign-in within the last 5 minutes.</p>`,
      confirm: 'Refund', danger: true,
      fields: `<label class="choice"><input type="checkbox" name="endAccess"><span>Also end their access to ${esc(p.filmTitle)}</span></label><div class="field"><label for="rf-r">Reason</label><input class="input" id="rf-r" name="reason" maxlength="200"></div>`,
    });
    if (ok) { await act(e.currentTarget, () => adm(`/payments/${encodeURIComponent(ref)}/refund`, { method: 'POST', body: { endAccess: ok.endAccess, reason: ok.reason } }), 'Refund sent to Paystack'); reload(); }
  });
}
