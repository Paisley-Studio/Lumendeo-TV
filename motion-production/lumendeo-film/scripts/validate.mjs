// Pre-render checks: every file the film needs exists, timing is consistent, and no secrets are in the project.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const T = JSON.parse(readFileSync(join(root, 'src/data/timeline.json'), 'utf8'));
let bad = 0;
const fail = (m) => { console.error(`✗ ${m}`); bad++; };
const ok = (m) => console.log(`✓ ${m}`);

// Assets
const need = ['fonts/quicksand.woff2', 'audio/score.wav', 'audio/sfx.wav', 'images/brand/logo-full-hd.png', 'images/brand/logo-full.png',
  'images/posters/war-room.jpg', 'images/posters/heaven-is-for-real.jpg', 'images/posters/inside-the-vatican.jpg', 'images/posters/saints-of-africa.jpg',
  ...T.lines.map((l) => l.file)];
for (const f of need) if (!existsSync(join(root, 'public', f))) fail(`missing public/${f}`);
if (!bad) ok(`${need.length} assets present`);

// Timing
let cursor = 0;
for (const s of T.scenes) { if (s.from !== cursor) fail(`scene ${s.id} starts at ${s.from}, expected ${cursor}`); cursor += s.durationInFrames; }
if (cursor !== T.totalFrames) fail(`scenes sum to ${cursor}, total is ${T.totalFrames}`);
for (const l of T.lines) {
  const s = T.scenes.find((x) => x.id === l.scene);
  if (l.from < s.from || l.from + l.durationInFrames > s.from + s.durationInFrames) fail(`${l.id} spills outside scene ${s.id}`);
}
for (let i = 1; i < T.lines.length; i++) if (T.lines[i].from < T.lines[i - 1].from + T.lines[i - 1].durationInFrames) fail(`${T.lines[i].id} overlaps ${T.lines[i - 1].id}`);
const scoreSec = (statSync(join(root, 'public/audio/score.wav')).size - 44) / (48000 * 4);
if (scoreSec + 0.05 < T.totalFrames / T.fps) fail(`score is ${scoreSec.toFixed(2)}s, film is ${(T.totalFrames / T.fps).toFixed(2)}s: run npm run score`);
if (!bad) ok(`timeline ${T.seconds}s, ${T.scenes.length} scenes, ${T.lines.length} narration lines, music covers the film`);

// Secrets: nothing that looks like a credential may live in this project
const SKIP = new Set(['node_modules', 'out', 'build', '.git', '.scratch-raw']);
const pat = /BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY|"private_key"\s*:|AIza[0-9A-Za-z_-]{35}|sk_live_[0-9A-Za-z]{10,}|gh[pousr]_[0-9A-Za-z]{30,}|AKIA[0-9A-Z]{16}|xox[bap]-[0-9A-Za-z-]{10,}/;
const walk = (d) => { for (const n of readdirSync(d)) { if (SKIP.has(n)) continue; const p = join(d, n); const st = statSync(p); if (st.isDirectory()) walk(p); else {
  if (/^\.env(\.|$)|\.pem$|\.key$|\.p12$|service.?account|adminsdk/i.test(n) && !n.endsWith('.example')) fail(`sensitive-looking file: ${relative(root, p)}`);
  if (st.size < 2e6 && /\.(m?[jt]sx?|json|ya?ml|md|txt|ps1|py|html|css)$/.test(n) && pat.test(readFileSync(p, 'utf8'))) fail(`credential-like content in ${relative(root, p)}`);
} } };
walk(root);
if (!bad) ok('no credential-like files or content');
if (bad) { console.error(`${bad} problem(s)`); process.exit(1); }
