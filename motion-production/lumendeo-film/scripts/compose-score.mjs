// Original score and sound design for the LumenDeo TV film, synthesised from code (no samples, no third-party audio).
// Reads src/data/timeline.json, so every hit, swell and transition lands on the picture.
// Writes two stems the film mixes: public/audio/score.wav (music, ducked under the narrator) and public/audio/sfx.wav.
//   node scripts/compose-score.mjs
import { readFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SR, writeWav, rng, biquad, onePole, reverb, compress, peak } from './lib/dsp.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const T = JSON.parse(readFileSync(join(root, 'src/data/timeline.json'), 'utf8'));
const sec = (frames) => frames / T.fps;
const S = Object.fromEntries(T.scenes.map((s) => [s.id, { start: sec(s.from), end: sec(s.from + s.durationInFrames) }]));
const C = Object.fromEntries(Object.entries(T.cues).map(([k, v]) => [k, sec(v)]));
const L = Object.fromEntries(T.lines.map((l) => [l.id, { start: sec(l.from), end: sec(l.from + l.durationInFrames) }]));
const END = T.totalFrames / T.fps + 0.25;
const N = Math.ceil(END * SR);

// Buses: [L, R]
const bus = () => [new Float32Array(N), new Float32Array(N)];
const piano = bus(), strings = bus(), low = bus(), choir = bus(), perc = bus(), sfx = bus(), drone = bus();
const R = rng(20261212);

