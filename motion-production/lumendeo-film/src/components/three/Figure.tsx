// Procedural 3D human for the film: a jointed skeleton with sculpted head, eyes that blink and look,
// a mouth that smiles, hair styles and clothing. Every joint is posed per frame (see poses.ts), so characters
// breathe, turn, sit, walk, reach and hold props, deterministically.
import React, { useMemo } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { V3 } from '../math';

export type Joint = 'spine' | 'chest' | 'neck' | 'head' | 'lShoulder' | 'lElbow' | 'lWrist' | 'rShoulder' | 'rElbow' | 'rWrist' | 'lHip' | 'lKnee' | 'lAnkle' | 'rHip' | 'rKnee' | 'rAnkle';
export type Pose = { root: { x: number; y: number; z: number; ry: number; rx?: number; rz?: number } } & Partial<Record<Joint, V3>>;
export type Face = { blink?: number; gazeX?: number; gazeY?: number; smile?: number; brow?: number };
export type Look = {
  skin: string; shirt: string; pants: string; shoes?: string; hair: string;
  hairStyle: 'short' | 'cropped' | 'long' | 'bun' | 'curly' | 'braids' | 'bald';
  build?: 'm' | 'f'; scale?: number; dress?: boolean; sleeves?: 'long' | 'short'; shirtSheen?: string;
};

// ---------------- sculpted head ----------------
const g = (dx: number, dy: number, s: number) => Math.exp(-(dx * dx + dy * dy) / (2 * s * s));
const headGeometry = (build: 'm' | 'f') => {
  const geo = new THREE.SphereGeometry(1, 72, 56);
  const p = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    let { x, y, z } = v;
    // Skull proportions
    x *= build === 'f' ? 0.74 : 0.77; z *= 0.92; y *= 1.04;
    // Jaw and chin taper
    const jaw = Math.max(0, -y - 0.15);
    x *= 1 - (build === 'f' ? 0.42 : 0.34) * Math.min(1, jaw / 0.85);
    z *= 1 - 0.12 * Math.min(1, jaw / 0.85);
    if (y < -0.55 && z > 0.2) z += (build === 'f' ? 0.03 : 0.06) * g(x, y + 0.82, 0.25);
    // Back of skull rounder
    if (z < 0) z *= 0.9;
    if (z > 0.2 && y < 0.35) z += 0.07 * Math.min(1, (z - 0.2) / 0.4); // face projects forward of the skull
    const front = Math.max(0, Math.min(1, (z - 0.25) / 0.5));
    if (front > 0) {
      let d = 0;
      d += 0.07 * g(Math.abs(x) - 0.25, y - 0.28, 0.16);         // brow ridge
      d -= 0.085 * g(Math.abs(x) - 0.27, y - 0.1, 0.11);         // eye sockets
      d += 0.16 * g(x / 0.22, (y + 0.1) / 1.5, 0.14) * Math.max(0, Math.min(1, (0.2 - y) / 0.2)) * (y > -0.38 ? 1 : 0); // nose bridge to tip
      d += 0.09 * g(x / 0.8, y + 0.3, 0.065);                    // nose tip
      d += 0.035 * g(Math.abs(x) - 0.07, y + 0.36, 0.045);       // nostrils
      d += 0.05 * g(Math.abs(x) - 0.4, y + 0.05, 0.13);          // cheekbones
      d += 0.045 * g(x / 1.8, y + 0.5, 0.06);                    // upper lip
      d += 0.05 * g(x / 1.6, y + 0.6, 0.06);                     // lower lip
      d -= 0.02 * g(x / 2.2, y + 0.545, 0.018);                  // lip line
      d -= 0.03 * g(Math.abs(x) - 0.27, y + 0.45, 0.07);         // smile lines (subtle)
      const n = v.clone().normalize();
      x += n.x * d * front; y += n.y * d * front; z += n.z * d * front;
    }
    p.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
};
const headGeoCache: Partial<Record<'m' | 'f', THREE.BufferGeometry>> = {};
const getHead = (b: 'm' | 'f') => (headGeoCache[b] ??= headGeometry(b));

