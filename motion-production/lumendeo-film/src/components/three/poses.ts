// Pose library and animation helpers for Figure. Angles in radians.
// Conventions: +x on spine/chest/head bends forward / looks down; hips -x lifts the thigh forward;
// knees +x bends the shin back; shoulders -x raises the arm forward, +z (left) / -z (right) lifts it sideways.
import { Joint, Pose } from './Figure';
import { lerp, noise1, smoother, V3 } from '../math';

type J = Partial<Record<Joint, V3>>;
const sym = (side: Partial<Record<'Shoulder' | 'Elbow' | 'Wrist' | 'Hip' | 'Knee' | 'Ankle', V3>>): J => {
  const out: J = {};
  for (const [k, v] of Object.entries(side) as [string, V3][]) {
    out[`l${k}` as Joint] = v;
    out[`r${k}` as Joint] = [v[0], -v[1], -v[2]];
  }
  return out;
};

export const HIP_STAND = 0.93, HIP_SIT = 0.5;

export const POSES = {
  stand: { ...sym({ Shoulder: [0.05, 0, 0.08], Elbow: [-0.12, 0, 0], Hip: [0, 0, 0.02], Knee: [0.02, 0, 0] }) } as J,
  sit: { spine: [-0.04, 0, 0], chest: [0.02, 0, 0], ...sym({ Hip: [-1.52, 0, 0.06], Knee: [1.5, 0, 0], Ankle: [-0.05, 0, 0], Shoulder: [-0.25, 0, 0.1], Elbow: [-0.9, 0, 0], Wrist: [0, 0, 0] }) } as J,
  // Weighed down: forward hunch, head low, forearms on knees.
  sitHeavy: { spine: [0.32, 0, 0], chest: [0.18, 0, 0], neck: [0.25, 0, 0], head: [0.35, 0, 0], ...sym({ Hip: [-1.45, 0, 0.12], Knee: [1.45, 0, 0], Shoulder: [-0.62, 0, 0.12], Elbow: [-1.05, 0, -0.1], Wrist: [0.1, 0, 0] }) } as J,
  sitBack: { spine: [-0.22, 0, 0], chest: [-0.08, 0, 0], head: [0.08, 0, 0], ...sym({ Hip: [-1.35, 0, 0.12], Knee: [1.2, 0, 0], Shoulder: [-0.15, 0, 0.18], Elbow: [-0.55, 0, 0] }) } as J,
  // Relaxed: leaning back, arms behind head.
  sitUnwind: { spine: [-0.3, 0, 0], chest: [-0.12, 0, 0], head: [-0.12, 0, 0], ...sym({ Hip: [-1.2, 0, 0.18], Knee: [0.95, 0, 0], Shoulder: [-2.6, 0, 0.75], Elbow: [-2.1, 0, 0], Wrist: [0, 0, 0] }) } as J,
  carry: { ...sym({ Shoulder: [-0.55, 0, 0.12], Elbow: [-1.05, 0, -0.35], Wrist: [0.25, 0, 0], Hip: [0, 0, 0.02] }) } as J,
  armsOpen: { chest: [-0.12, 0, 0], head: [-0.32, 0, 0], ...sym({ Shoulder: [-0.3, 0, 1.25], Elbow: [-0.15, 0, 0], Wrist: [0, 0, 0] }) } as J,
  kneel: { spine: [0.05, 0, 0], chest: [0.1, 0, 0], head: [0.45, 0, 0], lHip: [-1.5, 0, 0.08], lKnee: [1.55, 0, 0], rHip: [0.05, 0, -0.05], rKnee: [1.55, 0, 0], rAnkle: [0.6, 0, 0], ...{ lShoulder: [-0.9, -0.1, -0.25], rShoulder: [-0.9, 0.1, 0.25], lElbow: [-1.55, 0, 0.2], rElbow: [-1.55, 0, -0.2] } } as J,
  embrace: { chest: [0.05, 0, 0], head: [0.15, 0.5, 0.1], ...sym({ Shoulder: [-1.25, -0.25, 0.1], Elbow: [-1.1, 0.3, 0.6], Wrist: [0, 0, 0] }) } as J,
  reachForward: { chest: [0.2, 0, 0], ...sym({ Shoulder: [-1.0, 0, 0.1], Elbow: [-0.4, 0, 0] }) } as J,
  leanOnShoulder: { spine: [0, 0, 0.12], chest: [0, 0, 0.12], neck: [0, 0, 0.2], head: [0.05, -0.3, 0.35] } as J,
} satisfies Record<string, J>;

