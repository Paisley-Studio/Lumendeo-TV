// SCENE 5 — MEET LUMENDEO TV
// A black theatrical space. A giant curved screen ignites, golden volumetric beams sweep, the catalogue's artwork
// emerges from the darkness on a curved wall, and the LumenDeo interface floats into view.
import React, { useMemo } from 'react';
import * as THREE from 'three';
import { AbsoluteFill, Img, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { TitleReveal } from '../components/CinematicTypography';
import { FONT } from '../components/fonts';
import { LightSweep } from '../components/LightSweep';
import { clamp01, easeOut, ramp, track, track3, V3 } from '../components/math';
import { Bokeh, Dust, Glow, VolumetricBeam } from '../components/three/Atmosphere';
import { CameraRig } from '../components/three/CameraRig';
import { Spot } from '../components/three/Lights';
import { Stage } from '../components/three/Stage';
import { useTextureFile } from '../components/three/useAsset';
import { BRAND, cueIn, FEATURED, FILMS, scene } from '../config/production';
import { LOGO_PATH, LOGO_VIEWBOX } from '../data/logo-mark';

// A film card in 3D: artwork, a fine gold edge, and a glow when it lands.
const Card: React.FC<{ image: string; position: V3; rotationY: number; width: number; appear: number; zoom?: number }> = ({ image, position, rotationY, width, appear, zoom = 1 }) => {
  const tex = useTextureFile(image);
  const t = useMemo(() => { if (!tex) return null; const c = tex.clone(); c.needsUpdate = true; c.repeat.set(1 / zoom, 1 / zoom); c.offset.set((1 - 1 / zoom) / 2, (1 - 1 / zoom) / 2); return c; }, [tex, zoom]);
  const h = width * 9 / 16, a = easeOut(clamp01(appear));
  if (a <= 0.001) return null;
  return (
    <group position={[position[0], position[1] - (1 - a) * 0.6, position[2] - (1 - a) * 1.5]} rotation={[0, rotationY + (1 - a) * 0.6, 0]}>
      <mesh position={[0, 0, -0.012]}><planeGeometry args={[width + 0.05, h + 0.05]} /><meshBasicMaterial color={BRAND.goldDeep} transparent opacity={a * 0.9} toneMapped={false} /></mesh>
      {t && <mesh><planeGeometry args={[width, h]} /><meshBasicMaterial map={t} transparent opacity={a} color={new THREE.Color(0.85 + a * 0.15, 0.85 + a * 0.15, 0.85 + a * 0.15)} toneMapped={false} /></mesh>}
      <Glow position={[0, 0, -0.1]} scale={[width * 1.6, h * 1.8]} color="#ffb85c" opacity={a * 0.18} />
    </group>
  );
};

// The streaming interface, in the site's dark theme (navy, Quicksand, orange accent), built only from real copy.
const Interface: React.FC<{ t: number }> = ({ t }) => {
  const a = easeOut(clamp01(t));
  return (
    <div style={{ width: 1280, height: 720, borderRadius: 28, overflow: 'hidden', background: BRAND.navyDark, boxShadow: `0 0 0 2px rgba(242,236,114,0.35), 0 40px 120px rgba(0,0,0,0.8), 0 0 160px rgba(255,170,70,${0.25 * a})`, fontFamily: FONT, color: BRAND.ivory, position: 'relative' }}>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', gap: 16, height: 84, padding: '0 40px', background: 'rgba(0,26,46,0.85)', zIndex: 2 }}>
        <svg viewBox={LOGO_VIEWBOX} style={{ height: 50, color: BRAND.gold }}><path d={LOGO_PATH} fill="currentColor" fillRule="evenodd" /></svg>
        <span style={{ fontWeight: 700, fontSize: 30, color: BRAND.gold }}>{BRAND.name}</span>
      </div>
      <div style={{ position: 'absolute', top: 84, left: 0, right: 0, height: 430 }}>
        <Img src={staticFile(FEATURED.image)} style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: '20% 50%', scale: `${1.06 - a * 0.06}` }} />
        <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(90deg, rgba(1,44,76,0.95) 0%, rgba(1,44,76,0.7) 38%, rgba(1,44,76,0) 70%), linear-gradient(0deg, ${BRAND.navyDark} 0%, rgba(1,44,76,0) 35%)` }} />
        <div style={{ position: 'absolute', left: 48, top: 70, width: 520, opacity: ramp(t * 40, 8, 22), translate: `${(1 - ramp(t * 40, 8, 26)) * -30}px 0` }}>
          <div style={{ display: 'inline-block', background: BRAND.amber, color: '#fff', fontWeight: 700, fontSize: 17, letterSpacing: '0.08em', padding: '8px 18px', borderRadius: 999 }}>FILM OF THE MONTH</div>
          <div style={{ fontWeight: 700, fontSize: 72, marginTop: 18, lineHeight: 1 }}>{FEATURED.title}</div>
          <div style={{ fontWeight: 500, fontSize: 22, marginTop: 14, color: '#C9D3F0', lineHeight: 1.4 }}>A marriage in crisis. A house of prayer. A battle worth fighting.</div>
          <div style={{ display: 'flex', gap: 14, marginTop: 26 }}>
            <div style={{ background: BRAND.amber, color: '#fff', fontWeight: 700, fontSize: 21, padding: '14px 34px', borderRadius: 14, boxShadow: `0 0 ${30 * Math.sin(Math.min(1, t) * Math.PI)}px rgba(255,122,15,0.8)` }}>▶&nbsp; Play</div>
            <div style={{ border: '2px solid rgba(245,254,254,0.5)', fontWeight: 600, fontSize: 21, padding: '12px 26px', borderRadius: 14 }}>Watch trailer</div>
          </div>
        </div>
      </div>
      <div style={{ position: 'absolute', left: 48, right: 48, top: 532 }}>
        <div style={{ fontWeight: 600, fontSize: 20, color: '#C9D3F0', marginBottom: 14 }}>{BRAND.strap}</div>
        <div style={{ display: 'flex', gap: 18 }}>
          {FILMS.map((f, i) => {
            const ap = easeOut(clamp01(t * 2.2 - 0.35 - i * 0.12));
            return (
              <div key={f.title} style={{ width: 280, opacity: ap, translate: `0 ${(1 - ap) * 30}px` }}>
                <div style={{ height: 120, borderRadius: 14, overflow: 'hidden', boxShadow: i === 0 ? `0 0 0 3px ${BRAND.amber}` : 'none' }}><Img src={staticFile(f.image)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /></div>
                <div style={{ fontWeight: 700, fontSize: 17, marginTop: 8 }}>{f.title}</div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export const BrandRevealScene: React.FC = () => {
  const frame = useCurrentFrame();
  const S = scene('brand');
  const c = (k: string) => cueIn('brand', k);
  const on = ramp(frame, c('screenOn'), c('screenOn') + 40);
  const wall = (i: number) => ramp(frame, c('posterWall') + i * 7, c('posterWall') + i * 7 + 30);
  const uiIn = ramp(frame, c('interface') - 10, c('interface') + 50);
  const uiOut = ramp(frame, c('reimagined') - 8, c('reimagined') + 22);
  const ui = uiIn * (1 - uiOut);
  const titleDim = ramp(frame, c('meetTitle') - 10, c('meetTitle') + 15) * (1 - ramp(frame, c('posterWall') + 10, c('posterWall') + 40));
  const endDim = ramp(frame, c('reimagined'), c('reimagined') + 30);

  // Cards on a curved wall around the screen: two rows, cycling through the catalogue with varied framing.
  const cards = useMemo(() => {
    const out: { image: string; pos: V3; ry: number; zoom: number; i: number }[] = [];
    let i = 0;
    for (const row of [0, 1]) for (let k = -3; k <= 3; k++) {
      if (k === 0 && row === 0) continue;
      const ang = k * 0.4, R = 6.6;
      out.push({ image: FILMS[(i + row) % FILMS.length].image, pos: [Math.sin(ang) * R, 1.35 + row * 1.75, -Math.cos(ang) * R + 1.6], ry: -ang, zoom: 1 + ((i * 7) % 3) * 0.18, i });
      i++;
    }
    return out;
  }, []);

  // Camera: low hero push on the screen, lateral sweep along the wall, pull back for the final wide.
  const cam = track3(frame, [[0, [0, 1.0, 9]], [c('posterWall'), [0, 1.2, 6.2]], [c('posterWall') + 110, [-3.6, 1.8, 3.4]], [c('interface'), [3.2, 1.6, 3.8]], [c('reimagined'), [0.6, 1.5, 5.5]], [S.durationInFrames, [0, 2.2, 9.5]]]);
  const tgt = track3(frame, [[0, [0, 2.3, -6]], [c('posterWall'), [0, 2.4, -6]], [c('posterWall') + 110, [-1.5, 2.1, -7]], [c('interface'), [1.2, 2.1, -7]], [S.durationInFrames, [0, 2.4, -6]]]);
  const sweep = (k: number) => Math.sin(frame / 30 * 0.6 + k * 1.7) * 0.35;

  return (
    <AbsoluteFill style={{ background: '#000' }}>
      <AbsoluteFill style={{ filter: `blur(${ui * 7 + endDim * 3}px) brightness(${1 - ui * 0.45 - endDim * 0.4})` }}>
        <Stage background="#000000" fog={{ color: '#000000', near: 9, far: 26 }} exposure={1.05} shadows={false}>
          <CameraRig position={cam} target={tgt} fov={track(frame, [[0, 32], [c('posterWall'), 36], [S.durationInFrames, 40]])} handheld={0.01} seed={21} />
          <ambientLight intensity={0.04} />
          {/* glossy black stage floor */}
          <mesh rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[80, 80]} /><meshStandardMaterial color="#050506" roughness={0.18} metalness={0.7} /></mesh>
          {/* the giant curved screen */}
          <CurvedScreen on={on * (1 - titleDim * 0.6)} />
          {/* projector beam from behind the audience */}
          <VolumetricBeam position={[0, 4.5, 16]} rotation={[Math.PI / 2 + 0.12, 0, 0]} length={22} radius={5.5} color="#ffe2b0" intensity={0.05 * on} falloff={0.6} />
          {/* golden beams from the rig, sweeping */}
          {[-6, -2.2, 2.2, 6].map((x, k) => (
            <VolumetricBeam key={k} position={[x, 9, -3]} rotation={[0.12, 0, sweep(k) + (x < 0 ? -0.2 : 0.2)]} length={11} radius={1.4} color="#ffc65a" intensity={0.16 * on + 0.06 * (frame < c('screenOn') ? ramp(frame, 0, c('screenOn')) : 1)} falloff={1.2} />
          ))}
          {[-6, -2.2, 2.2, 6].map((x, k) => <Spot key={k} position={[x, 9, -3]} target={[x + Math.sin(sweep(k) + (x < 0 ? -0.2 : 0.2)) * -9, 0, -3 + 1.1]} intensity={60 * on} angle={0.18} penumbra={0.6} decay={1.4} color="#ffc65a" />)}
          {cards.map((cd) => <Card key={cd.i} image={cd.image} position={cd.pos} rotationY={cd.ry} width={2.05} zoom={cd.zoom} appear={wall(cd.i)} />)}
          <Dust center={[0, 3.5, -1]} size={[18, 7, 12]} count={700} color="#ffd27a" opacity={0.75 * on} pointSize={0.03} seed={77} drift={0.8} />
          <Bokeh center={[0, 5, -12]} size={[24, 6, 4]} count={40} colors={['#ffc65a', '#ff9a3c']} scale={[0.3, 0.9]} opacity={0.25 * on} seed={31} />
        </Stage>
      </AbsoluteFill>
      {/* the interface floats forward in perspective */}
      {ui > 0.001 && (
        <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', perspective: 1600 }}>
          <div style={{ opacity: ui, scale: `${interpolate(uiIn, [0, 1], [0.78, 0.95]) + uiOut * 0.08}`, rotate: `y ${interpolate(uiIn, [0, 1], [-24, -6]) + track(frame, [[c('interface'), 0], [c('reimagined'), 8]])}deg`, translate: `0 ${(1 - uiIn) * 60}px`, transformStyle: 'preserve-3d' }}>
            <Interface t={ramp(frame, c('interface') - 10, c('interface') + 90, 0, 1, (x) => x)} />
          </div>
        </AbsoluteFill>
      )}
      <LightSweep at={c('screenOn') + 6} dur={30} peak={0.6} />
      <TitleReveal text="MEET LUMENDEO TV." from={c('meetTitle')} hold={c('posterWall') - c('meetTitle') + 30} size={92} color={BRAND.gold} weight={700} tracking={0.22} />
      <TitleReveal text="CHRISTIAN ENTERTAINMENT." from={c('reimagined') + 10} hold={110} size={64} weight={700} tracking={0.2} style={{ translate: '0 -40px' }} />
      <TitleReveal text="REIMAGINED." from={c('reimagined') + 32} hold={88} size={64} color={BRAND.gold} weight={700} tracking={0.32} style={{ translate: '0 50px' }} />
    </AbsoluteFill>
  );
};

// Curved cinema screen showing the featured film, with a bloom when it ignites.
const CurvedScreen: React.FC<{ on: number }> = ({ on }) => {
  const tex = useTextureFile(FEATURED.image);
  const geo = useMemo(() => { const g = new THREE.CylinderGeometry(14, 14, 4.6, 64, 1, true, -0.4, 0.8); g.scale(-1, 1, 1); return g; }, []);
  return (
    <group position={[0, 2.7, 8]}>
      {tex && <mesh geometry={geo} rotation={[0, Math.PI, 0]}><meshBasicMaterial map={tex} color={new THREE.Color(on, on, on)} toneMapped={false} side={THREE.DoubleSide} /></mesh>}
      <Glow position={[0, 0, -13.5]} scale={[18, 8]} color="#ffcf8a" opacity={0.25 * on} />
      <pointLight position={[0, 0, -10]} intensity={30 * on} distance={20} decay={1.5} color="#ffcf9a" />
    </group>
  );
};
