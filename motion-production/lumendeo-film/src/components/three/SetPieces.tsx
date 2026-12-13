// Set dressing for the interiors. Geometry is cached per shape; materials are physically based.
import React, { useMemo } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mulberry, V3 } from '../math';
import { canvasTexture, useTextureFile } from './useAsset';
import { Glow } from './Atmosphere';

const cache = new Map<string, THREE.BufferGeometry>();
const G = (k: string, f: () => THREE.BufferGeometry) => { let g = cache.get(k); if (!g) { g = f(); cache.set(k, g); } return g; };
const RB = (w: number, h: number, d: number, r = 0.04) => G(`rb${w}|${h}|${d}|${r}`, () => new RoundedBoxGeometry(w, h, d, 4, r));

// Wood floor texture (procedural planks)
const woodTex = () => {
  const t = canvasTexture('wood', 1024, (g, s) => {
    const r = mulberry(4);
    for (let i = 0; i < 16; i++) {
      const base = 70 + r() * 30;
      g.fillStyle = `rgb(${base + 40},${base + 12},${base - 20})`;
      g.fillRect(0, (i * s) / 16, s, s / 16);
      for (let k = 0; k < 40; k++) { g.strokeStyle = `rgba(40,20,8,${0.05 + r() * 0.08})`; g.beginPath(); const y = (i * s) / 16 + r() * (s / 16); g.moveTo(0, y); g.bezierCurveTo(s * 0.3, y + r() * 4 - 2, s * 0.6, y + r() * 4 - 2, s, y); g.stroke(); }
      g.fillStyle = 'rgba(20,10,4,0.55)'; g.fillRect(0, (i * s) / 16, s, 2);
      g.fillRect(((i * 0.37) % 1) * s, (i * s) / 16, 2, s / 16);
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 3);
  return t;
};
// Subtle plaster wall texture
const wallTex = () => canvasTexture('wall', 512, (g, s) => {
  const r = mulberry(8); g.fillStyle = '#ffffff'; g.fillRect(0, 0, s, s);
  for (let i = 0; i < 3000; i++) { g.fillStyle = `rgba(0,0,0,${r() * 0.035})`; g.fillRect(r() * s, r() * s, 2 + r() * 6, 2 + r() * 6); }
});

// Room shell. `opening` cuts a window hole in the back wall: [centerX, centerY, width, height].
export const Room: React.FC<{ size?: [number, number, number]; wall?: string; floor?: string; opening?: [number, number, number, number] }> = ({ size = [7, 3, 6], wall = '#5a4a3e', floor = '#ffffff', opening }) => {
  const [w, h, d] = size;
  const back = opening ? (() => {
    const [ox, oy, ow, oh] = opening;
    const l = ox - ow / 2 + w / 2, r = w / 2 - (ox + ow / 2), b = oy - oh / 2, t = h - (oy + oh / 2);
    return [
      [-w / 2 + l / 2, h / 2, l, h], [w / 2 - r / 2, h / 2, r, h],
      [ox, b / 2, ow, b], [ox, h - t / 2, ow, t],
    ].filter((p) => p[2] > 0.001 && p[3] > 0.001);
  })() : [[0, h / 2, w, h]];
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[w, d]} /><meshStandardMaterial map={woodTex()} color={floor} roughness={0.42} metalness={0} /></mesh>
      {back.map(([x, y, pw, ph], i) => <mesh key={i} position={[x, y, -d / 2]} receiveShadow castShadow><planeGeometry args={[pw, ph]} /><meshStandardMaterial map={wallTex()} color={wall} roughness={0.95} /></mesh>)}
      <mesh position={[-w / 2, h / 2, 0]} rotation={[0, Math.PI / 2, 0]} receiveShadow><planeGeometry args={[d, h]} /><meshStandardMaterial map={wallTex()} color={wall} roughness={0.95} /></mesh>
      <mesh position={[w / 2, h / 2, 0]} rotation={[0, -Math.PI / 2, 0]} receiveShadow><planeGeometry args={[d, h]} /><meshStandardMaterial map={wallTex()} color={wall} roughness={0.95} /></mesh>
      <mesh position={[0, h, 0]} rotation={[Math.PI / 2, 0, 0]}><planeGeometry args={[w, d]} /><meshStandardMaterial color={wall} roughness={1} /></mesh>
      {/* skirting */}
      <mesh position={[0, 0.06, -d / 2 + 0.01]}><boxGeometry args={[w, 0.12, 0.02]} /><meshStandardMaterial color="#e9e1d6" roughness={0.6} /></mesh>
    </group>
  );
};

