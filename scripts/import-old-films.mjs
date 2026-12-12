// Optional one-off import of FILM DETAILS ONLY from the old Django database.
// It reads only the film table (title, year, synopsis, cast, theme, running time). It never reads
// payments, credits, users, settings or keys, and it does not copy the old files.
//   node scripts/import-old-films.mjs ../LUMENDEO-old-django/db.sqlite3            (dry run: prints what it would create)
//   node scripts/import-old-films.mjs ../LUMENDEO-old-django/db.sqlite3 --apply path/to/service-account.json
// Films are created as drafts. Upload the poster, trailer and film for each in Admin > Films.
// Old credits and payments are NOT imported; ask before doing that.
import { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import { loadServiceAccount, accessToken, enc } from './google.mjs';

const [dbPath, flag, saPath] = process.argv.slice(2);
if (!dbPath) { console.error('Usage: node scripts/import-old-films.mjs <db.sqlite3> [--apply service-account.json]'); process.exit(1); }
const db = new DatabaseSync(dbPath, { readOnly: true });
const rows = db.prepare('SELECT title, year_published, length, movie_type, introduction, "cast", theme FROM myapp_monthlyvideo ORDER BY id').all();
const slug = (t) => t.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
const films = rows.map((r) => {
  const hours = Number.parseFloat(r.length);
  return {
    title: String(r.title).trim().slice(0, 120), slug: slug(String(r.title)), year: Number(r.year_published) || null,
    runtimeMinutes: Number.isFinite(hours) && hours > 0 && hours < 10 ? Math.round(hours * 60) : null,
    genre: r.movie_type ? r.movie_type[0].toUpperCase() + r.movie_type.slice(1) : '', synopsis: String(r.introduction || '').slice(0, 4000),
    cast: String(r.cast || '').split(/[,\n]/).map((s) => s.trim()).filter(Boolean).slice(0, 30), theme: String(r.theme || '').slice(0, 200),
    tagline: '', status: 'draft', featured: false, priceCents: null, order: 999, posterKey: null, backdropKey: null, trailerKey: null, publishedAt: null, expiresAt: null,
  };
});
console.log(JSON.stringify(films, null, 2));
if (flag !== '--apply') { console.log(`\nDry run: ${films.length} films. Add --apply <service-account.json> to create them as drafts.`); process.exit(0); }
const sa = loadServiceAccount(saPath);
const token = await accessToken(sa);
for (const f of films) {
  const id = randomBytes(15).toString('base64url').replace(/[^A-Za-z0-9]/g, 'x').slice(0, 20);
  const r = await fetch(`https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/(default)/documents/films?documentId=${id}`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ fields: Object.fromEntries(Object.entries({ ...f, createdAt: Date.now(), updatedAt: Date.now(), createdBy: 'import' }).map(([k, v]) => [k, enc(v)])) }) });
  console.log(r.ok ? `created draft: ${f.title}` : `failed: ${f.title} (${r.status})`);
}
