// Turns the raw scratch voice (voiceover/.scratch-raw) into public/audio/vo/<id>.wav:
// 10% deeper and paced to commercial delivery (SAPI reads slowly), warm broadcast EQ, gentle compression, silence trimmed, level-matched.
// Pitch and tempo use Remotion's bundled FFmpeg; the rest is scripts/lib/dsp.mjs.
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdirSync, existsSync, unlinkSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readWav, writeWav, biquad, filterBuf, compress, trimSilence, rmsDb, peak } from './lib/dsp.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { lines } = JSON.parse(readFileSync(join(root, 'voiceover/script.json'), 'utf8'));
const outDir = join(root, 'public/audio/vo');
mkdirSync(outDir, { recursive: true });

const PITCH = 0.9, SPEED = 1.1;
for (const l of lines) {
  const src = join(root, 'voiceover/.scratch-raw', `${l.id}.wav`);
  if (!existsSync(src)) { console.warn(`missing ${src}`); continue; }
  const tmp = join(root, 'voiceover/.scratch-raw', `${l.id}.pitched.wav`);
  execFileSync('npx', ['remotion', 'ffmpeg', '-y', '-loglevel', 'error', '-i', src, '-af', `asetrate=${48000 * PITCH},aresample=48000,atempo=${(SPEED / PITCH).toFixed(4)}`, '-ac', '1', '-c:a', 'pcm_s16le', tmp], { stdio: 'inherit', shell: process.platform === 'win32' });
  let x = readWav(tmp).channels[0];
  unlinkSync(tmp);
  filterBuf(x, biquad('hp', 65, 0.7), biquad('lowshelf', 160, 0.7, 3.5), biquad('peak', 380, 1.2, -2), biquad('peak', 3200, 1.1, 2.5), biquad('lp', 10500, 0.7));
  compress(x, { threshold: -22, ratio: 3, attack: 0.008, release: 0.14 });
  x = trimSilence(x);
  const g = Math.pow(10, (-19 - rmsDb(x)) / 20);
  for (let i = 0; i < x.length; i++) x[i] *= g;
  const p = peak(x); if (p > 0.89) for (let i = 0; i < x.length; i++) x[i] *= 0.89 / p;
  writeWav(join(outDir, `${l.id}.wav`), [x]);
  process.stdout.write(`${l.id} ${(x.length / 48000).toFixed(2)}s  `);
}
console.log('\ndone');