export const Sofa: React.FC<{ position: V3; rotation?: number; width?: number; color?: string }> = ({ position, rotation = 0, width = 2.2, color = '#4b5563' }) => {
  const mat = useMemo(() => new THREE.MeshPhysicalMaterial({ color, roughness: 0.9, sheen: 0.8, sheenColor: new THREE.Color('#d8d2c8'), sheenRoughness: 0.7 }), [color]);
  const leg = useMemo(() => new THREE.MeshStandardMaterial({ color: '#2b1d14', roughness: 0.4 }), []);
  const cushions = Math.max(2, Math.round(width / 0.75));
  const cw = (width - 0.3) / cushions;
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <mesh castShadow receiveShadow position={[0, 0.25, 0]} geometry={RB(width, 0.26, 0.92, 0.06)} material={mat} />
      <mesh castShadow receiveShadow position={[0, 0.62, -0.38]} geometry={RB(width, 0.62, 0.22, 0.08)} material={mat} />
      {[-1, 1].map((s) => <mesh key={s} castShadow receiveShadow position={[s * (width / 2 - 0.1), 0.45, 0]} geometry={RB(0.2, 0.42, 0.92, 0.07)} material={mat} />)}
      {Array.from({ length: cushions }, (_, i) => <mesh key={i} castShadow receiveShadow position={[-width / 2 + 0.15 + cw * (i + 0.5), 0.44, 0.04]} geometry={RB(cw - 0.02, 0.14, 0.78, 0.06)} material={mat} />)}
      {Array.from({ length: cushions }, (_, i) => <mesh key={`b${i}`} castShadow position={[-width / 2 + 0.15 + cw * (i + 0.5), 0.72, -0.24]} rotation={[-0.18, 0, 0]} geometry={RB(cw - 0.04, 0.4, 0.14, 0.06)} material={mat} />)}
      {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz], i) => <mesh key={`l${i}`} position={[sx * (width / 2 - 0.08), 0.06, sz * 0.38]} material={leg}><cylinderGeometry args={[0.025, 0.018, 0.12, 10]} /></mesh>)}
    </group>
  );
};

export const Armchair: React.FC<{ position: V3; rotation?: number; color?: string }> = ({ position, rotation = 0, color = '#6b4a3a' }) => <Sofa position={position} rotation={rotation} width={1.0} color={color} />;

export const CoffeeTable: React.FC<{ position: V3; rotation?: number }> = ({ position, rotation = 0 }) => (
  <group position={position} rotation={[0, rotation, 0]}>
    <mesh castShadow receiveShadow position={[0, 0.4, 0]} geometry={RB(1.1, 0.05, 0.6, 0.02)}><meshStandardMaterial color="#3b2717" roughness={0.35} /></mesh>
    {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz], i) => <mesh key={i} castShadow position={[sx * 0.48, 0.2, sz * 0.24]}><cylinderGeometry args={[0.022, 0.018, 0.4, 10]} /><meshStandardMaterial color="#2a1a10" roughness={0.4} /></mesh>)}
  </group>
);

