// Small, dependency-free DSP toolkit for the audio pipeline: WAV I/O, filters, dynamics, reverb.
// Everything is deterministic: the same inputs always produce the same samples.
import { readFileSync, writeFileSync } from 'node:fs';

export const SR = 48000;

// ---------- WAV ----------
export function readWav(path) {
  const b = readFileSync(path);
  if (b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WAVE') throw new Error(`${path}: not a WAV file`);
  let off = 12, fmt = null, data = null;
  while (off + 8 <= b.length) {
    const id = b.toString('ascii', off, off + 4), size = b.readUInt32LE(off + 4);
    if (id === 'fmt ') fmt = { format: b.readUInt16LE(off + 8), channels: b.readUInt16LE(off + 10), rate: b.readUInt32LE(off + 12), bits: b.readUInt16LE(off + 22) };
    if (id === 'data') data = { start: off + 8, size: Math.min(size, b.length - off - 8) };
    off += 8 + size + (size & 1);
  }
  if (!fmt || !data) throw new Error(`${path}: missing fmt or data chunk`);
  const bytes = fmt.bits / 8, frames = Math.floor(data.size / (bytes * fmt.channels));
  const ch = Array.from({ length: fmt.channels }, () => new Float32Array(frames));
  for (let i = 0; i < frames; i++) for (let c = 0; c < fmt.channels; c++) {
    const p = data.start + (i * fmt.channels + c) * bytes;
    ch[c][i] = fmt.format === 3 ? b.readFloatLE(p) : fmt.bits === 16 ? b.readInt16LE(p) / 32768 : fmt.bits === 24 ? (b.readIntLE(p, 3)) / 8388608 : b.readInt32LE(p) / 2147483648;
  }
  return { rate: fmt.rate, channels: ch };
}

export function writeWav(path, channels, rate = SR) {
  const n = channels[0].length, nc = channels.length;
  const b = Buffer.alloc(44 + n * nc * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * nc * 2, 4); b.write('WAVE', 8);
  b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(nc, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * nc * 2, 28); b.writeUInt16LE(nc * 2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(n * nc * 2, 40);
  // TPDF dither, seeded, so output is byte-identical run to run.
  const rnd = rng(7);
  for (let i = 0; i < n; i++) for (let c = 0; c < nc; c++) {
    const v = channels[c][i] + (rnd() - rnd()) / 65536;
    b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(v * 32767))), 44 + (i * nc + c) * 2);
  }
  writeFileSync(path, b);
}