const eyeTexture = (() => {
  let tex: THREE.CanvasTexture | null = null;
  return () => {
    if (tex) return tex;
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d')!;
    x.fillStyle = '#ece6dc'; x.fillRect(0, 0, 128, 128);
    const r = x.createRadialGradient(64, 64, 4, 64, 64, 30);
    r.addColorStop(0, '#0b0603'); r.addColorStop(0.32, '#120a05'); r.addColorStop(0.36, '#3a2312'); r.addColorStop(0.8, '#5a3a1e'); r.addColorStop(0.95, '#1d120a'); r.addColorStop(1, '#ece6dc');
    x.fillStyle = r; x.beginPath(); x.arc(64, 64, 30, 0, Math.PI * 2); x.fill();
    tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };
})();

// ---------------- materials ----------------
const useMaterials = (look: Look) => useMemo(() => ({
  skin: new THREE.MeshPhysicalMaterial({ color: look.skin, roughness: 0.48, sheen: 0.12, sheenColor: new THREE.Color('#d9a07a'), sheenRoughness: 0.7, clearcoat: 0.12, clearcoatRoughness: 0.45 }),
  shirt: new THREE.MeshPhysicalMaterial({ color: look.shirt, roughness: 0.86, sheen: 0.25, sheenColor: new THREE.Color(look.shirtSheen ?? '#c8c8c8'), sheenRoughness: 0.85 }),
  pants: new THREE.MeshPhysicalMaterial({ color: look.pants, roughness: 0.88, sheen: 0.2, sheenColor: new THREE.Color('#9aa7c0') }),
  shoes: new THREE.MeshStandardMaterial({ color: look.shoes ?? '#1a1410', roughness: 0.45, metalness: 0.05 }),
  hair: new THREE.MeshPhysicalMaterial({ color: look.hair, roughness: 0.62, sheen: 1, sheenColor: new THREE.Color('#6b5a4a'), sheenRoughness: 0.4 }),
  eye: new THREE.MeshPhysicalMaterial({ map: eyeTexture(), roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.05 }),
  lip: new THREE.MeshStandardMaterial({ color: new THREE.Color(look.skin).multiplyScalar(0.62).lerp(new THREE.Color('#7a2f2a'), 0.25), roughness: 0.4 }),
}), [look.skin, look.shirt, look.pants, look.shoes, look.hair, look.shirtSheen]);

// Smooth body sections from a radius profile [[y, r], ...], squashed front-to-back.
const lathe = (profile: [number, number][], depth: number) => {
  const pts = profile.map(([y, r]) => new THREE.Vector2(Math.max(0.0001, r), y));
  const geo = new THREE.LatheGeometry(pts, 40);
  geo.scale(1, 1, depth);
  geo.computeVertexNormals();
  return geo;
};
const TORSO = {
  m: { pelvis: [[-0.14, 0.0], [-0.13, 0.09], [-0.08, 0.155], [0.0, 0.16], [0.1, 0.15]] as [number, number][],
       abdomen: [[-0.04, 0.15], [0.06, 0.145], [0.16, 0.15], [0.24, 0.165]] as [number, number][],
       chest: [[-0.06, 0.16], [0.04, 0.18], [0.14, 0.195], [0.22, 0.2], [0.28, 0.17], [0.31, 0.1], [0.32, 0.055]] as [number, number][] },
  f: { pelvis: [[-0.14, 0.0], [-0.13, 0.1], [-0.07, 0.17], [0.0, 0.165], [0.1, 0.135]] as [number, number][],
       abdomen: [[-0.04, 0.135], [0.06, 0.12], [0.16, 0.125], [0.24, 0.145]] as [number, number][],
       chest: [[-0.06, 0.135], [0.06, 0.16], [0.14, 0.168], [0.22, 0.165], [0.28, 0.145], [0.31, 0.09], [0.32, 0.048]] as [number, number][] },
};