// Popcorn bowl: ceramic bowl filled with popped kernels.
export const PopcornBowl: React.FC<{ position?: V3; scale?: number }> = ({ position = [0, 0, 0], scale = 1 }) => {
  const kernels = useMemo(() => { const r = mulberry(21); return Array.from({ length: 70 }, () => { const a = r() * Math.PI * 2, rad = Math.sqrt(r()) * 0.1; return [Math.cos(a) * rad, 0.07 + r() * 0.04 + (0.1 - rad) * 0.35, Math.sin(a) * rad, 0.013 + r() * 0.01] as const; }); }, []);
  const bowl = G('bowl', () => { const pts = [[0.0, 0], [0.06, 0.0], [0.1, 0.02], [0.13, 0.06], [0.145, 0.1], [0.14, 0.1], [0.125, 0.06], [0.09, 0.025], [0.0, 0.02]].map(([x, y]) => new THREE.Vector2(x, y)); return new THREE.LatheGeometry(pts, 36); });
  return (
    <group position={position} scale={scale}>
      <mesh castShadow receiveShadow geometry={bowl}><meshPhysicalMaterial color="#b3261e" roughness={0.25} clearcoat={0.6} side={THREE.DoubleSide} /></mesh>
      {kernels.map(([x, y, z, s], i) => <mesh key={i} castShadow position={[x, y, z]} scale={[s, s * 0.85, s]} geometry={G('kernel', () => new THREE.IcosahedronGeometry(1, 1))}><meshStandardMaterial color={i % 7 ? '#f6ead0' : '#e8c27a'} roughness={0.85} /></mesh>)}
    </group>
  );
};

export const Rug: React.FC<{ position: V3; size: [number, number]; color?: string }> = ({ position, size, color = '#7a5a48' }) => {
  const tex = canvasTexture(`rug${color}`, 512, (g, s) => {
    g.fillStyle = color; g.fillRect(0, 0, s, s);
    g.strokeStyle = 'rgba(255,235,200,0.18)'; g.lineWidth = 10; g.strokeRect(30, 30, s - 60, s - 60);
    g.lineWidth = 3; g.strokeRect(55, 55, s - 110, s - 110);
    const r = mulberry(3); for (let i = 0; i < 8000; i++) { g.fillStyle = `rgba(0,0,0,${r() * 0.06})`; g.fillRect(r() * s, r() * s, 2, 2); }
  });
  return <mesh position={position} rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={size} /><meshStandardMaterial map={tex} roughness={1} /></mesh>;
};

export const FloorLamp: React.FC<{ position: V3; intensity?: number; color?: string; castShadow?: boolean }> = ({ position, intensity = 3, color = '#ffb36b', castShadow = false }) => (
  <group position={position}>
    <mesh castShadow position={[0, 0.75, 0]}><cylinderGeometry args={[0.012, 0.012, 1.5, 8]} /><meshStandardMaterial color="#1b1510" metalness={0.6} roughness={0.35} /></mesh>
    <mesh position={[0, 0.01, 0]}><cylinderGeometry args={[0.14, 0.16, 0.02, 24]} /><meshStandardMaterial color="#1b1510" metalness={0.6} roughness={0.35} /></mesh>
    <mesh position={[0, 1.55, 0]}><cylinderGeometry args={[0.13, 0.2, 0.26, 32, 1, true]} /><meshStandardMaterial color={color} emissive={color} emissiveIntensity={1.3} side={THREE.DoubleSide} roughness={0.9} transparent opacity={0.95} /></mesh>
    <pointLight position={[0, 1.5, 0]} intensity={intensity} distance={7} decay={1.6} color={color} castShadow={castShadow} shadow-mapSize={[1024, 1024]} shadow-bias={-0.002} />
    <Glow position={[0, 1.55, 0]} scale={0.9} color={color} opacity={0.35} />
  </group>
);

