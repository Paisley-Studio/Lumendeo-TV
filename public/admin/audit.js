// Audit log: who changed what and when, with before and after values, never secrets.
import { adm, esc, dt } from './ui.js';
import { createTable } from './table.js';

const show = (v) => (v === null || v === undefined ? '' : `<pre class="mono small" style="white-space:pre-wrap;margin:0;max-width:28rem">${esc(JSON.stringify(v, null, 1)).slice(0, 1200)}</pre>`);

export async function render({ main }) {
  main.innerHTML = '<section class="panel"><header><h2>Audit log</h2><span class="small soft">Newest first. Profile views and exports are logged too.</span></header><div data-table></div></section>';
  createTable(main.querySelector('[data-table]'), {
    id: 'audit', csv: 'audit-log', search: false,
    columns: [
      { key: 'at', label: 'When', render: (r) => dt(r.at), csvValue: (r) => new Date(r.at).toISOString() },
      { key: 'actor', label: 'Who', render: (r) => `${esc(r.actor || '—')}<br><span class="small soft">${esc(r.role || '')}</span>` },
      { key: 'action', label: 'What', render: (r) => `<span class="mono">${esc(r.action)}</span>${r.note ? `<br><span class="small">${esc(r.note)}</span>` : ''}` },
      { key: 'target', label: 'Record', render: (r) => `<span class="mono small">${esc(r.target)}</span>` },
      { key: 'before', label: 'Before', sortable: false, render: (r) => show(r.before), csvValue: (r) => JSON.stringify(r.before ?? '') },
      { key: 'after', label: 'After', sortable: false, render: (r) => show(r.after), csvValue: (r) => JSON.stringify(r.after ?? '') },
    ],
    rowId: (r) => r.id,
    empty: 'Nothing has been logged yet.',
    fetch: async ({ cursor }) => { const r = await adm(`/audit${cursor ? `?cursor=${cursor}` : ''}`); return { rows: r.entries, next: r.next }; },
  });
}