const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
const NOTE = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
const m = (name) => { const r = /^([A-G][b#]?)(-?\d)$/.exec(name); return 12 * (+r[2] + 1) + NOTE[r[1]]; };
const panGains = (p) => [Math.cos((p + 1) * Math.PI / 4), Math.sin((p + 1) * Math.PI / 4)];
const add = (b, i, v, gl, gr) => { if (i >= 0 && i < N) { b[0][i] += v * gl; b[1][i] += v * gr; } };

// ---------------- instruments ----------------
// Piano: inharmonic partials with per-partial decay, velocity-dependent brightness and a soft hammer.
function pianoNote(t, midi, vel = 0.6, dur = 3, pan = null) {
  const f0 = hz(midi), B = 0.00035, i0 = Math.round(t * SR);
  const len = Math.round(Math.min(dur + 1.6, 9) * SR);
  const p = pan ?? Math.max(-0.6, Math.min(0.6, (midi - 62) / 30));
  const [gl, gr] = panGains(p);
  const partials = Math.min(14, Math.floor(9000 / f0));
  const bright = 0.6 + vel * 0.9;
  const rel = Math.round(dur * SR);
  for (let k = 1; k <= partials; k++) {
    const fk = f0 * k * Math.sqrt(1 + B * k * k);
    const amp = vel * Math.pow(k, -1.15 - (1 - vel) * 0.8) * (k === 1 ? 1 : bright / k ** 0.15);
    const decay = (0.55 + 0.38 * k) * (f0 / 260) ** 0.35;
    const w = 2 * Math.PI * fk / SR;
    let c = Math.cos(w), s = Math.sin(w), re = 1, im = 0;
    for (let n = 0; n < len; n++) {
      const tt = n / SR;
      let env = Math.exp(-tt * decay) * Math.min(1, n / (0.0025 * SR));
      if (n > rel) env *= Math.exp(-(n - rel) / (0.25 * SR));
      const nre = re * c - im * s; im = re * s + im * c; re = nre;
      add(piano, i0 + n, im * amp * env * 0.22, gl, gr);
    }
  }
  // hammer
  const hp = biquad('bp', Math.min(4000, f0 * 6), 1.2);
  for (let n = 0; n < 0.012 * SR; n++) add(piano, i0 + n, hp((R() * 2 - 1)) * vel * 0.05 * (1 - n / (0.012 * SR)), gl, gr);
}

// Band-limited saw (polyBLEP)
function blep(t, dt) { if (t < dt) { t /= dt; return t + t - t * t - 1; } if (t > 1 - dt) { t = (t - 1) / dt; return t * t + t + t + 1; } return 0; }

// String ensemble: detuned saws per note, vibrato, slow bow attack, moving lowpass.
function stringChord(t0, t1, midis, { vol = 0.12, attack = 1.2, release = 1.6, cutoff = 1800, cutoffEnd = null, voices = 5, target = strings, spread = 0.7, vib = 0.004 } = {}) {
  const i0 = Math.round(t0 * SR), i1 = Math.round((t1 + release) * SR);
  for (const [ni, mid] of midis.entries()) {
    for (let v = 0; v < voices; v++) {
      const det = (v - (voices - 1) / 2) * 0.0045 + (R() - 0.5) * 0.002;
      const f = hz(mid) * (1 + det);
      const p = ((v / (voices - 1 || 1)) * 2 - 1) * spread * 0.8 + (ni % 2 ? 0.1 : -0.1);
      const [gl, gr] = panGains(Math.max(-1, Math.min(1, p)));
      const lp1 = onePole(), lp2 = onePole();
      let ph = R(), vph = R() * 6.28;
      const vr = 4.6 + R() * 1.2;
      for (let i = i0; i < i1 && i < N; i++) {
        const tt = (i - i0) / SR, len = t1 - t0;
        let env = Math.min(1, tt / attack);
        env = env * env * (3 - 2 * env);
        if (tt > len) env *= Math.max(0, 1 - (tt - len) / release) ** 2;
        if (env <= 0) continue;
        const vibAmt = vib * Math.min(1, tt / 1.5);
        const fi = f * (1 + vibAmt * Math.sin(vph));
        vph += 2 * Math.PI * vr / SR;
        const dt = fi / SR;
        ph += dt; if (ph >= 1) ph -= 1;
        const saw = 2 * ph - 1 - blep(ph, dt);
        const co = cutoffEnd == null ? cutoff : cutoff + (cutoffEnd - cutoff) * Math.min(1, tt / len);
        const y = lp2(lp1(saw, co * (0.7 + 0.3 * env)), co * 1.4);
        add(target, i, y * env * vol / Math.sqrt(voices), gl, gr);
      }
    }
  }
}

// Short bowed notes for ostinatos.
function ostinato(t0, t1, pattern, bpm, { vol = 0.1, cutoff = 900, sub = 4 } = {}) {
  const step = 60 / bpm / (sub / 2);
  let k = 0;
  for (let t = t0; t < t1 - 0.05; t += step, k++) {
    const mid = pattern(t, k);
    if (mid == null) continue;
    const accent = k % sub === 0 ? 1 : 0.72;
    stringChord(t, t + step * 0.55, [mid], { vol: vol * accent, attack: 0.02, release: 0.12, cutoff, voices: 3, target: low, spread: 0.3, vib: 0 });
  }
}

// Choir "ah": saw voices through three vowel formants.
function choirChord(t0, t1, midis, { vol = 0.09, attack = 1.6, release = 2 } = {}) {
  const tmp = new Float32Array(Math.round((t1 - t0 + release) * SR));
  const tmpR = new Float32Array(tmp.length);
  stringChordInto(tmp, tmpR, t1 - t0, midis, attack, release);
  const fl = [biquad('bp', 730, 6), biquad('bp', 1090, 7), biquad('bp', 2440, 9)];
  const fr = [biquad('bp', 730, 6), biquad('bp', 1090, 7), biquad('bp', 2440, 9)];
  const i0 = Math.round(t0 * SR);
  for (let n = 0; n < tmp.length; n++) {
    const l = fl[0](tmp[n]) + fl[1](tmp[n]) * 0.55 + fl[2](tmp[n]) * 0.25;
    const r = fr[0](tmpR[n]) + fr[1](tmpR[n]) * 0.55 + fr[2](tmpR[n]) * 0.25;
    if (i0 + n < N) { choir[0][i0 + n] += l * vol * 3; choir[1][i0 + n] += r * vol * 3; }
  }
}
function stringChordInto(L, Rr, len, midis, attack, release) {
  for (const mid of midis) for (let v = 0; v < 4; v++) {
    const f = hz(mid) * (1 + (v - 1.5) * 0.006);
    const [gl, gr] = panGains((v / 3) * 1.4 - 0.7);
    let ph = R(), vph = R() * 6.28;
    for (let n = 0; n < L.length; n++) {
      const tt = n / SR;
      let env = Math.min(1, tt / attack); env *= env;
      if (tt > len) env *= Math.max(0, 1 - (tt - len) / release);
      const fi = f * (1 + 0.006 * Math.sin(vph)); vph += 2 * Math.PI * 5.2 / SR;
      const dt = fi / SR; ph += dt; if (ph >= 1) ph -= 1;
      const y = (2 * ph - 1 - blep(ph, dt)) * env / 4;
      L[n] += y * gl; Rr[n] += y * gr;
    }
  }
}

// Taiko / cinematic drum: pitch-dropping sine body + skin noise.
function drum(t, { vol = 0.5, f0 = 110, f1 = 48, decay = 0.55, noise = 0.25, pan = 0 } = {}) {
  const i0 = Math.round(t * SR), len = Math.round(decay * 3 * SR), [gl, gr] = panGains(pan);
  const bp = biquad('bp', 260, 0.9); let ph = 0;
  for (let n = 0; n < len; n++) {
    const tt = n / SR, f = f1 + (f0 - f1) * Math.exp(-tt * 28);
    ph += 2 * Math.PI * f / SR;
    const env = Math.exp(-tt / decay) * Math.min(1, n / 40);
    const body = Math.tanh(Math.sin(ph) * 1.6) * env;
    const skin = bp(R() * 2 - 1) * Math.exp(-tt * 30) * noise;
    add(perc, i0 + n, (body + skin) * vol, gl, gr);
  }
}

// Trailer impact: sub boom + crack + long tail. Goes to sfx bus.
function impact(t, { vol = 0.8, sub = 42, crack = 0.6, tail = 3.2 } = {}) {
  const i0 = Math.round(t * SR), len = Math.round(tail * SR);
  const hp = biquad('hp', 900, 0.7), lp = biquad('lp', 5000, 0.7);
  let ph = 0;
  for (let n = 0; n < len; n++) {
    const tt = n / SR, f = sub + 70 * Math.exp(-tt * 18);
    ph += 2 * Math.PI * f / SR;
    const boom = Math.tanh(Math.sin(ph) * 2.2) * Math.exp(-tt / (tail * 0.35)) * Math.min(1, n / 30);
    const cr = lp(hp(R() * 2 - 1)) * Math.exp(-tt * 9) * crack;
    add(sfx, i0 + n, (boom * 0.9 + cr) * vol, 1, 1);
  }
}

// Noise riser into time `t` (ends there), with rising tone.
function riser(t, dur, { vol = 0.25, f0 = 300, f1 = 7000, tone = true } = {}) {
  const i0 = Math.round((t - dur) * SR), len = Math.round(dur * SR);
  const fl = biquad('bp', 1000, 2); let ph = 0;
  const bps = [], bpsR = [];
  for (let n = 0; n < len; n++) {
    const x = n / len, f = f0 * Math.pow(f1 / f0, x * x);
    if (n % 64 === 0) { bps[0] = biquad('bp', f, 1.6); bpsR[0] = biquad('bp', f * 1.03, 1.6); }
    const env = Math.pow(x, 2.2) * vol;
    const nl = bps[0](R() * 2 - 1), nr = bpsR[0](R() * 2 - 1);
    ph += 2 * Math.PI * (120 + 900 * x * x) / SR;
    const tn = tone ? Math.sin(ph) * 0.25 + Math.sin(ph * 1.5) * 0.12 : 0;
    const i = i0 + n; if (i >= 0 && i < N) { sfx[0][i] += (nl + tn) * env; sfx[1][i] += (nr + tn) * env; }
  }
  void fl;
}

// Whoosh centred on `t`: band sweeps up then down, pans across.
function whoosh(t, dur = 1.4, { vol = 0.35, peakF = 2600 } = {}) {
  const i0 = Math.round((t - dur / 2) * SR), len = Math.round(dur * SR);
  let fL = null, fR = null;
  for (let n = 0; n < len; n++) {
    const x = n / len, bell = Math.sin(Math.PI * x) ** 2;
    if (n % 64 === 0) { const f = 200 + peakF * bell; fL = biquad('bp', f, 1.1); fR = biquad('bp', f * 1.05, 1.1); }
    const [gl, gr] = panGains(-0.8 + 1.6 * x);
    const i = i0 + n; if (i >= 0 && i < N) { sfx[0][i] += fL(R() * 2 - 1) * bell * vol * gl * 1.4; sfx[1][i] += fR(R() * 2 - 1) * bell * vol * gr * 1.4; }
  }
}

// Reverse cymbal swell ending at t.
function reverseSwell(t, dur = 1.6, vol = 0.18) {
  const i0 = Math.round((t - dur) * SR), len = Math.round(dur * SR);
  const hl = biquad('hp', 5000, 0.7), hr = biquad('hp', 5200, 0.7);
  for (let n = 0; n < len; n++) { const e = Math.pow(n / len, 3) * vol; const i = i0 + n; if (i >= 0 && i < N) { sfx[0][i] += hl(R() * 2 - 1) * e; sfx[1][i] += hr(R() * 2 - 1) * e; } }
}

// Glass/bell shimmer: sparse high sine bells with long decay.
function shimmer(t0, t1, notes, { density = 6, vol = 0.05 } = {}) {
  for (let t = t0; t < t1; t += 1 / density) {
    const mid = notes[Math.floor(R() * notes.length)] + 12 * Math.floor(R() * 2);
    bell(t + R() * 0.08, mid, vol * (0.6 + R() * 0.4), sfx, R() * 1.6 - 0.8);
  }
}
function bell(t, mid, vol, target = sfx, pan = 0) {
  const f = hz(mid), i0 = Math.round(t * SR), len = Math.round(2.8 * SR), [gl, gr] = panGains(pan);
  const ratios = [1, 2.76, 5.4, 8.93], amps = [1, 0.4, 0.2, 0.1];
  for (let n = 0; n < len; n++) {
    const tt = n / SR; let y = 0;
    for (let k = 0; k < 4; k++) y += Math.sin(2 * Math.PI * f * ratios[k] * tt) * amps[k] * Math.exp(-tt * (1.4 + k * 1.8));
    add(target, i0 + n, y * vol * Math.min(1, n / 60), gl, gr);
  }
}

// Rain: filtered noise bed + random droplets.
function rain(t0, t1, vol = 0.07) {
  const i0 = Math.round(t0 * SR), i1 = Math.round(t1 * SR);
  const hl = biquad('hp', 900, 0.6), ll = biquad('lp', 7000, 0.6), hr = biquad('hp', 950, 0.6), lr = biquad('lp', 6800, 0.6);
  for (let i = i0; i < i1 && i < N; i++) {
    const tt = (i - i0) / SR, e = Math.min(1, tt / 2.5) * Math.min(1, (i1 - i) / (1.5 * SR)) * vol;
    sfx[0][i] += ll(hl(R() * 2 - 1)) * e; sfx[1][i] += lr(hr(R() * 2 - 1)) * e;
  }
  for (let t = t0; t < t1; t += 0.018 + R() * 0.05) {
    const f = 2500 + R() * 4500, bp = biquad('bp', f, 8), [gl, gr] = panGains(R() * 2 - 1), a = vol * (0.5 + R() * 1.3);
    const e0 = Math.min(1, (t - t0) / 2.5) * Math.min(1, (t1 - t) / 1.5);
    const i = Math.round(t * SR);
    for (let n = 0; n < 0.02 * SR; n++) add(sfx, i + n, bp(n < 6 ? R() * 2 - 1 : 0) * a * e0 * 3, gl, gr);
  }
}

// Sub drone with slow movement.
function droneNote(t0, t1, mid, vol = 0.12, fadeIn = 3, fadeOut = 3) {
  const f = hz(mid), i0 = Math.round(t0 * SR), i1 = Math.round(t1 * SR);
  for (let i = i0; i < i1 && i < N; i++) {
    const tt = (i - i0) / SR, e = Math.min(1, tt / fadeIn) * Math.min(1, (i1 - i) / (fadeOut * SR)) * vol;
    const y = Math.sin(2 * Math.PI * f * tt) + 0.35 * Math.sin(2 * Math.PI * f * 2.003 * tt) * (0.6 + 0.4 * Math.sin(tt * 0.7));
    drone[0][i] += y * e; drone[1][i] += y * e;
  }
}

// ---------------- chords ----------------
const chord = (root, quality, oct = 3) => {
  const r = m(`${root}${oct}`);
  const iv = { maj: [0, 4, 7], min: [0, 3, 7], sus4: [0, 5, 7], sus2: [0, 2, 7], maj7: [0, 4, 7, 11], add9: [0, 4, 7, 14], min7: [0, 3, 7, 10] }[quality];
  return iv.map((x) => r + x);
};
// String voicing: bass an octave down, chord tones spread upward.
const voiceStrings = (c) => [c[0] - 12, c[0], c[1] + 12, c[2], c[2] + 12];

// =====================================================================
// SCENE 1 — WHEN LIFE GETS HEAVY (D minor, sparse, rain)
const O = S.opening;
rain(0.2, S.family.start + 1.2, 0.055);
droneNote(0.3, S.family.start + 0.8, m('D2'), 0.035, 4, 1.5);
shimmer(C.beamOn - 0.1, C.beamOn + 1.4, [m('A5'), m('D6'), m('E6')], { density: 4, vol: 0.022 });
reverseSwell(C.beamOn + 0.1, 1.1, 0.06);
{
  const t = C.firstWord - 0.4;
  stringChord(t, O.end, [m('D3'), m('A3'), m('F4')], { vol: 0.05, attack: 3.5, cutoff: 900, cutoffEnd: 1300 });
  // Lonely piano: falling figure, answering the narration.
  const mel = [['D5', 0], ['A4', 1.1], ['F4', 2.2], ['E4', 3.6], ['D4', 4.6], ['F4', 6.2], ['C5', 7.3], ['Bb4', 8.2], ['A4', 9.0]];
  for (const [n, d] of mel) if (t + d < O.end - 0.3) pianoNote(t + d, m(n), 0.32, 2.6);
  for (const [n, d] of [['D3', 0], ['Bb2', 4.6], ['F3', 7.3]]) if (t + d < O.end) pianoNote(t + d, m(n), 0.28, 4);
}
reverseSwell(C.lightSweep, 1.8, 0.16);
whoosh(C.lightSweep, 1.6, { vol: 0.22, peakF: 3800 });

// =====================================================================
// SCENE 2 — FAMILY (warm Bb major, flowing piano)
const F = S.family;
{
  const bpm = 76, beat = 60 / bpm, bar = beat * 4;
  const prog = [['Bb', 'maj'], ['F', 'maj'], ['G', 'min'], ['Eb', 'maj'], ['Bb', 'maj'], ['F', 'maj'], ['Eb', 'maj'], ['F', 'sus4']];
  const t0 = F.start + 0.1;
  for (let b = 0; t0 + b * bar < F.end + 0.1 && b < prog.length; b++) {
    const c = chord(prog[b][0], prog[b][1], 3), ts = t0 + b * bar;
    const arp = [c[0] - 12, c[2] - 12, c[0], c[1], c[2], c[1], c[0], c[2] - 12];
    arp.forEach((n, k) => { const tt = ts + k * beat / 2; if (tt < F.end) pianoNote(tt, n, k === 0 ? 0.42 : 0.3, beat * 1.2); });
    if (b >= 1) stringChord(ts, Math.min(ts + bar, F.end + 0.4), voiceStrings(c), { vol: 0.045 + b * 0.004, attack: 1.4, release: 1.2, cutoff: 1500 });
  }
  // Simple top melody in bars 3-6
  const mel = [['F5', 2, 1.5], ['D5', 3.5, 0.5], ['Eb5', 4, 1], ['D5', 5, 1], ['Bb4', 6, 2], ['C5', 8, 1.5], ['D5', 9.5, 0.5], ['F5', 10, 2], ['G5', 12, 1.5], ['F5', 13.5, 0.5], ['Eb5', 14, 2]];
  for (const [n, b, d] of mel) { const tt = t0 + bar * 2 + b * beat; if (tt < F.end - 0.2) pianoNote(tt, m(n), 0.42, d * beat + 0.4, 0.15); }
}

// =====================================================================
// SCENE 3 — TOGETHER (intimate, cello line)
const TG = S.together;
{
  const span = (TG.end - TG.start) / 4;
  const prog = [['G', 'min'], ['Eb', 'maj'], ['Bb', 'maj'], ['F', 'maj']];
  prog.forEach(([r, q], k) => {
    const ts = TG.start + k * span, c = chord(r, q, 3);
    stringChord(ts, ts + span, voiceStrings(c), { vol: 0.06, attack: 1.0, release: 1.2, cutoff: 1700 });
    pianoNote(ts, c[0] - 12, 0.38, span);
    [c[0], c[1], c[2], c[1] + 12].forEach((n, j) => pianoNote(ts + 0.35 + j * span / 4.5, n, 0.26, span * 0.8));
  });
  // Cello melody (strings with single voice set, low cutoff)
  const cel = [['D3', 0, 1.3], ['Eb3', 1.3, 0.8], ['F3', 2.1, 2.0], ['G3', 4.2, 1.2], ['F3', 5.4, 0.7], ['D3', 6.1, 1.4], ['C3', 7.5, 1.6]];
  for (const [n, d, len] of cel) { const tt = TG.start + 0.3 + d; if (tt < TG.end - 0.3) stringChord(tt, tt + len, [m(n)], { vol: 0.09, attack: 0.25, release: 0.5, cutoff: 1300, voices: 3, spread: 0.2, vib: 0.006 }); }
  riser(TG.end + 0.05, 2.2, { vol: 0.16, f0: 250, f1: 6000 });
}

// =====================================================================
// SCENE 4 — STORY MONTAGE (D minor, epic build, word slams)
const MO = S.montage;
whoosh(C.throughTheScreen + 0.1, 1.2, { vol: 0.32, peakF: 4200 });
impact(C.throughTheScreen + 0.35, { vol: 0.55, tail: 3.5 });
{
  const bpm = 90, beat = 60 / bpm;
  const prog = [['D', 'min'], ['Bb', 'maj'], ['F', 'maj'], ['C', 'maj'], ['D', 'min'], ['Bb', 'maj'], ['G', 'min'], ['A', 'maj']];
  const t0 = MO.start + 0.4, seg = (MO.end - t0) / prog.length;
  prog.forEach(([r, q], k) => {
    const ts = t0 + k * seg, c = chord(r, q, 3);
    stringChord(ts, ts + seg, voiceStrings(c).concat([c[0] + 24]), { vol: 0.06 + k * 0.008, attack: 0.5, release: 0.6, cutoff: 1500 + k * 280 });
    if (k >= 2) choirChord(ts, ts + seg, [c[0] + 12, c[1] + 12, c[2] + 12], { vol: 0.03 + k * 0.004, attack: 0.8, release: 0.8 });
    pianoNote(ts, c[0] - 12, 0.5, seg);
    pianoNote(ts, c[0] + 12, 0.38, seg);
  });
  ostinato(t0, MO.end - 0.2, (t) => { const k = Math.min(prog.length - 1, Math.floor((t - t0) / seg)); return chord(prog[k][0], prog[k][1], 2)[0]; }, bpm, { vol: 0.12, cutoff: 1100, sub: 4 });
  // Drums: sparse, then driving
  for (let t = t0, k = 0; t < MO.end - 0.1; t += beat, k++) {
    const prog01 = (t - t0) / (MO.end - t0);
    if (prog01 < 0.35) { if (k % 4 === 0) drum(t, { vol: 0.38, pan: -0.2 }); }
    else if (prog01 < 0.7) { if (k % 2 === 0) drum(t, { vol: 0.42, pan: k % 4 ? 0.25 : -0.25 }); if (k % 4 === 3) drum(t + beat / 2, { vol: 0.22, f0: 180, f1: 90, decay: 0.25 }); }
    else { drum(t, { vol: 0.46, pan: k % 2 ? 0.3 : -0.3 }); drum(t + beat / 2, { vol: 0.24, f0: 200, f1: 100, decay: 0.2 }); }
  }
  for (const w of ['wordFaith', 'wordCourage', 'wordHope']) { impact(C[w], { vol: 0.5, tail: 2.2, crack: 0.45 }); reverseSwell(C[w], 0.6, 0.09); }
  impact(C.wordRedemption, { vol: 0.75, tail: 3.6 });
  riser(MO.end - 0.05, 2.6, { vol: 0.22, f0: 200, f1: 8000 });
}

// =====================================================================
// SCENE 5 — MEET LUMENDEO TV (darkness → D major majesty)
const BR = S.brand;
droneNote(BR.start, BR.start + 4, m('D2'), 0.05, 0.2, 2.5);
drum(BR.start + 0.45, { vol: 0.32, f0: 70, f1: 40, decay: 0.7, noise: 0.05 });
drum(BR.start + 0.78, { vol: 0.24, f0: 70, f1: 40, decay: 0.6, noise: 0.05 });
impact(C.screenOn, { vol: 0.85, tail: 4.5, crack: 0.5 });
shimmer(C.screenOn, C.screenOn + 2.2, [m('D6'), m('F#6'), m('A6')], { density: 7, vol: 0.03 });
{
  const prog = [['D', 'maj'], ['A', 'maj'], ['B', 'min'], ['G', 'maj'], ['D', 'maj'], ['A', 'maj'], ['G', 'maj'], ['A', 'sus4']];
  const t0 = C.screenOn, seg = (BR.end - t0) / prog.length;
  prog.forEach(([r, q], k) => {
    const ts = t0 + k * seg, c = chord(r, q, 3);
    stringChord(ts, ts + seg, voiceStrings(c), { vol: 0.055 + k * 0.004, attack: k === 0 ? 1.5 : 0.7, release: 0.8, cutoff: 1700 + k * 120 });
    choirChord(ts, ts + seg, [c[0] + 12, c[1] + 12, c[2] + 12], { vol: 0.035, attack: 1, release: 1 });
    pianoNote(ts, c[0] - 12, 0.42, seg);
    [c[0] + 12, c[2] + 12, c[1] + 24, c[2] + 12].forEach((n, j) => pianoNote(ts + j * seg / 4, n, 0.24, seg / 2, 0.2));
  });
  ostinato(C.posterWall, BR.end, (t) => { const k = Math.min(prog.length - 1, Math.floor((t - t0) / seg)); return chord(prog[k][0], prog[k][1], 2)[0]; }, 96, { vol: 0.08, cutoff: 900, sub: 4 });
  const beat = 60 / 96;
  for (let t = C.posterWall, k = 0; t < BR.end; t += beat * 2, k++) drum(t, { vol: 0.24 + Math.min(0.14, k * 0.01), pan: k % 2 ? 0.2 : -0.2 });
  whoosh(C.posterWall + 0.2, 1.1, { vol: 0.14 });
  whoosh(C.interface + 0.1, 1.0, { vol: 0.12 });
  impact(C.meetTitle, { vol: 0.42, tail: 2.5, crack: 0.3 });
  impact(C.reimagined, { vol: 0.4, tail: 2.5, crack: 0.3 });
}

// =====================================================================
// SCENE 6 — FINALE (peak, pull back, logo, signature)
const FI = S.finale;
{
  const prog = [['G', 'maj'], ['A', 'maj'], ['B', 'min'], ['G', 'maj']];
  const t0 = FI.start, seg = (C.peak - t0) / prog.length;
  prog.forEach(([r, q], k) => {
    const ts = t0 + k * seg, c = chord(r, q, 3);
    stringChord(ts, ts + seg, voiceStrings(c).concat([c[2] + 24]), { vol: 0.075 + k * 0.006, attack: 0.5, release: 0.5, cutoff: 2300 });
    choirChord(ts, ts + seg, [c[0] + 12, c[1] + 12, c[2] + 12], { vol: 0.045, attack: 0.7, release: 0.7 });
    pianoNote(ts, c[0] - 12, 0.5, seg); pianoNote(ts, c[0] + 12, 0.42, seg);
  });
  ostinato(t0, C.peak, (t) => chord(prog[Math.min(3, Math.floor((t - t0) / seg))][0], 'maj', 2)[0], 100, { vol: 0.11, cutoff: 1300 });
  const beat = 60 / 100;
  for (let t = t0, k = 0; t < C.peak - 0.1; t += beat, k++) { drum(t, { vol: 0.42, pan: k % 2 ? 0.3 : -0.3 }); if (k % 2) drum(t + beat / 2, { vol: 0.2, f0: 220, f1: 110, decay: 0.18 }); }
  riser(C.peak, 1.8, { vol: 0.2 });
  // Peak: full D major tutti
  impact(C.peak, { vol: 0.9, tail: 4 });
  const D = chord('D', 'maj', 3);
  stringChord(C.peak, C.pullBack, voiceStrings(D).concat([D[0] + 24, D[1] + 24]), { vol: 0.1, attack: 0.15, release: 2.5, cutoff: 2600, cutoffEnd: 900 });
  choirChord(C.peak, C.pullBack, [D[0] + 12, D[1] + 12, D[2] + 12], { vol: 0.06, attack: 0.3, release: 2.5 });
  // Pull back to darkness: only a high halo and a low drone
  stringChord(C.pullBack - 0.2, C.logoLand, [m('A5'), m('D6')], { vol: 0.03, attack: 1.2, release: 0.6, cutoff: 3000 });
  droneNote(C.pullBack - 0.5, END, m('D2'), 0.035, 1.5, 3.5);
  // Logo forming
  riser(C.logoLand, C.logoLand - C.logoForm + 0.8, { vol: 0.14, f0: 800, f1: 9000, tone: false });
  shimmer(C.logoForm - 0.4, C.logoLand, [m('D6'), m('A6'), m('F#6'), m('E6')], { density: 10, vol: 0.025 });
  // Brand signature: rising D–A–D–F# with bell doubling, landing on a wide D major chord.
  impact(C.logoLand, { vol: 0.65, tail: 5, crack: 0.25, sub: 38 });
  const sig = [['D4', 0], ['A4', 0.16], ['D5', 0.32], ['F#5', 0.52]];
  for (const [n, d] of sig) { pianoNote(C.logoLand + d, m(n), 0.55, 4, 0); bell(C.logoLand + d, m(n) + 12, 0.05, sfx, 0); }
  stringChord(C.logoLand + 0.3, END - 1.6, voiceStrings(D).concat([D[0] + 24]), { vol: 0.07, attack: 1.4, release: 1.5, cutoff: 1800, cutoffEnd: 1100 });
  choirChord(C.logoLand + 0.5, END - 1.6, [D[0] + 12, D[1] + 12, D[2] + 12], { vol: 0.03, attack: 1.6, release: 1.5 });
  // Final button as the URL lands
  pianoNote(C.url + 0.2, m('D5'), 0.38, 3, 0); pianoNote(C.url + 0.2, m('A5'), 0.3, 3, 0); bell(C.url + 0.2, m('D6'), 0.04, sfx, 0);
}

// ---------------- mix ----------------
const mixInto = (dst, src, g) => { for (let c = 0; c < 2; c++) for (let i = 0; i < N; i++) dst[c][i] += src[c][i] * g; };
const music = bus();
mixInto(music, piano, 1.0); mixInto(music, strings, 1.0); mixInto(music, low, 0.9); mixInto(music, choir, 0.8); mixInto(music, perc, 0.85); mixInto(music, drone, 1.0);
// Dynamic arc: intimate opening, warm middle, full montage and finale.
const ARC = [[0, 0.42], [O.end - 0.5, 0.48], [F.start + 1, 0.6], [TG.end, 0.68], [MO.start + 0.5, 0.74], [MO.end - 0.3, 1.0], [BR.start + 0.2, 0.55], [C.screenOn, 0.8], [BR.end, 0.95], [C.peak, 1.0], [C.pullBack + 0.6, 0.62], [C.logoLand, 0.9], [END, 0.75]];
const arcAt = (t) => { for (let k = 1; k < ARC.length; k++) if (t <= ARC[k][0]) { const [a, ga] = ARC[k - 1], [b, gb] = ARC[k]; const x = (t - a) / (b - a || 1); return ga + (gb - ga) * x; } return ARC[ARC.length - 1][1]; };
// Warm the low end, tame the top, then a hall.
for (let c = 0; c < 2; c++) { const hp = biquad('hp', 28, 0.7), ls = biquad('lowshelf', 120, 0.7, 1.5), hs = biquad('highshelf', 7000, 0.7, -2); const b = music[c]; for (let i = 0; i < N; i++) b[i] = hs(ls(hp(b[i]))); }
const [mrL, mrR] = reverb(music[0], music[1], { room: 0.88, damp: 0.4, wet: 0.32, preDelay: 0.03 });
for (let i = 0; i < N; i++) { music[0][i] = music[0][i] * 0.8 + mrL[i]; music[1][i] = music[1][i] * 0.8 + mrR[i]; }
const [srL, srR] = reverb(sfx[0], sfx[1], { room: 0.9, damp: 0.3, wet: 0.22, preDelay: 0.01 });
for (let i = 0; i < N; i++) { sfx[0][i] += srL[i]; sfx[1][i] += srR[i]; }

function master(st, targetPeak, arc = null) {
  for (const b of st) { const hp = biquad('hp', 24, 0.7); for (let i = 0; i < N; i++) b[i] = hp(b[i]); }
  // Linked-ish bus compression then soft limiting, then normalise to target peak.
  for (const b of st) compress(b, { threshold: -16, ratio: 2.2, attack: 0.015, release: 0.25 });
  const p = Math.max(peak(st[0]), peak(st[1])) || 1;
  for (const b of st) for (let i = 0; i < N; i++) b[i] = Math.tanh((b[i] / p) * 1.2) / Math.tanh(1.2) * targetPeak;
  if (arc) for (const b of st) for (let i = 0; i < N; i++) b[i] *= arc(i / SR);
  // 40 ms fades at both ends
  for (const b of st) for (let i = 0; i < 0.04 * SR; i++) { b[i] *= i / (0.04 * SR); b[N - 1 - i] *= i / (0.04 * SR); }
}
master(music, 0.72, arcAt);
master(sfx, 0.8);
mkdirSync(join(root, 'public/audio'), { recursive: true });
writeWav(join(root, 'public/audio/score.wav'), music);
writeWav(join(root, 'public/audio/sfx.wav'), sfx);
console.log(`score.wav + sfx.wav: ${END.toFixed(2)}s`);
