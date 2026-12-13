import React, { useMemo } from 'react';
import * as THREE from 'three';
import { useCurrentFrame } from 'remotion';
import { mulberry, V3 } from '../math';
import { glowTexture } from './useAsset';

// ---------------------------------------------------------------------------
// Volumetric light cone: additive shader, bright at the source, soft at the edges, fading with distance.
const beamVert = /* glsl */ `
varying float vH; varying vec3 vN; varying vec3 vView;
void main(){
  vH = uv.y;
  vec4 mv = modelViewMatrix * vec4(position,1.0);
  vN = normalize(normalMatrix * normal);
  vView = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;
const beamFrag = /* glsl */ `
uniform vec3 uColor; uniform float uIntensity; uniform float uFalloff; uniform float uTime;
varying float vH; varying vec3 vN; varying vec3 vView;
void main(){
  float edge = pow(abs(dot(vN, vView)), 2.2);
  float along = mix(0.35, 1.0, pow(vH, uFalloff));
  float flick = 0.92 + 0.08*sin(uTime*1.7 + vH*9.0);
  float a = edge * along * uIntensity * flick;
  gl_FragColor = vec4(uColor, clamp(a, 0.0, 1.0)); // additive: src*alpha + dst
}`;

export const VolumetricBeam: React.FC<{ position: V3; rotation?: V3; length: number; radius: number; color?: string; intensity?: number; falloff?: number }> = ({ position, rotation = [0, 0, 0], length, radius, color = '#ffd37a', intensity = 0.5, falloff = 1.6 }) => {
  const frame = useCurrentFrame();
  const mat = useMemo(() => new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uIntensity: { value: intensity }, uFalloff: { value: falloff }, uTime: { value: 0 } },
    vertexShader: beamVert, fragmentShader: beamFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  }), [color, falloff, intensity]);
  mat.uniforms.uTime.value = frame / 30;
  mat.uniforms.uIntensity.value = intensity;
  // Cone apex at the light: geometry is translated so the tip sits at the origin and points down -Y.
  const geo = useMemo(() => { const g = new THREE.ConeGeometry(radius, length, 48, 1, true); g.translate(0, -length / 2, 0); return g; }, [radius, length]);
  return <mesh position={position} rotation={rotation} geometry={geo} material={mat} renderOrder={10} />;
};

// ---------------------------------------------------------------------------
// Floating dust motes in a box, drifting deterministically with frame.
export const Dust: React.FC<{ center: V3; size: V3; count?: number; color?: string; opacity?: number; pointSize?: number; seed?: number; drift?: number }> = ({ center, size, count = 400, color = '#ffe2a8', opacity = 0.6, pointSize = 0.02, seed = 3, drift = 1 }) => {
  const frame = useCurrentFrame();
  const base = useMemo(() => { const r = mulberry(seed); return Array.from({ length: count }, () => [r(), r(), r(), r() * 6.28, 0.4 + r()] as const); }, [count, seed]);
  const geo = useMemo(() => new THREE.BufferGeometry(), []);
  const t = frame / 30;
  const pos = new Float32Array(count * 3);
  base.forEach(([x, y, z, ph, sp], i) => {
    pos[i * 3] = center[0] + (x - 0.5) * size[0] + Math.sin(t * 0.21 * sp + ph) * 0.12 * drift;
    pos[i * 3 + 1] = center[1] + (((y + t * 0.012 * sp * drift) % 1) - 0.5) * size[1];
    pos[i * 3 + 2] = center[2] + (z - 0.5) * size[2] + Math.cos(t * 0.17 * sp + ph) * 0.1 * drift;
  });
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  return (
    <points geometry={geo} renderOrder={11}>
      <pointsMaterial map={glowTexture()} color={color} size={pointSize} sizeAttenuation transparent opacity={opacity} depthWrite={false} blending={THREE.AdditiveBlending} />
    </points>
  );
};

// ---------------------------------------------------------------------------
// Rain streaks falling through a volume (outside a window), as instanced thin quads.
export const Rain: React.FC<{ center: V3; size: V3; count?: number; speed?: number; color?: string; opacity?: number; seed?: number }> = ({ center, size, count = 900, speed = 9, color = '#9fb6d6', opacity = 0.35, seed = 11 }) => {
  const frame = useCurrentFrame();
  const base = useMemo(() => { const r = mulberry(seed); return Array.from({ length: count }, () => [r(), r(), r(), 0.7 + r() * 0.6] as const); }, [count, seed]);
  const mesh = useMemo(() => new THREE.InstancedMesh(new THREE.PlaneGeometry(0.006, 0.32), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }), count), [count, color, opacity]);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0.08));
  const t = frame / 30;
  base.forEach(([x, y, z, sp], i) => {
    const yy = 1 - ((y + t * speed * sp / size[1]) % 1);
    m.compose(new THREE.Vector3(center[0] + (x - 0.5) * size[0] - yy * 0.1, center[1] + (yy - 0.5) * size[1], center[2] + (z - 0.5) * size[2]), q, new THREE.Vector3(1, sp, 1));
    mesh.setMatrixAt(i, m);
  });
  mesh.instanceMatrix.needsUpdate = true;
  return <primitive object={mesh} />;
};

// Droplets beading and sliding on window glass.
export const GlassDrops: React.FC<{ center: V3; width: number; height: number; count?: number; seed?: number }> = ({ center, width, height, count = 160, seed = 5 }) => {
  const frame = useCurrentFrame();
  const base = useMemo(() => { const r = mulberry(seed); return Array.from({ length: count }, () => [r(), r(), r(), r()] as const); }, [count, seed]);
  const t = frame / 30;
  const mesh = useMemo(() => new THREE.InstancedMesh(new THREE.CircleGeometry(1, 10), new THREE.MeshBasicMaterial({ color: '#b9d1ee', transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending }), count), [count]);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion();
  base.forEach(([x, y, s, slide], i) => {
    const moving = slide > 0.8;
    const yy = moving ? ((y - t * 0.05 * (slide - 0.8) * 10) % 1 + 1) % 1 : y;
    const r = 0.004 + s * 0.008;
    m.compose(new THREE.Vector3(center[0] + (x - 0.5) * width, center[1] + (yy - 0.5) * height, center[2]), q, new THREE.Vector3(r, r * (moving ? 1.6 : 1.1), 1));
    mesh.setMatrixAt(i, m);
  });
  mesh.instanceMatrix.needsUpdate = true;
  return <primitive object={mesh} />;
};

// ---------------------------------------------------------------------------
// Out-of-focus light points (city at night, fairy lights, theatre ambience).
export const Bokeh: React.FC<{ center: V3; size: V3; count?: number; colors?: string[]; scale?: [number, number]; opacity?: number; seed?: number; twinkle?: number }> = ({ center, size, count = 60, colors = ['#ffcf7a', '#ff9d4d', '#9cc2ff'], scale = [0.15, 0.5], opacity = 0.5, seed = 9, twinkle = 0.25 }) => {
  const frame = useCurrentFrame();
  const items = useMemo(() => { const r = mulberry(seed); return Array.from({ length: count }, () => ({ p: [center[0] + (r() - 0.5) * size[0], center[1] + (r() - 0.5) * size[1], center[2] + (r() - 0.5) * size[2]] as V3, s: scale[0] + r() * (scale[1] - scale[0]), c: colors[Math.floor(r() * colors.length)], ph: r() * 6.28 })); }, [center, size, count, colors, scale, seed]);
  const tex = glowTexture();
  return (
    <group>
      {items.map((b, i) => (
        <sprite key={i} position={b.p} scale={[b.s, b.s, 1]}>
          <spriteMaterial map={tex} color={b.c} transparent opacity={opacity * (1 - twinkle + twinkle * Math.sin(frame / 30 * 1.3 + b.ph))} depthWrite={false} blending={THREE.AdditiveBlending} />
        </sprite>
      ))}
    </group>
  );
};

export const Glow: React.FC<{ position: V3; scale: number | [number, number]; color?: string; opacity?: number }> = ({ position, scale, color = '#ffd27a', opacity = 1 }) => {
  const s = typeof scale === 'number' ? [scale, scale] : scale;
  return (
    <sprite position={position} scale={[s[0], s[1], 1]} renderOrder={12}>
      <spriteMaterial map={glowTexture()} color={color} transparent opacity={opacity} depthWrite={false} blending={THREE.AdditiveBlending} />
    </sprite>
  );
};