// Blend two joint sets.
export const mix = (a: J, b: J, t: number): J => {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<Joint>;
  const out: J = {};
  for (const k of keys) {
    const va = a[k] ?? [0, 0, 0], vb = b[k] ?? [0, 0, 0];
    out[k] = [lerp(va[0], vb[0], t), lerp(va[1], vb[1], t), lerp(va[2], vb[2], t)];
  }
  return out;
};
// Add offsets on top of a pose.
export const add = (a: J, b: J): J => {
  const out: J = { ...a };
  for (const [k, v] of Object.entries(b) as [Joint, V3][]) { const o = out[k] ?? [0, 0, 0]; out[k] = [o[0] + v[0], o[1] + v[1], o[2] + v[2]]; }
  return out;
};
// Keyframed sequence of poses: [[frame, J], ...] with smootherstep easing.
export const seq = (frame: number, keys: [number, J][]): J => {
  if (frame <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) if (frame <= keys[i][0]) return mix(keys[i - 1][1], keys[i][1], smoother((frame - keys[i - 1][0]) / (keys[i][0] - keys[i - 1][0])));
  return keys[keys.length - 1][1];
};

// Life: breathing, idle sway and small head movement, unique per character seed.
export const alive = (frame: number, seed: number, amount = 1, breathRate = 0.23): J => {
  const t = frame / 30;
  const br = Math.sin(t * Math.PI * 2 * breathRate + seed);
  return {
    spine: [br * 0.012 * amount, noise1(t * 0.3, seed) * 0.02 * amount, 0],
    chest: [-br * 0.018 * amount, 0, noise1(t * 0.25, seed + 1) * 0.012 * amount],
    neck: [br * 0.008 * amount, 0, 0],
    head: [noise1(t * 0.4, seed + 2) * 0.03 * amount, noise1(t * 0.33, seed + 3) * 0.05 * amount, noise1(t * 0.3, seed + 4) * 0.02 * amount],
    lShoulder: [0, 0, br * 0.01 * amount], rShoulder: [0, 0, -br * 0.01 * amount],
  };
};

// Natural, irregular blinking: closed fraction 0..1, deterministic per seed.
export const blinkAt = (frame: number, seed: number) => {
  let f = frame + seed * 37;
  const period = 95 + Math.floor((Math.sin(seed * 9.1) * 0.5 + 0.5) * 60);
  const k = Math.floor(f / period);
  f = f - k * period - Math.floor((Math.sin(k * 3.3 + seed) * 0.5 + 0.5) * 40);
  if (f < 0 || f > 7) return 0;
  return f < 2 ? f / 2 : f < 4 ? 1 : 1 - (f - 4) / 3;
};

// Walk cycle offsets for a given phase (radians). Returns joints and vertical bob.
export const walk = (phase: number, stride = 1): { j: J; bob: number } => {
  const s = Math.sin(phase), c = Math.cos(phase);
  return {
    j: {
      lHip: [-0.42 * s * stride, 0, 0.02], rHip: [0.42 * s * stride, 0, -0.02],
      lKnee: [Math.max(0, -c) * 0.75 * stride + 0.06, 0, 0], rKnee: [Math.max(0, c) * 0.75 * stride + 0.06, 0, 0],
      lAnkle: [0.15 * s * stride, 0, 0], rAnkle: [-0.15 * s * stride, 0, 0],
      lShoulder: [0.3 * s * stride, 0, 0.07], rShoulder: [-0.3 * s * stride, 0, -0.07],
      lElbow: [-0.2 - 0.15 * Math.max(0, s), 0, 0], rElbow: [-0.2 - 0.15 * Math.max(0, -s), 0, 0],
      spine: [0.03, 0.06 * s, 0], chest: [0, -0.1 * s, 0],
    },
    bob: Math.abs(Math.cos(phase)) * 0.025 * stride,
  };
};

export const pose = (root: Pose['root'], joints: J): Pose => ({ root, ...joints });