const capsule = (r: number, len: number) => new THREE.CapsuleGeometry(r, len, 8, 20);
const geoCache = new Map<string, THREE.BufferGeometry>();
const G = (key: string, make: () => THREE.BufferGeometry) => { let x = geoCache.get(key); if (!x) { x = make(); geoCache.set(key, x); } return x; };

const Limb: React.FC<{ len: number; r0: number; r1: number; mat: THREE.Material }> = ({ len, r0, r1, mat }) => (
  <>
    <mesh castShadow receiveShadow position={[0, -len / 2, 0]} geometry={G(`cyl${len}${r0}${r1}`, () => new THREE.CylinderGeometry(r1 * 0.98, r0, len, 22, 1))} material={mat} />
    <mesh castShadow geometry={G(`sph${r0}`, () => new THREE.SphereGeometry(r0, 20, 14))} material={mat} />
  </>
);

// ---------------- the figure ----------------
export const Figure: React.FC<{ pose: Pose; look: Look; face?: Face; rightHand?: React.ReactNode; leftHand?: React.ReactNode; castShadow?: boolean }> = ({ pose, look, face = {}, rightHand, leftHand }) => {
  const M = useMaterials(look);
  const f = look.build === 'f';
  const S = look.scale ?? 1;
  const J = (j: Joint): V3 => pose[j] ?? [0, 0, 0];
  const sleeve = look.sleeves === 'short' ? M.skin : M.shirt;
  const shoulderW = f ? 0.158 : 0.182, hipW = f ? 0.1 : 0.09;
  const blink = Math.max(0, Math.min(1, face.blink ?? 0));
  const smile = face.smile ?? 0;

  const arm = (side: 1 | -1, hand?: React.ReactNode) => {
    const s = side === 1 ? 'l' : 'r';
    return (
      <group position={[side * (shoulderW - 0.012), 0.24, 0]} rotation={J(`${s}Shoulder` as Joint)}>
        <mesh castShadow scale={[1.05, 1, 0.95]} geometry={G(`shoulder${f}`, () => new THREE.SphereGeometry(f ? 0.05 : 0.06, 20, 14))} material={M.shirt} />
        <Limb len={0.28} r0={f ? 0.046 : 0.055} r1={f ? 0.038 : 0.045} mat={M.shirt} />
        <group position={[0, -0.28, 0]} rotation={J(`${s}Elbow` as Joint)}>
          <Limb len={0.22} r0={f ? 0.037 : 0.044} r1={f ? 0.03 : 0.035} mat={sleeve} />
          {look.sleeves !== 'short' && <mesh position={[0, -0.235, 0]} geometry={G(`wristSkin${f}`, () => new THREE.CylinderGeometry(f ? 0.024 : 0.028, f ? 0.026 : 0.03, 0.05, 16))} material={M.skin} />}
          <group position={[0, -0.25, 0]} rotation={J(`${s}Wrist` as Joint)}>
            <mesh castShadow position={[0, -0.045, 0.005]} geometry={G(`hand${f}`, () => new RoundedBoxGeometry(f ? 0.052 : 0.062, 0.095, 0.026, 3, 0.012))} material={M.skin} />
            <mesh castShadow position={[side * -0.03, -0.035, 0.02]} rotation={[0.4, 0, side * 0.5]} geometry={G('thumb', () => capsule(0.011, 0.035))} material={M.skin} />
            <group position={[0, -0.1, 0.03]}>{hand}</group>
          </group>
        </group>
      </group>
    );
  };
  const leg = (side: 1 | -1) => {
    const s = side === 1 ? 'l' : 'r';
    return (
      <group position={[side * hipW, -0.04, 0]} rotation={J(`${s}Hip` as Joint)}>
        <Limb len={0.44} r0={f ? 0.075 : 0.08} r1={0.056} mat={look.dress ? M.skin : M.pants} />
        <group position={[0, -0.44, 0]} rotation={J(`${s}Knee` as Joint)}>
          <Limb len={0.42} r0={0.054} r1={0.04} mat={look.dress ? M.skin : M.pants} />
          <group position={[0, -0.42, 0]} rotation={J(`${s}Ankle` as Joint)}>
            <mesh castShadow receiveShadow position={[0, -0.035, 0.06]} geometry={G(`foot${f}`, () => new RoundedBoxGeometry(f ? 0.08 : 0.095, 0.07, 0.25, 3, 0.03))} material={M.shoes} />
          </group>
        </group>
      </group>
    );
  };

  return (
    <group position={[pose.root.x, pose.root.y, pose.root.z]} rotation={[pose.root.rx ?? 0, pose.root.ry, pose.root.rz ?? 0]} scale={S}>
      {/* pelvis */}
      <mesh castShadow receiveShadow geometry={G(`pelvis${f}`, () => lathe(TORSO[f ? 'f' : 'm'].pelvis, 0.68))} material={look.dress ? M.shirt : M.pants} />
      {look.dress && (
        <mesh castShadow position={[0, -0.22, 0.02]} geometry={G('skirt', () => new THREE.CylinderGeometry(0.17, 0.27, 0.46, 32, 1, true))} material={M.shirt} />
      )}
      {leg(1)}
      {leg(-1)}
      <group position={[0, 0.08, 0]} rotation={J('spine')}>
        <mesh castShadow receiveShadow geometry={G(`abd${f}`, () => lathe(TORSO[f ? 'f' : 'm'].abdomen, 0.66))} material={M.shirt} />
        <group position={[0, 0.2, 0]} rotation={J('chest')}>
          <mesh castShadow receiveShadow geometry={G(`chest${f}`, () => lathe(TORSO[f ? 'f' : 'm'].chest, 0.64))} material={M.shirt} />
          {/* collar */}
          <mesh castShadow position={[0, 0.3, 0.0]} rotation={[Math.PI / 2 - 0.15, 0, 0]} scale={[1, 0.72, 1]} geometry={G(`collar${f}`, () => new THREE.TorusGeometry(f ? 0.055 : 0.064, 0.014, 8, 28))} material={M.shirt} />
          {arm(1, leftHand)}
          {arm(-1, rightHand)}
          <group position={[0, 0.24, 0]} rotation={J('neck')}>
            <mesh castShadow position={[0, 0.04, 0]} geometry={G(`neck${f}`, () => new THREE.CylinderGeometry(f ? 0.04 : 0.05, f ? 0.045 : 0.056, 0.11, 18))} material={M.skin} />
            <group position={[0, 0.1, 0.0]} rotation={J('head')}>
              <group position={[0, 0.1, 0.01]} scale={f ? 0.112 : 0.118}>
                <mesh castShadow receiveShadow geometry={getHead(f ? 'f' : 'm')} material={M.skin} />
                {/* ears */}
                {[1, -1].map((s) => <mesh key={s} castShadow position={[s * 0.77, 0.02, -0.05]} rotation={[0, s * 0.3, 0]} scale={[0.09, 0.24, 0.15]} geometry={G('unitSphere', () => new THREE.SphereGeometry(1, 28, 20))} material={M.skin} />)}
                {/* eyes with lids */}
                {[1, -1].map((s) => (
                  <group key={s} position={[s * 0.27, 0.1, 0.71]}>
                    <mesh rotation={[(face.gazeY ?? 0) * 0.4, (face.gazeX ?? 0) * 0.5 - Math.PI / 2, 0]} scale={0.115} geometry={G('eyeball', () => { const e = new THREE.SphereGeometry(1, 24, 16); return e; })} material={M.eye} />
                    {/* upper lid: a shell that rotates down over the eye */}
                    <mesh rotation={[-0.9 + blink * 1.5 - (face.brow ?? 0) * 0.15, 0, 0]} scale={0.128} geometry={G('lid', () => new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.5))} material={M.skin} />
                    <mesh rotation={[Math.PI + 0.75, 0, 0]} scale={0.124} geometry={G('lid', () => new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.5))} material={M.skin} />
                  </group>
                ))}
                {/* mouth: a curved line whose curvature reads as smile or sorrow */}
                <mesh position={[0, -0.55 + (smile >= 0 ? 1 : -1) * 0.19 * (0.15 + Math.abs(smile)), 0.775]} rotation={[0.25, 0, smile >= 0 ? Math.PI : 0]} scale={[1, 0.15 + Math.abs(smile), 1]} geometry={G('mouth', () => new THREE.TorusGeometry(0.2, 0.018, 8, 24, Math.PI * 0.55).rotateZ(Math.PI * 0.225))} material={M.lip} />
                <Hair style={look.hairStyle} mat={M.hair} f={f} />
              </group>
            </group>
          </group>
        </group>
      </group>
    </group>
  );
};

