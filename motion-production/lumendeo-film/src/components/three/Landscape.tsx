// Outdoor building blocks: gradient sky dome with sun, ridged procedural terrain, wind-blown grass, clouds.
import React, { useMemo } from 'react';
import * as THREE from 'three';
import { useCurrentFrame } from 'remotion';
import { fbm, mulberry, V3 } from '../math';
import { glowTexture } from './useAsset';

const skyVert = `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
const skyFrag = `
uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uBottom; uniform vec3 uSunDir; uniform vec3 uSunColor; uniform float uSunSize; uniform float uGlow;
varying vec3 vDir;
void main(){
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col = h > 0.0 ? mix(uHorizon, uTop, pow(clamp(h,0.0,1.0), 0.55)) : mix(uHorizon, uBottom, pow(clamp(-h,0.0,1.0), 0.4));
  float s = max(dot(d, normalize(uSunDir)), 0.0);
  col += uSunColor * (pow(s, 8.0) * 0.35 + pow(s, 64.0) * 0.6) * uGlow;
  col += uSunColor * smoothstep(1.0 - uSunSize, 1.0 - uSunSize * 0.6, s) * 3.0;
  gl_FragColor = vec4(col, 1.0);
}`;

export const Sky: React.FC<{ top: string; horizon: string; bottom?: string; sunDir: V3; sunColor?: string; sunSize?: number; glow?: number }> = ({ top, horizon, bottom = '#1a1410', sunDir, sunColor = '#ffd08a', sunSize = 0.0025, glow = 1 }) => {
  const mat = useMemo(() => new THREE.ShaderMaterial({
    uniforms: { uTop: { value: new THREE.Color(top) }, uHorizon: { value: new THREE.Color(horizon) }, uBottom: { value: new THREE.Color(bottom) }, uSunDir: { value: new THREE.Vector3(...sunDir) }, uSunColor: { value: new THREE.Color(sunColor) }, uSunSize: { value: sunSize }, uGlow: { value: glow } },
    vertexShader: skyVert, fragmentShader: skyFrag, side: THREE.BackSide, depthWrite: false, fog: false,
  }), [top, horizon, bottom, sunColor, sunSize]);
  mat.uniforms.uSunDir.value.set(...sunDir);
  mat.uniforms.uGlow.value = glow;
  return <mesh material={mat} renderOrder={-1}><sphereGeometry args={[350, 48, 24]} /></mesh>;
};

// Ridged mountains: height(x, z) is exported so figures can stand on the terrain.
export const mountainHeight = (x: number, z: number, seed = 0) => {
  const n = fbm((x + seed * 31) * 0.012, (z - seed * 17) * 0.012, 6);
  const ridged = 1 - Math.abs(n);
  const r2 = ridged * ridged;
  const far = Math.min(1, Math.max(0, (-z - 20) / 120));        // taller in the distance
  return r2 * (9 + far * 24) - 6 + fbm(x * 0.08, z * 0.08, 3) * 1.2;
};

export const Terrain: React.FC<{ size?: number; segments?: number; center?: [number, number]; height: (x: number, z: number) => number; low?: string; high?: string; snow?: string; snowLine?: number; roughness?: number }> = ({ size = 260, segments = 220, center = [0, -60], height, low = '#3b2f24', high = '#6e5a48', snow = '#e8e2da', snowLine = 999, roughness = 0.95 }) => {
  const geo = useMemo(() => {
    const g = new THREE.PlaneGeometry(size, size, segments, segments);
    g.rotateX(-Math.PI / 2);
    g.translate(center[0], 0, center[1]);
    const p = g.attributes.position as THREE.BufferAttribute;
    const cols = new Float32Array(p.count * 3);
    const cl = new THREE.Color(low), ch = new THREE.Color(high), cs = new THREE.Color(snow), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), y = height(x, z);
      p.setY(i, y);
      const t = Math.min(1, Math.max(0, (y + 4) / 30));
      c.copy(cl).lerp(ch, t);
      if (y > snowLine) c.lerp(cs, Math.min(1, (y - snowLine) / 6));
      cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    g.computeVertexNormals();
    return g;
  }, [size, segments, center, height, low, high, snow, snowLine]);
  return <mesh geometry={geo} receiveShadow castShadow><meshStandardMaterial vertexColors roughness={roughness} metalness={0} flatShading={false} /></mesh>;
};

// Instanced grass blades that sway with deterministic wind.
export const Grass: React.FC<{ center: V3; size: [number, number]; count?: number; color?: string; tip?: string; height?: number; seed?: number }> = ({ center, size, count = 5000, color = '#4a4a22', tip = '#d9b45a', height = 0.45, seed = 3 }) => {
  const frame = useCurrentFrame();
  const base = useMemo(() => { const r = mulberry(seed); return Array.from({ length: count }, () => [r(), r(), 0.6 + r() * 0.8, r() * 6.28] as const); }, [count, seed]);
  const mesh = useMemo(() => {
    const g = new THREE.PlaneGeometry(0.03, height, 1, 3);
    g.translate(0, height / 2, 0);
    const p = g.attributes.position as THREE.BufferAttribute;
    const cols = new Float32Array(p.count * 3);
    const c0 = new THREE.Color(color), c1 = new THREE.Color(tip), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) { const t = p.getY(i) / height; p.setX(i, p.getX(i) * (1 - t)); c.copy(c0).lerp(c1, t); cols.set([c.r, c.g, c.b], i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    return new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.8 }), count);
  }, [count, color, tip, height]);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), v = new THREE.Vector3();
  const t = frame / 30;
  base.forEach(([x, z, h, ph], i) => {
    const px = center[0] + (x - 0.5) * size[0], pz = center[2] + (z - 0.5) * size[1];
    const wind = Math.sin(t * 1.6 + px * 0.6 + pz * 0.3) * 0.18 + Math.sin(t * 3.1 + ph) * 0.05;
    e.set(wind * 0.6, ph, wind);
    q.setFromEuler(e);
    m.compose(v.set(px, center[1], pz), q, s.set(1, h, 1));
    mesh.setMatrixAt(i, m);
  });
  mesh.instanceMatrix.needsUpdate = true;
  return <primitive object={mesh} receiveShadow />;
};

// Soft cloud banks from overlapping glow sprites.
export const Clouds: React.FC<{ center: V3; spread: [number, number, number]; count?: number; color?: string; opacity?: number; scale?: [number, number]; seed?: number; drift?: number }> = ({ center, spread, count = 24, color = '#ffd6a8', opacity = 0.35, scale = [18, 40], seed = 5, drift = 0.3 }) => {
  const frame = useCurrentFrame();
  const items = useMemo(() => { const r = mulberry(seed); return Array.from({ length: count }, () => ({ p: [(r() - 0.5) * spread[0], (r() - 0.5) * spread[1], (r() - 0.5) * spread[2]] as V3, s: scale[0] + r() * (scale[1] - scale[0]), a: 0.5 + r() * 0.5 })); }, [count, seed, spread, scale]);
  return (
    <group position={center}>
      {items.map((c, i) => (
        <sprite key={i} position={[c.p[0] + frame * 0.01 * drift, c.p[1], c.p[2]]} scale={[c.s, c.s * 0.35, 1]}>
          <spriteMaterial map={glowTexture()} color={color} transparent opacity={opacity * c.a} depthWrite={false} fog={false} />
        </sprite>
      ))}
    </group>
  );
};
