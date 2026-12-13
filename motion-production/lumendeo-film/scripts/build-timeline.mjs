// Builds src/data/timeline.json from the narration: every scene's length follows the measured voiceover,
// so dropping in a new recording and re-running this keeps picture, music and voice in sync.
//   node scripts/build-timeline.mjs
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const FPS = 30;
const { lines } = JSON.parse(readFileSync(join(root, 'voiceover/script.json'), 'utf8'));

// Scene shape around the narration (seconds). leadIn: picture before the first line.
// tail: picture after the last line's pause. min: the scene never gets shorter than this.
const SCENES = [
  { id: 'opening', title: 'When life gets heavy', leadIn: 2.6, tail: 0.2, min: 11 },
  { id: 'family', title: 'Make your weekends mean something', leadIn: 0.5, tail: 0.1, min: 12 },
  { id: 'together', title: 'The moments that matter', leadIn: 0.6, tail: 0.3, min: 9.5 },
  { id: 'montage', title: 'The power of an impactful story', leadIn: 0.8, tail: 0.2, min: 14 },
  { id: 'brand', title: 'Meet LumenDeo TV', leadIn: 1.1, tail: 0.2, min: 16 },
  { id: 'finale', title: 'The final experience', leadIn: 0.3, tail: 3.8, min: 12 },
];

function durationSeconds(id) {
  const wav = join(root, 'public/audio/vo', `${id}.wav`);
  if (existsSync(wav)) {
    const b = readFileSync(wav);
    let off = 12, rate = 0, block = 0;
    while (off + 8 <= b.length) {
      const cid = b.toString('ascii', off, off + 4), size = b.readUInt32LE(off + 4);
      if (cid === 'fmt ') { rate = b.readUInt32LE(off + 12); block = b.readUInt16LE(off + 20); }
      if (cid === 'data') return { file: `audio/vo/${id}.wav`, seconds: Math.min(size, b.length - off - 8) / (rate * block) };
      off += 8 + size + (size & 1);
    }
  }
  const mp3 = join(root, 'public/audio/vo', `${id}.mp3`);
  if (existsSync(mp3)) {
    const out = execFileSync('npx', ['remotion', 'ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', mp3], { shell: process.platform === 'win32' }).toString();
    return { file: `audio/vo/${id}.mp3`, seconds: parseFloat(out) };
  }
  throw new Error(`No narration for ${id}: add public/audio/vo/${id}.wav or .mp3`);
}

const f = (s) => Math.round(s * FPS);
let cursor = 0;
const scenes = [], outLines = [];
for (const sc of SCENES) {
  const mine = lines.filter((l) => l.scene === sc.id);
  const from = cursor;
  let t = from + f(sc.leadIn);
  for (const l of mine) {
    const d = durationSeconds(l.id);
    const dur = Math.ceil(d.seconds * FPS);
    outLines.push({ id: l.id, scene: sc.id, text: l.text, file: d.file, from: t, durationInFrames: dur });
    t += dur + f(l.pauseAfter);
  }
  const natural = t + f(sc.tail) - from;
  const durationInFrames = Math.max(natural, f(sc.min));
  scenes.push({ id: sc.id, title: sc.title, from, durationInFrames });
  cursor = from + durationInFrames;
}

const L = Object.fromEntries(outLines.map((l) => [l.id, l]));
const S = Object.fromEntries(scenes.map((s) => [s.id, s]));
// Musical and visual cue points (absolute frames), shared by the picture and the score.
const cues = {
  beamOn: f(1.0),
  firstWord: L.vo01.from,
  lightSweep: S.family.from,
  familyWarm: S.family.from + f(0.4),
  together: S.together.from,
  throughTheScreen: S.montage.from,
  montageBuild: L.vo09.from,
  wordFaith: L.vo09.from + Math.round(L.vo09.durationInFrames * 0.62),
  wordCourage: L.vo10.from - f(0.15),
  wordHope: L.vo10.from + Math.round(L.vo10.durationInFrames * 0.45),
  wordRedemption: L.vo10.from + L.vo10.durationInFrames + f(0.1),
  darkness: S.brand.from,
  screenOn: S.brand.from + f(1.0),
  meetTitle: L.vo11.from + Math.round(L.vo11.durationInFrames * 0.55),
  posterWall: L.vo12.from,
  interface: L.vo13.from,
  reimagined: L.vo14.from,
  finale: S.finale.from,
  peak: L.vo16.from - f(0.3),
  pullBack: L.vo16.from + L.vo16.durationInFrames,
  logoForm: L.vo17.from - f(0.7),
  logoLand: L.vo17.from + f(0.2),
  endCard: L.vo18.from,
  url: L.vo19.from + Math.round(L.vo19.durationInFrames * 0.5),
};
const totalFrames = cursor;
const timeline = { fps: FPS, totalFrames, seconds: +(totalFrames / FPS).toFixed(2), scenes, lines: outLines, cues };
writeFileSync(join(root, 'src/data/timeline.json'), JSON.stringify(timeline, null, 2) + '\n');
console.log(`timeline: ${timeline.seconds}s (${totalFrames} frames)`);
for (const s of scenes) console.log(`  ${s.id.padEnd(9)} ${(s.from / FPS).toFixed(2).padStart(6)}s  +${(s.durationInFrames / FPS).toFixed(2)}s`);