// ---------- randomness ----------
export function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ---------- filters (RBJ biquads) ----------
export function biquad(type, f, q = 0.707, gainDb = 0, rate = SR) {
  const w = (2 * Math.PI * f) / rate, cw = Math.cos(w), sw = Math.sin(w), a = sw / (2 * q), A = Math.pow(10, gainDb / 40);
  let b0, b1, b2, a0, a1, a2;
  switch (type) {
    case 'lp': b0 = (1 - cw) / 2; b1 = 1 - cw; b2 = b0; a0 = 1 + a; a1 = -2 * cw; a2 = 1 - a; break;
    case 'hp': b0 = (1 + cw) / 2; b1 = -(1 + cw); b2 = b0; a0 = 1 + a; a1 = -2 * cw; a2 = 1 - a; break;
    case 'bp': b0 = a; b1 = 0; b2 = -a; a0 = 1 + a; a1 = -2 * cw; a2 = 1 - a; break;
    case 'peak': b0 = 1 + a * A; b1 = -2 * cw; b2 = 1 - a * A; a0 = 1 + a / A; a1 = -2 * cw; a2 = 1 - a / A; break;
    case 'lowshelf': { const s = 2 * Math.sqrt(A) * a; b0 = A * (A + 1 - (A - 1) * cw + s); b1 = 2 * A * (A - 1 - (A + 1) * cw); b2 = A * (A + 1 - (A - 1) * cw - s); a0 = A + 1 + (A - 1) * cw + s; a1 = -2 * (A - 1 + (A + 1) * cw); a2 = A + 1 + (A - 1) * cw - s; break; }
    case 'highshelf': { const s = 2 * Math.sqrt(A) * a; b0 = A * (A + 1 + (A - 1) * cw + s); b1 = -2 * A * (A - 1 + (A + 1) * cw); b2 = A * (A + 1 + (A - 1) * cw - s); a0 = A + 1 - (A - 1) * cw + s; a1 = 2 * (A - 1 - (A + 1) * cw); a2 = A + 1 - (A - 1) * cw - s; break; }
    default: throw new Error(type);
  }
  const c = [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return (x) => { const y = c[0] * x + c[1] * x1 + c[2] * x2 - c[3] * y1 - c[4] * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; };
}
export function filterBuf(buf, ...filters) { for (const f of filters) for (let i = 0; i < buf.length; i++) buf[i] = f(buf[i]); return buf; }

// One-pole lowpass whose cutoff can move per sample (for swept risers / string brightness).
export function onePole() { let y = 0; return (x, f, rate = SR) => { const k = 1 - Math.exp((-2 * Math.PI * f) / rate); y += k * (x - y); return y; }; }

// ---------- dynamics ----------
export function compress(buf, { threshold = -18, ratio = 3, attack = 0.006, release = 0.12, makeup = 0 } = {}, rate = SR) {
  const ga = Math.exp(-1 / (attack * rate)), gr = Math.exp(-1 / (release * rate));
  let env = 0;
  for (let i = 0; i < buf.length; i++) {
    const lv = Math.abs(buf[i]);
    env = lv > env ? ga * env + (1 - ga) * lv : gr * env + (1 - gr) * lv;
    const db = 20 * Math.log10(env + 1e-9);
    const red = db > threshold ? (db - threshold) * (1 - 1 / ratio) : 0;
    buf[i] *= Math.pow(10, (makeup - red) / 20);
  }
  return buf;
}
export function softClip(x) { return Math.tanh(x); }
export function peak(buf) { let p = 0; for (const v of buf) p = Math.max(p, Math.abs(v)); return p; }
export function rmsDb(buf) { let s = 0; for (const v of buf) s += v * v; return 10 * Math.log10(s / buf.length + 1e-12); }

// Trim leading/trailing silence (gate on a short RMS window), keeping a small pad.
export function trimSilence(buf, { thresholdDb = -48, padStart = 0.02, padEnd = 0.12 } = {}, rate = SR) {
  const win = Math.round(rate * 0.01), th = Math.pow(10, thresholdDb / 20);
  const loud = (i) => { let s = 0; for (let j = i; j < Math.min(buf.length, i + win); j++) s += buf[j] * buf[j]; return Math.sqrt(s / win) > th; };
  let a = 0; while (a < buf.length && !loud(a)) a += win;
  let b = buf.length - win; while (b > a && !loud(b)) b -= win;
  a = Math.max(0, a - Math.round(padStart * rate)); b = Math.min(buf.length, b + win + Math.round(padEnd * rate));
  const out = buf.slice(a, b);
  const f = Math.round(0.004 * rate); for (let i = 0; i < f && i < out.length; i++) { out[i] *= i / f; out[out.length - 1 - i] *= i / f; }
  return out;
}

// ---------- reverb (Freeverb-style: 8 combs + 4 allpasses per side) ----------
export function reverb(L, R, { room = 0.86, damp = 0.35, wet = 0.3, width = 1, preDelay = 0.02 } = {}, rate = SR) {
  const scale = rate / 44100;
  const combT = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617].map((t) => Math.round(t * scale));
  const apT = [556, 441, 341, 225].map((t) => Math.round(t * scale));
  const spread = Math.round(23 * scale), pd = Math.round(preDelay * rate);
  const mk = (sp) => ({
    combs: combT.map((t) => ({ b: new Float32Array(t + sp), i: 0, f: 0 })),
    aps: apT.map((t) => ({ b: new Float32Array(t + sp), i: 0 })),
  });
  const sides = [mk(0), mk(spread)];
  const n = L.length, outL = new Float32Array(n), outR = new Float32Array(n);
  const fb = room, d = damp;
  for (let i = 0; i < n; i++) {
    const j = i - pd;
    const inp = j >= 0 ? (L[j] + R[j]) * 0.015 : 0;
    for (let s = 0; s < 2; s++) {
      let acc = 0;
      for (const c of sides[s].combs) {
        const y = c.b[c.i]; c.f = y * (1 - d) + c.f * d; c.b[c.i] = inp + c.f * fb; c.i = (c.i + 1) % c.b.length; acc += y;
      }
      for (const a of sides[s].aps) { const y = a.b[a.i]; a.b[a.i] = acc + y * 0.5; a.i = (a.i + 1) % a.b.length; acc = y - acc; }
      if (s === 0) outL[i] = acc; else outR[i] = acc;
    }
  }
  const w1 = wet * (width / 2 + 0.5), w2 = wet * ((1 - width) / 2);
  for (let i = 0; i < n; i++) { const a = outL[i], b = outR[i]; outL[i] = a * w1 + b * w2; outR[i] = b * w1 + a * w2; }
  return [outL, outR];
}
