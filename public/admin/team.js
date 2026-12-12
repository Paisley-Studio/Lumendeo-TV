// Team: invite, change role, remove (sessions revoked immediately), last active.
import { adm, esc, icon, ago, date, errorBox, loading, confirmDialog, act } from './ui.js';

const ROLE_HELP = {
  owner: 'Everything, including keys, team, refunds and permanent deletion',
  manager: 'Everything except keys, team, refunds and permanent deletion',
  editor: 'Films, suggestions and the site editor; no personal or payment data',
  support: 'People, payments, re-checks, and up to 5 credits per person per day',
  analyst: 'Reports and maps only, with no names or phone numbers',
};

export async function render({ main, me }) {
  loading(main);
  let d;
  try { d = await adm('/team'); } catch (e) { main.innerHTML = errorBox(e); return; }
  const roleSelect = (name, cur) => `<select class="select" name="${name}">${Object.entries(d.roles).map(([k, l]) => `<option value="${k}"${cur === k ? ' selected' : ''}>${l}</option>`).join('')}</select>`;
  main.innerHTML = `<section class="panel"><header><h2>Team</h2><button class="btn btn--small" type="button" data-invite>${icon('plus')}Invite someone</button></header>
    <div class="table-wrap"><table class="data stack"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Last active</th><th></th></tr></thead><tbody>
    ${d.staff.filter((s) => s.active).map((s) => `<tr><td class="primary" data-label="Name">${esc(s.name)}${s.uid === me.uid ? ' <span class="badge">You</span>' : ''}</td><td data-label="Email">${esc(s.email)}</td>
      <td data-label="Role">${esc(d.roles[s.role])}</td><td data-label="Last active">${ago(s.lastSeenAt)}</td>
      <td>${s.uid === me.uid ? '' : `<div class="actions"><button class="btn btn--quiet btn--small" type="button" data-role="${esc(s.uid)}" data-name="${esc(s.name)}" data-cur="${esc(s.role)}">Change role</button>
        <button class="btn btn--quiet btn--small" type="button" data-remove="${esc(s.uid)}" data-name="${esc(s.name)}" style="--btn-fg:var(--bad);--btn-line:var(--bad)">Remove</button></div>`}</td></tr>`).join('')}</tbody></table></div></section>
  ${d.invites.length ? `<section class="panel"><h2>Waiting to join</h2><div class="feed">${d.invites.map((i) => `<div><strong>${esc(i.name || i.email)}</strong><button class="btn btn--quiet btn--small" type="button" data-cancel="${esc(i.email)}">Cancel</button><span class="soft">${esc(i.email)} · ${esc(d.roles[i.role])} · expires ${date(i.expiresAt)}</span></div>`).join('')}</div></section>` : ''}
  <section class="panel"><h2>What each role can do</h2><dl class="kv">${Object.entries(d.roles).map(([k, l]) => `<dt>${esc(l)}</dt><dd>${esc(ROLE_HELP[k])}</dd>`).join('')}</dl></section>`;
  const reload = () => render({ main, me });
  main.querySelector('[data-invite]').addEventListener('click', async () => {
    const ok = await confirmDialog({ title: 'Invite someone', body: '<p>They sign in at <strong>/admin</strong> with Google, or with email and password using "Set or reset password". The invitation lasts 14 days.</p>', confirm: 'Send invitation',
      fields: `<div class="field"><label for="iv-name">Name</label><input class="input" id="iv-name" name="name" maxlength="80"></div><div class="field"><label for="iv-email">Email</label><input class="input" id="iv-email" name="email" type="email" required></div><div class="field"><label for="iv-role">Role</label>${roleSelect('role', 'editor')}</div>` });
    if (ok) { await act(null, () => adm('/team/invite', { method: 'POST', body: ok }), 'Invitation created'); reload(); }
  });
  main.querySelectorAll('[data-role]').forEach((b) => b.addEventListener('click', async () => {
    const ok = await confirmDialog({ title: `Change ${b.dataset.name}'s role`, body: '<p>They are signed out everywhere and get the new role when they sign in again.</p>', confirm: 'Change role', fields: `<div class="field"><label>Role</label>${roleSelect('role', b.dataset.cur)}</div>` });
    if (ok) { await act(b, () => adm(`/team/${b.dataset.role}`, { method: 'PATCH', body: { role: ok.role } }), 'Role changed'); reload(); }
  }));
  main.querySelectorAll('[data-remove]').forEach((b) => b.addEventListener('click', async () => {
    const ok = await confirmDialog({ title: `Remove ${b.dataset.name}?`, body: '<p>Their access ends immediately and they are signed out on every device. Their past actions stay in the audit log.</p>', confirm: 'Remove', danger: true });
    if (ok) { await act(b, () => adm(`/team/${b.dataset.remove}`, { method: 'DELETE' }), 'Removed'); reload(); }
  }));
  main.querySelectorAll('[data-cancel]').forEach((b) => b.addEventListener('click', async () => { await act(b, () => adm(`/team/invite/${encodeURIComponent(b.dataset.cancel)}`, { method: 'DELETE' }), 'Invitation cancelled'); reload(); }));
}
