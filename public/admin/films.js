// Films: create, edit, upload, trailer, posters, price, schedule, feature, reorder,
// duplicate, preview, archive and (Owner) permanent deletion.
import { adm, esc, icon, money, dt, badge, errorBox, loading, confirmDialog, act, toast, busy } from './ui.js';
import { multipartUpload, uploadPoster, fmtBytes, fmtEta } from './upload.js';

const WARN_BYTES = 1.5 * 1024 ** 3;
const localInput = (ms) => (ms ? new Date(ms + 3 * 3600e3).toISOString().slice(0, 16) : '');
const fromLocal = (v) => (v ? Date.parse(`${v}:00+03:00`) : null);

export async function render(ctx) {
  if (ctx.params[0] === 'new') return editor(ctx, null);
  if (ctx.params[0]) return editor(ctx, ctx.params[0]);
  return list(ctx);
}

async function list({ main, me }) {
  loading(main);
  let d;
  const showArchived = sessionStorage.getItem('ld-films-arch') === '1';
  try { d = await adm(`/films${showArchived ? '?archived=1' : ''}`); } catch (e) { main.innerHTML = errorBox(e); return; }
  main.innerHTML = `<section class="panel"><header><h2>All films</h2><div class="actions">
      <label class="choice small"><input type="checkbox" data-arch ${showArchived ? 'checked' : ''}><span>Show archived</span></label>
      <a class="btn btn--small" href="#/films/new">${icon('plus')}New film</a></div></header>
    ${d.films.length ? `<p class="small soft">Drag, or use the arrows, to set the order of the shelf on the home page. The featured film is the film of the month.</p>
    <ol class="rows" data-list role="list" style="list-style:none;padding:0;margin:0">${d.films.map((f) => `<li class="film-row" draggable="true" data-id="${esc(f.id)}">
      ${f.poster ? `<img src="${esc(f.poster['480'])}" alt="" width="52" height="78">` : '<span class="ph"></span>'}
      <div><a href="#/films/${esc(f.id)}"><strong>${esc(f.title)}</strong></a> ${f.featured ? '<span class="badge badge--light">Film of the month</span>' : ''}<br>
        <span class="small soft">${badge(f.status)} ${money(f.priceCents ?? d.defaultPriceCents)} · ${f.video ? fmtBytes(f.video.size) : 'No film uploaded'}${f.expiresAt ? ` · leaves ${dt(f.expiresAt)}` : ''}</span></div>
      <div class="actions"><button class="drag-handle" type="button" data-up aria-label="Move ${esc(f.title)} up">▲</button><button class="drag-handle" type="button" data-down aria-label="Move ${esc(f.title)} down">▼</button></div></li>`).join('')}</ol>`
    : `<div class="chart-empty"><p>No films yet. Add the first film of the month.</p><a class="btn" href="#/films/new">${icon('plus')}New film</a></div>`}</section>`;
  main.querySelector('[data-arch]').addEventListener('change', (e) => { sessionStorage.setItem('ld-films-arch', e.target.checked ? '1' : '0'); list({ main, me }); });
  const ol = main.querySelector('[data-list]');
  if (!ol) return;
  const save = async () => { await adm('/films/reorder', { method: 'POST', body: { ids: [...ol.children].map((li) => li.dataset.id) } }).then(() => toast('Order saved'), (e) => toast(e.message)); };
  ol.addEventListener('click', (e) => {
    const li = e.target.closest('li');
    if (e.target.closest('[data-up]') && li.previousElementSibling) { li.previousElementSibling.before(li); save(); li.querySelector('[data-up]').focus(); }
    if (e.target.closest('[data-down]') && li.nextElementSibling) { li.nextElementSibling.after(li); save(); li.querySelector('[data-down]').focus(); }
  });
  let dragging;
  ol.addEventListener('dragstart', (e) => { dragging = e.target.closest('li'); });
  ol.addEventListener('dragover', (e) => { e.preventDefault(); const over = e.target.closest('li'); if (over && over !== dragging) { const r = over.getBoundingClientRect(); (e.clientY > r.top + r.height / 2 ? over.after(dragging) : over.before(dragging)); } });
  ol.addEventListener('drop', (e) => { e.preventDefault(); save(); });
}