const Hair: React.FC<{ style: Look['hairStyle']; mat: THREE.Material; f: boolean }> = ({ style, mat }) => {
  const sph = G('unitSphere', () => new THREE.SphereGeometry(1, 28, 20));
  const cap = G('hairCap', () => new THREE.SphereGeometry(1, 40, 24, 0, Math.PI * 2, 0, Math.PI * 0.58));
  switch (style) {
    case 'bald': return null;
    case 'cropped': return <mesh castShadow position={[0, 0.02, -0.03]} rotation={[-0.75, 0, 0]} scale={[0.8, 1.07, 0.86]} geometry={cap} material={mat} />;
    case 'short': return <mesh castShadow position={[0, 0.02, -0.03]} rotation={[-0.75, 0, 0]} scale={[0.8, 1.07, 0.86]} geometry={cap} material={mat} />;
    case 'curly': return (
      <group>
        <mesh castShadow position={[0, 0.04, -0.04]} rotation={[-0.75, 0, 0]} scale={[0.85, 1.1, 0.9]} geometry={cap} material={mat} />
        {Array.from({ length: 22 }, (_, i) => { const a = (i / 22) * Math.PI * 2; return <mesh key={i} castShadow position={[Math.cos(a) * 0.72, 0.42 + Math.sin(i * 1.7) * 0.12, Math.sin(a) * 0.72 - 0.08]} scale={0.24} geometry={sph} material={mat} />; })}
      </group>
    );
    case 'bun': return (
      <group>
        <mesh castShadow position={[0, 0.02, -0.03]} rotation={[-0.75, 0, 0]} scale={[0.8, 1.07, 0.86]} geometry={cap} material={mat} />
        <mesh castShadow position={[0, 0.72, -0.52]} scale={0.32} geometry={sph} material={mat} />
      </group>
    );
    case 'long': return (
      <group>
        <mesh castShadow position={[0, 0.02, -0.03]} rotation={[-0.75, 0, 0]} scale={[0.8, 1.07, 0.86]} geometry={cap} material={mat} />
        <mesh castShadow position={[0, -0.55, -0.45]} scale={[0.82, 1.05, 0.45]} geometry={sph} material={mat} />
        {[1, -1].map((s) => <mesh key={s} castShadow position={[s * 0.68, -0.4, -0.12]} scale={[0.16, 0.75, 0.38]} geometry={sph} material={mat} />)}
      </group>
    );
    case 'braids': return (
      <group>
        <mesh castShadow position={[0, 0.02, -0.03]} rotation={[-0.75, 0, 0]} scale={[0.8, 1.07, 0.86]} geometry={cap} material={mat} />
        {Array.from({ length: 9 }, (_, i) => { const a = -1.2 + i * 0.3; return <mesh key={i} castShadow position={[Math.sin(a) * 0.7, -0.55, Math.cos(a) * -0.55]} rotation={[0.12, 0, Math.sin(a) * 0.12]} geometry={G('braid', () => new THREE.CapsuleGeometry(0.07, 1.1, 4, 8))} material={mat} />; })}
      </group>
    );
  }
};