export const TableLamp: React.FC<{ position: V3; intensity?: number; color?: string }> = ({ position, intensity = 1.5, color = '#ffad5c' }) => (
  <group position={position}>
    <mesh castShadow position={[0, 0.15, 0]}><sphereGeometry args={[0.1, 24, 16]} /><meshPhysicalMaterial color="#d8cbb6" roughness={0.3} clearcoat={0.5} /></mesh>
    <mesh position={[0, 0.38, 0]}><cylinderGeometry args={[0.1, 0.16, 0.2, 28, 1, true]} /><meshStandardMaterial color={color} emissive={color} emissiveIntensity={1.4} side={THREE.DoubleSide} /></mesh>
    <pointLight position={[0, 0.36, 0]} intensity={intensity} distance={5} decay={1.6} color={color} />
    <Glow position={[0, 0.38, 0]} scale={0.6} color={color} opacity={0.3} />
  </group>
);

// Wall TV / screen showing a film still; it also lights the room.
export const Screen: React.FC<{ position: V3; rotation?: V3; width: number; image: string; brightness?: number; lightIntensity?: number; frameColor?: string; uvZoom?: number }> = ({ position, rotation = [0, 0, 0], width, image, brightness = 1, lightIntensity = 2.5, frameColor = '#050505', uvZoom = 1 }) => {
  const tex = useTextureFile(image);
  const h = width * 9 / 16;
  const t = useMemo(() => { if (!tex) return null; const c = tex.clone(); c.needsUpdate = true; c.repeat.set(1 / uvZoom, 1 / uvZoom); c.offset.set((1 - 1 / uvZoom) / 2, (1 - 1 / uvZoom) / 2); return c; }, [tex, uvZoom]);
  return (
    <group position={position} rotation={rotation}>
      <mesh castShadow position={[0, 0, -0.03]} geometry={RB(width + 0.05, h + 0.05, 0.05, 0.01)}><meshStandardMaterial color={frameColor} roughness={0.3} metalness={0.4} /></mesh>
      {t && <mesh position={[0, 0, 0.0]}><planeGeometry args={[width, h]} /><meshBasicMaterial map={t} color={new THREE.Color(brightness, brightness, brightness)} toneMapped={false} /></mesh>}
      <rectAreaLight position={[0, 0, 0.05]} width={width} height={h} intensity={lightIntensity} color="#ffcc99" />
      <pointLight position={[0, 0, 0.6]} intensity={lightIntensity * 0.5} distance={5} decay={1.8} color="#ffc48a" />
    </group>
  );
};

export const Plant: React.FC<{ position: V3; scale?: number; seed?: number }> = ({ position, scale = 1, seed = 1 }) => {
  const leaves = useMemo(() => { const r = mulberry(seed); return Array.from({ length: 18 }, () => ({ a: r() * Math.PI * 2, tilt: 0.3 + r() * 0.8, h: 0.35 + r() * 0.45, s: 0.6 + r() * 0.6 })); }, [seed]);
  return (
    <group position={position} scale={scale}>
      <mesh castShadow position={[0, 0.17, 0]}><cylinderGeometry args={[0.16, 0.12, 0.34, 24]} /><meshStandardMaterial color="#d9cfc0" roughness={0.6} /></mesh>
      {leaves.map((l, i) => (
        <group key={i} position={[0, 0.3, 0]} rotation={[0, l.a, 0]}>
          <group rotation={[l.tilt, 0, 0]}>
            <mesh castShadow position={[0, l.h, 0]} scale={[0.07 * l.s, l.h * 0.55, 0.012]}><sphereGeometry args={[1, 12, 8]} /><meshStandardMaterial color={i % 3 ? '#2f4a2a' : '#3d5c33'} roughness={0.7} /></mesh>
          </group>
        </group>
      ))}
    </group>
  );
};

export const PictureFrame: React.FC<{ position: V3; size: [number, number]; rotation?: V3; tone?: string }> = ({ position, size, rotation = [0, 0, 0], tone = '#a08a6a' }) => (
  <group position={position} rotation={rotation}>
    <mesh castShadow geometry={RB(size[0], size[1], 0.03, 0.005)}><meshStandardMaterial color="#1c140e" roughness={0.4} /></mesh>
    <mesh position={[0, 0, 0.017]}><planeGeometry args={[size[0] * 0.8, size[1] * 0.8]} /><meshStandardMaterial color={tone} roughness={0.8} /></mesh>
  </group>
);