async function editor({ main, me, setTitle }, id) {
  loading(main);
  let film = { title: '', slug: '', tagline: '', synopsis: '', cast: [], theme: '', genre: '', year: new Date().getFullYear(), runtimeMinutes: '', priceCents: null, status: 'draft', featured: false, publishedAt: null, expiresAt: null };
  let video = null, def = 1000;
  if (id) {
    try { const d = await adm(`/films/${encodeURIComponent(id)}`); film = d.film; video = d.video; def = d.defaultPriceCents; } catch (e) { main.innerHTML = errorBox(e); return; }
  }
  setTitle(id ? film.title : 'New film');
  const canDelete = me.perms.includes('films.delete');
  main.innerHTML = `<div class="actions"><a class="btn btn--quiet btn--small" href="#/films">${icon('arrow-left')}All films</a><span class="spacer"></span>
    ${id ? `${badge(film.status)}
      ${film.slug ? `<a class="btn btn--quiet btn--small" href="/film/${esc(film.slug)}" target="_blank" rel="noopener">${icon('external')}Page</a><a class="btn btn--quiet btn--small" href="/watch/${esc(film.slug)}" target="_blank" rel="noopener">${icon('play')}Preview player</a>` : ''}
      <button class="btn btn--quiet btn--small" type="button" data-dup>${icon('copy')}Duplicate</button>` : ''}</div>
  <form class="grid-2" data-form novalidate>
    <section class="panel span-2"><h2>Details</h2><div class="form-grid form-grid--2">
      <div class="field"><label for="f-title">Title</label><input class="input" id="f-title" name="title" maxlength="120" required value="${esc(film.title)}"></div>
      <div class="field"><label for="f-slug">Web address</label><div class="input-prefix"><span>/film/</span><input class="input" id="f-slug" name="slug" maxlength="80" pattern="[a-z0-9-]+" value="${esc(film.slug)}"></div><span class="hint">Lowercase letters, numbers and dashes. Leave empty to make one from the title.</span></div>
      <div class="field wide"><label for="f-tag">One-line hook</label><input class="input" id="f-tag" name="tagline" maxlength="160" value="${esc(film.tagline)}"><span class="hint">Shown under the title on the home page.</span></div>
      <div class="field wide"><label for="f-syn">Synopsis</label><textarea class="textarea" id="f-syn" name="synopsis" maxlength="4000" rows="6">${esc(film.synopsis)}</textarea><span class="hint">Leave a blank line between paragraphs.</span></div>
      <div class="field"><label for="f-cast">Cast</label><input class="input" id="f-cast" name="cast" value="${esc((film.cast || []).join(', '))}"><span class="hint">Separate names with commas.</span></div>
      <div class="field"><label for="f-theme">Theme</label><input class="input" id="f-theme" name="theme" maxlength="200" value="${esc(film.theme)}"></div>
      <div class="field"><label for="f-genre">Genre</label><input class="input" id="f-genre" name="genre" maxlength="40" list="genres" value="${esc(film.genre)}"><datalist id="genres"><option>Drama</option><option>Biography</option><option>Documentary</option><option>Family</option><option>Inspirational</option><option>Animation</option></datalist></div>
      <div class="field"><label for="f-year">Year</label><input class="input num" id="f-year" name="year" type="number" min="1900" max="2100" value="${esc(film.year ?? '')}"></div>
      <div class="field"><label for="f-run">Running time (minutes)</label><input class="input num" id="f-run" name="runtimeMinutes" type="number" min="1" max="600" value="${esc(film.runtimeMinutes ?? '')}"></div>
      <div class="field"><label for="f-price">Price (KES)</label><input class="input num" id="f-price" name="price" type="number" min="0" step="1" placeholder="${def / 100} (default)" value="${film.priceCents === null || film.priceCents === undefined ? '' : film.priceCents / 100}"><span class="hint">Empty uses the default price from Site editor &gt; Business rules.</span></div>
    </div></section>
    <section class="panel"><h2>Publishing</h2>
      <div class="field"><label for="f-status">Status</label><select class="select" id="f-status" name="status">${['draft', 'published', 'archived'].map((s) => `<option value="${s}"${film.status === s ? ' selected' : ''}>${s[0].toUpperCase() + s.slice(1)}</option>`).join('')}</select></div>
      <div class="field"><label for="f-pub">Publish at (Nairobi time)</label><input class="input" type="datetime-local" id="f-pub" name="publishedAt" value="${localInput(film.publishedAt)}"><span class="hint">Leave empty to publish as soon as the status is Published.</span></div>
      <div class="field"><label for="f-exp">Leaves the site at (Nairobi time)</label><input class="input" type="datetime-local" id="f-exp" name="expiresAt" value="${localInput(film.expiresAt)}"></div>
      <label class="toggle"><span><strong>Film of the month</strong><br><span class="small soft">Shown first on the home page</span></span><input type="checkbox" name="featured" ${film.featured ? 'checked' : ''}></label>
    </section>
    <section class="panel"><h2>Poster</h2>
      ${film.poster ? `<img src="${esc(film.poster['480'])}" alt="Current poster" width="160" height="240" style="width:10rem;border-radius:10px">` : '<p class="soft">No poster yet.</p>'}
      <label class="drop" data-poster-drop>${icon('upload')}<span>${id ? 'Choose or drop a poster image' : 'Save the film first, then add the poster'}</span><span class="small soft">Any JPG, PNG or WebP. Use a wide video thumbnail (16:9, like YouTube). It is cropped to 16:9 and resized to 480, 960 and 1600 px WebP in your browser.</span>
        <input type="file" accept="image/*" data-poster hidden ${id ? '' : 'disabled'}></label>
    </section>
    <section class="panel span-2"><h2>Film and trailer</h2>
      <p class="small soft">MP4 with H.264 video and AAC audio, with "faststart". A 720p two-hour film should be about 1 GB; see SETUP.md for the ffmpeg command. Bandwidth is the biggest running cost.</p>
      <div class="grid-2">
        <div class="grid"><h3>Film</h3><p class="small">${video ? `${fmtBytes(video.size)} uploaded ${dt(video.uploadedAt)}` : 'Not uploaded yet.'}</p><div data-up="film"></div></div>
        <div class="grid"><h3>Trailer</h3><p class="small">${film.trailerUrl ? `<a href="${esc(film.trailerUrl)}" target="_blank" rel="noopener">Current trailer</a>` : 'No trailer yet.'}</p><div data-up="trailer"></div></div>
      </div>
    </section>
    <div class="actions span-2"><button class="btn" type="submit">${icon('check')}${id ? 'Save changes' : 'Create film'}</button><span data-msg></span><span class="spacer"></span>
      ${id && film.status !== 'archived' ? `<button class="btn btn--quiet" type="button" data-archive>${icon('trash')}Archive</button>` : ''}
      ${id && film.status === 'archived' && canDelete ? `<button class="btn btn--quiet" type="button" data-delete style="--btn-fg:var(--bad);--btn-line:var(--bad)">${icon('trash')}Delete permanently</button>` : ''}</div>
  </form>`;
  const form = main.querySelector('[data-form]');
  const body = () => {
    const f = new FormData(form);
    const price = String(f.get('price') || '').trim();
    return {
      title: f.get('title'), slug: f.get('slug') || undefined, tagline: f.get('tagline'), synopsis: f.get('synopsis'),
      cast: String(f.get('cast') || '').split(',').map((s) => s.trim()).filter(Boolean), theme: f.get('theme'), genre: f.get('genre'),
      year: f.get('year') ? Number(f.get('year')) : null, runtimeMinutes: f.get('runtimeMinutes') ? Number(f.get('runtimeMinutes')) : null,
      priceCents: price === '' ? null : Math.round(Number(price) * 100), status: f.get('status'), featured: f.get('featured') === 'on',
      publishedAt: fromLocal(f.get('publishedAt')), expiresAt: fromLocal(f.get('expiresAt')),
    };
  };
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const b = body();
    if (!b.title?.trim()) { form.title.focus(); toast('Add a title'); return; }
    const btn = form.querySelector('[type=submit]');
    try {
      if (id) { await act(btn, () => adm(`/films/${encodeURIComponent(id)}`, { method: 'PATCH', body: b }), 'Saved'); editor({ main, me, setTitle }, id); }
      else { const r = await act(btn, () => adm('/films', { method: 'POST', body: { ...b, status: 'draft' } }), 'Film created. Now add the poster and the film file.'); location.hash = `#/films/${r.id}`; }
    } catch { /* toast shown */ }
  });
  main.querySelector('[data-dup]')?.addEventListener('click', async (e) => { const r = await act(e.currentTarget, () => adm(`/films/${encodeURIComponent(id)}/duplicate`, { method: 'POST' }), 'Duplicated as a draft'); location.hash = `#/films/${r.id}`; });
  main.querySelector('[data-archive]')?.addEventListener('click', async (e) => {
    const ok = await confirmDialog({ title: `Archive ${film.title}?`, body: '<p>The film disappears from the site straight away. Viewers who bought it with "until the film leaves" access lose it; fixed-term access also stops while it is archived.</p><p>You can restore it later by setting the status back to Published. Nothing is deleted.</p>', confirm: 'Archive' });
    if (ok) { await act(e.currentTarget, () => adm(`/films/${encodeURIComponent(id)}`, { method: 'PATCH', body: { status: 'archived', featured: false } }), 'Archived'); editor({ main, me, setTitle }, id); }
  });
  main.querySelector('[data-delete]')?.addEventListener('click', async (e) => {
    const ok = await confirmDialog({ title: 'Delete permanently?', body: `<p>This deletes <strong>${esc(film.title)}</strong>, its film file, trailer and posters from storage. Payment records stay. This cannot be undone.</p>`, confirm: 'Delete permanently', danger: true, typeToConfirm: film.title });
    if (ok) { await act(e.currentTarget, () => adm(`/films/${encodeURIComponent(id)}`, { method: 'DELETE', body: { confirmTitle: film.title } }), 'Deleted'); location.hash = '#/films'; }
  });
  // Poster
  const posterInput = main.querySelector('[data-poster]');
  const drop = main.querySelector('[data-poster-drop]');
  const onPoster = async (file) => {
    if (!file || !id) return;
    drop.setAttribute('aria-busy', 'true');
    try { const base = await uploadPoster(file); await adm(`/films/${encodeURIComponent(id)}`, { method: 'PATCH', body: { posterKey: base } }); toast('Poster saved'); editor({ main, me, setTitle }, id); }
    catch (err) { toast(err.message); drop.removeAttribute('aria-busy'); }
  };
  posterInput.addEventListener('change', () => onPoster(posterInput.files[0]));
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('is-over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('is-over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('is-over'); onPoster(e.dataTransfer.files[0]); });
  // Film and trailer uploads
  for (const kind of ['film', 'trailer']) uploader(main.querySelector(`[data-up="${kind}"]`), { id, kind, after: () => editor({ main, me, setTitle }, id) });
}

