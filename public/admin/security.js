// Security: the doors into the admin. The setup page (/setup) creates the very first Owner; once
// LumenDeo.TV is running it is not needed, and leaving it open gives attackers a door to try.
import { adm, esc, icon, ago, errorBox, loading, act, confirmDialog } from './ui.js';

export async function render({ main }) {
  loading(main);
  let s;
  try { s = await adm('/security'); } catch (e) { main.innerHTML = errorBox(e); return; }
  const off = s.setupDisabled;
  main.innerHTML = `
    <section class="sec-hero ${off ? 'is-safe' : 'is-open'}">
      <span class="sec-icon">${icon(off ? 'shield' : 'alert')}</span>
      <div><h2>${off ? 'The setup page is switched off' : 'The setup page is open'}</h2>
      <p>${off ? 'Nobody can use /setup to create an Owner. Team members join only by invitation from Team.' : 'Switch it off below so nobody can try to create an Owner through /setup.'}</p></div>
    </section>
    <section class="panel sec-card">
      <div class="sec-row">
        <span class="page-icon">${icon('lock')}</span>
        <div class="sec-text"><h3>Setup page <span class="mono small">/setup</span>
          ${off ? `<span class="badge badge--good">${icon('check')}Off (recommended)</span>` : `<span class="badge badge--bad">${icon('alert')}On</span>`}</h3>
          <p class="small soft">Creates the first Owner with an email and password. It needs the setup secret kept on the server, refuses to run while an Owner exists, and switches itself off after it runs. While it is off, /setup sends visitors to this sign-in page and the server refuses any setup attempt.</p></div>
        <button class="btn ${off ? 'btn--quiet' : ''}" type="button" data-toggle>${icon(off ? 'key' : 'lock')}${off ? 'Turn on' : 'Turn off'}</button>
      </div>
      <dl class="kv">
        <dt>Setup secret on the server</dt><dd>${s.secretSet ? `${icon('check')} Set` : 'Not set (setup cannot run)'}</dd>
        <dt>Owner account</dt><dd>${s.ownerExists ? `${icon('check')} Exists` : 'None yet'}</dd>
        <dt>Setup last run</dt><dd>${s.setupRunAt ? ago(s.setupRunAt) : 'Never'}</dd>
        <dt>Last changed</dt><dd>${s.updatedAt ? `${ago(s.updatedAt)}${s.updatedBy ? ` by ${esc(s.updatedBy)}` : ''}` : '—'}</dd>
      </dl>
      ${!off ? `<p class="small"><a href="/setup/" target="_blank" rel="noopener">${icon('external')} Open /setup</a></p>` : ''}
    </section>
    <section class="panel"><h2>Good habits</h2>
      <ul class="sec-tips">
        <li>${icon('users')}<span>Give each person their own account from <a href="#/team">Team</a>, with the smallest role that does the job.</span></li>
        <li>${icon('key')}<span>Payment and storage keys live in <a href="#/keys">Keys and health</a>. They are encrypted and can only be replaced, never read back.</span></li>
        <li>${icon('log')}<span>Every change, including this switch, is written to the <a href="#/audit">Audit log</a>.</span></li>
        <li>${icon('alert')}<span>After setup, change SETUP_SECRET on the Worker (or delete it) so the old value is useless.</span></li>
      </ul></section>`;

  main.querySelector('[data-toggle]').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    if (off) {
      const ok = await confirmDialog({
        title: 'Turn the setup page on?',
        body: '<p>This reopens /setup. It still needs the setup secret and refuses to run while an Owner exists, but only do this if you are locked out or your developer asks you to. Turn it off again as soon as you are done.</p>',
        confirm: 'Turn on', danger: true, typeToConfirm: 'OPEN SETUP',
      });
      if (!ok) return;
    }
    await act(btn, () => adm('/security', { method: 'PATCH', body: { setupDisabled: !off } }), off ? 'Setup page turned on' : 'Setup page turned off').catch(() => null);
    render({ main });
  });
}