// Window with frame, glass, a rainy night city behind it.
export const NightWindow: React.FC<{ position: V3; rotation?: V3; width?: number; height?: number; children?: React.ReactNode }> = ({ position, rotation = [0, 0, 0], width = 1.6, height = 1.8, children }) => (
  <group position={position} rotation={rotation}>
    {/* frame */}
    {[[0, height / 2, width + 0.1, 0.08], [0, -height / 2, width + 0.1, 0.08]].map(([x, y, w, h], i) => <mesh key={i} castShadow position={[x, y, 0]} geometry={RB(w, h, 0.12, 0.01)}><meshStandardMaterial color="#1a1714" roughness={0.5} /></mesh>)}
    {[-1, 0, 1].map((s) => <mesh key={s} castShadow position={[(s * width) / 2, 0, 0]} geometry={RB(s === 0 ? 0.04 : 0.08, height, s === 0 ? 0.06 : 0.12, 0.01)}><meshStandardMaterial color="#1a1714" roughness={0.5} /></mesh>)}
    <mesh position={[0, -height / 2 - 0.06, 0.12]} geometry={RB(width + 0.3, 0.04, 0.3, 0.01)}><meshStandardMaterial color="#2a241e" roughness={0.5} /></mesh>
    {/* glass */}
    <mesh position={[0, 0, 0.01]}><planeGeometry args={[width, height]} /><meshPhysicalMaterial color="#2a3d5c" roughness={0.08} transparent opacity={0.1} metalness={0.2} depthWrite={false} /></mesh>
    {children}
  </group>
);

export const Curtain: React.FC<{ position: V3; height?: number; width?: number; color?: string }> = ({ position, height = 2.4, width = 0.7, color = '#3c3a44' }) => {
  const geo = G(`curtain${height}${width}`, () => { const g = new THREE.PlaneGeometry(width, height, 40, 1); const p = g.attributes.position as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 28) * 0.04); g.computeVertexNormals(); return g; });
  return <mesh position={position} geometry={geo} castShadow receiveShadow><meshPhysicalMaterial color={color} roughness={0.95} sheen={0.6} sheenColor={new THREE.Color('#8c8aa0')} side={THREE.DoubleSide} /></mesh>;
};

export const Chair: React.FC<{ position: V3; rotation?: number; color?: string }> = ({ position, rotation = 0, color = '#2c2118' }) => (
  <group position={position} rotation={[0, rotation, 0]}>
    <mesh castShadow receiveShadow position={[0, 0.45, 0]} geometry={RB(0.5, 0.06, 0.5, 0.02)}><meshStandardMaterial color={color} roughness={0.5} /></mesh>
    <mesh castShadow position={[0, 0.85, -0.23]} geometry={RB(0.48, 0.7, 0.05, 0.02)}><meshStandardMaterial color={color} roughness={0.5} /></mesh>
    {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz], i) => <mesh key={i} castShadow position={[sx * 0.21, 0.21, sz * 0.21]}><boxGeometry args={[0.04, 0.42, 0.04]} /><meshStandardMaterial color={color} roughness={0.5} /></mesh>)}
  </group>
);

export const Mug: React.FC<{ position: V3 }> = ({ position }) => (
  <group position={position}>
    <mesh castShadow><cylinderGeometry args={[0.04, 0.035, 0.1, 20]} /><meshPhysicalMaterial color="#e9e2d6" roughness={0.3} clearcoat={0.5} /></mesh>
    <mesh position={[0.045, 0, 0]} rotation={[0, 0, Math.PI / 2]}><torusGeometry args={[0.025, 0.007, 8, 16]} /><meshPhysicalMaterial color="#e9e2d6" roughness={0.3} /></mesh>
  </group>
);