function uploader(box, { id, kind, after }) {
  if (!id) { box.innerHTML = '<p class="soft small">Save the film first.</p>'; return; }
  box.innerHTML = `<label class="drop">${icon('upload')}<span>Choose or drop the ${kind} (MP4)</span><input type="file" accept="video/mp4" hidden></label><div data-status hidden></div>`;
  const input = box.querySelector('input'), status = box.querySelector('[data-status]');
  const start = (file) => {
    if (!file) return;
    if (file.type && file.type !== 'video/mp4') { toast('Use an MP4 file (H.264 video, AAC audio).'); return; }
    status.hidden = false;
    const warn = kind === 'film' && file.size > WARN_BYTES ? `<div class="notice">${icon('alert')}<span>This file is ${fmtBytes(file.size)}. Over 1.5 GB makes every viewing more expensive and slower on mobile data. Consider the 720p ffmpeg command in SETUP.md.</span></div>` : '';
    status.innerHTML = `${warn}<div class="progress"><span style="width:0"></span></div><p class="small"><span data-p>Starting…</span></p>
      <div class="actions"><button class="btn btn--quiet btn--small" type="button" data-pause>Pause</button><button class="btn btn--quiet btn--small" type="button" data-resume hidden>Resume</button><button class="btn btn--quiet btn--small" type="button" data-cancel>Cancel</button></div>`;
    const bar = status.querySelector('.progress > span'), p = status.querySelector('[data-p]');
    const up = multipartUpload(file, {
      filmId: id, kind,
      onProgress: ({ loaded, total, rate, remaining }) => { bar.style.width = `${(loaded / total) * 100}%`; p.textContent = `${fmtBytes(loaded)} of ${fmtBytes(total)} · ${rate ? `${(rate / 1024 / 1024 * 8).toFixed(1)} Mbit/s · ` : ''}${fmtEta(remaining)}`; },
      onState: (s, msg) => {
        status.querySelector('[data-pause]').hidden = s !== 'uploading' && s !== 'retrying';
        status.querySelector('[data-resume]').hidden = s !== 'paused';
        if (s === 'retrying') p.textContent = 'Connection problem. Retrying…';
        if (s === 'resuming') p.textContent = 'Resuming where the upload stopped…';
        if (s === 'paused') p.textContent = msg || 'Paused. Press Resume to continue, even after closing this page.';
        if (s === 'finishing') p.textContent = 'Finishing…';
      },
    });
    status.querySelector('[data-pause]').addEventListener('click', () => up.pause());
    status.querySelector('[data-resume]').addEventListener('click', () => up.resume());
    status.querySelector('[data-cancel]').addEventListener('click', async () => { await up.cancel(); status.hidden = true; });
    up.done.then(() => { toast(`${kind === 'film' ? 'Film' : 'Trailer'} uploaded`); after(); }, (e) => { p.textContent = e.message; });
  };
  input.addEventListener('change', () => start(input.files[0]));
  const drop = box.querySelector('.drop');
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('is-over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('is-over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('is-over'); start(e.dataTransfer.files[0]); });
}
