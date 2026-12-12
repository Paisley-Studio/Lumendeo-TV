// Suggestions inbox: ratings, status, assignment, and film requests ranked by demand.
import { adm, esc, icon, dt, errorBox, loading, act } from './ui.js';

const STATUSES = [['new', 'New'], ['reading', 'Reading'], ['planned', 'Planned'], ['done', 'Done'], ['archived', 'Archived']];

export async function render({ main, me, params }) {
  const status = params[0] || '';
  loading(main);
  let d;
  try { d = await adm(`/suggestions${status ? `?status=${status}` : ''}`); } catch (e) { main.innerHTML = errorBox(e); return; }
  main.innerHTML = `<nav class="tabs" aria-label="Status"><a href="#/suggestions"${!status ? ' aria-current="page"' : ''}>All</a>${STATUSES.map(([k, l]) => `<a href="#/suggestions/${k}"${status === k ? ' aria-current="page"' : ''}>${l}</a>`).join('')}</nav>
  <div class="grid-2"><section class="panel span-2"><h2>Inbox</h2>
    ${d.suggestions.length ? `<div class="feed" style="max-height:none">${d.suggestions.map((s) => `<div style="grid-template-columns:1fr">
      <span><strong>${esc({ request: 'Film request', review: 'Review', other: 'Message' }[s.type])}${s.filmTitle ? `: ${esc(s.filmTitle)}` : ''}</strong> ${s.rating ? `<span class="badge">${'★'.repeat(s.rating)}${'☆'.repeat(5 - s.rating)} <span class="visually-hidden">${s.rating} of 5</span></span>` : ''}</span>
      <span>${esc(s.message)}</span>
      <span class="soft">${esc(s.name || 'Anonymous')}${s.email ? ` · <a href="mailto:${esc(s.email)}">${esc(s.email)}</a>` : ''} · ${dt(s.createdAt)}</span>
      <span class="actions"><select class="select" data-status="${esc(s.id)}" aria-label="Status" style="width:auto;min-height:40px">${STATUSES.map(([k, l]) => `<option value="${k}"${s.status === k ? ' selected' : ''}>${l}</option>`).join('')}</select>
        <input class="input" data-assign="${esc(s.id)}" placeholder="Assign to" value="${esc(s.assignee || '')}" aria-label="Assigned to" style="width:12rem;min-height:40px"></span></div>`).join('')}</div>`
      : `<div class="chart-empty"><p>No suggestions${status ? ' with this status' : ' yet'}.</p></div>`}</section>
    <section class="panel"><h2>Most requested films</h2>${d.demand.length ? `<ol>${d.demand.map((x) => `<li><strong>${esc(x.title)}</strong> <span class="soft">${x.count} request${x.count === 1 ? '' : 's'}</span></li>`).join('')}</ol>` : '<p class="soft">No film requests yet.</p>'}</section></div>`;
  main.querySelectorAll('[data-status]').forEach((s) => s.addEventListener('change', () => act(null, () => adm(`/suggestions/${s.dataset.status}`, { method: 'PATCH', body: { status: s.value } }), 'Updated')));
  main.querySelectorAll('[data-assign]').forEach((i) => i.addEventListener('change', () => act(null, () => adm(`/suggestions/${i.dataset.assign}`, { method: 'PATCH', body: { assignee: i.value.trim() || null } }), 'Assigned')));
}
