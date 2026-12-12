// Shared admin helpers: API, formatting, dialogs.
import { api, ApiError, esc, icon, toast } from '/js/api.js';
import { busy } from '/js/bubble.js';
import { COUNTIES } from '/js/counties.js';

export { esc, icon, toast, busy, ApiError };
export const adm = (path, opts = {}) => api(`/api/admin${path}`, { auth: true, ...opts });

export const money = (cents, cur = 'KES') => `${cur} ${((cents || 0) / 100).toLocaleString('en-KE', { maximumFractionDigits: 2 })}`;
export const num = (n) => (n ?? 0).toLocaleString('en-KE');
const tz = { timeZone: 'Africa/Nairobi' };
export const dt = (ms) => (ms ? new Date(ms).toLocaleString('en-KE', { ...tz, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
export const date = (ms) => (ms ? new Date(ms).toLocaleDateString('en-KE', { ...tz, day: 'numeric', month: 'short', year: 'numeric' }) : '—');
export function ago(ms) {
  if (!ms) return 'never';
  const s = Math.round((Date.now() - ms) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} days ago`;
}
export const mins = (s) => { s = Math.floor(s || 0); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return h ? `${h}:${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : `${m}:${String(s % 60).padStart(2, '0')}`; };
const COUNTY = Object.fromEntries(COUNTIES);
export const county = (id) => (!id ? '—' : id === 'unknown' ? 'Unknown county' : id === 'OUT' ? 'Outside Kenya' : COUNTY[id] || id);
export const toIsoDay = (d) => new Date(d.getTime() + 3 * 3600e3).toISOString().slice(0, 10);
export const STATUS = {
  paid: ['good', 'Paid'], pending: ['', 'Waiting'], failed: ['bad', 'Failed'], refunded: ['', 'Refunded'], review: ['bad', 'Needs review'],
  published: ['good', 'Published'], draft: ['', 'Draft'], archived: ['', 'Archived'],
};
export const badge = (status) => { const [k, l] = STATUS[status] || ['', status]; return `<span class="badge ${k ? `badge--${k}` : ''}">${k === 'good' ? icon('check') : k === 'bad' ? icon('alert') : ''}${esc(l)}</span>`; };
export const REASONS = { cancelled: 'Cancelled on phone', insufficient_funds: 'Not enough money', wrong_pin: 'Wrong PIN', unreachable: 'Phone unreachable', timeout: 'Prompt timed out', limit: 'Over M-PESA limit', invalid_phone: 'Invalid number', abandoned: 'Abandoned', start_failed: 'Could not start', mismatch: 'Amount mismatch', other: 'Other' };

export function errorBox(e) {
  const msg = e?.code === 'reauth' ? 'For your security, sign out and sign in again, then retry within 5 minutes.' : e?.message || 'Something went wrong.';
  return `<div class="notice notice--bad" role="alert">${icon('alert')}<span>${esc(msg)}</span></div>`;
}

// Confirmation that says exactly what will happen. typeToConfirm requires typing a phrase.
export function confirmDialog({ title, body, confirm = 'Confirm', danger = false, typeToConfirm, fields = '' }) {
  return new Promise((resolve) => {
    const d = document.createElement('dialog');
    d.className = 'sheet';
    d.innerHTML = `<form class="sheet-body" method="dialog"><div class="sheet-head"><h2>${esc(title)}</h2></div>
      <div style="display:grid;gap:var(--sp-3)">${body}</div>${fields}
      ${typeToConfirm ? `<div class="field"><label for="cf-type">Type <strong>${esc(typeToConfirm)}</strong> to confirm</label><input class="input" id="cf-type" autocomplete="off"></div>` : ''}
      <span class="field-error" role="alert" data-err></span>
      <div class="actions"><span class="spacer"></span><button class="btn btn--quiet" value="cancel" type="submit">Cancel</button>
      <button class="btn" type="button" data-ok ${danger ? 'style="--btn-bg:var(--bad);--btn-fg:var(--surface)"' : ''}>${esc(confirm)}</button></div></form>`;
    document.body.append(d);
    let done = false;
    d.addEventListener('close', () => { d.remove(); if (!done) resolve(null); });
    d.querySelector('[data-ok]').addEventListener('click', () => {
      if (typeToConfirm && d.querySelector('#cf-type').value.trim() !== typeToConfirm) { d.querySelector('[data-err]').textContent = `Type ${typeToConfirm} exactly.`; return; }
      const values = Object.fromEntries([...d.querySelectorAll('[name]')].map((i) => [i.name, i.type === 'checkbox' ? i.checked : i.value]));
      done = true;
      d.close();
      resolve(values);
    });
    d.showModal();
  });
}

// Run an action from a button with a busy state and a toast.
export async function act(btn, fn, okMsg) {
  if (btn) busy(btn, true);
  try { const r = await fn(); if (okMsg) toast(okMsg); return r; }
  catch (e) { toast(e?.code === 'reauth' ? 'Please sign in again (within the last 5 minutes) to do this.' : e.message || 'Something went wrong'); throw e; }
  finally { if (btn) busy(btn, false); }
}

export function loading(el) { el.innerHTML = '<div class="panel"><span class="btn btn--quiet" aria-busy="true" style="width:8rem">Loading</span></div>'; }

// Client-generated CSV for tables, logged to the audit trail.
export async function downloadCsv(name, head, rows) {
  const cell = (v) => { const s = String(v ?? ''); const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s; return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe; };
  const csv = [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
  await adm('/exports', { method: 'POST', body: { what: name, rows: rows.length } }).catch(() => {});
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = `lumendeo-${name}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
