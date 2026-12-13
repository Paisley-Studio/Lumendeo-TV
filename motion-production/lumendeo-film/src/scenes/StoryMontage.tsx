// SCENE 4 — THE POWER OF AN IMPACTFUL STORY
// We fly through the TV into the stories themselves: golden mountains and a lone figure on the ridge (courage),
// a figure kneeling in a shaft of light (faith), a reunion embrace in a sunset field (love, forgiveness),
// and a hilltop cross at sunrise (hope, redemption). Words slam on the orchestral impacts.
import React from 'react';
import { AbsoluteFill, Img, interpolate, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { WordSlam } from '../components/CinematicTypography';
import { Black } from '../components/FilmLook';
import { clamp01, ramp, track, track3, V3 } from '../components/math';
import { Dust, Glow, VolumetricBeam } from '../components/three/Atmosphere';
import { CameraRig } from '../components/three/CameraRig';
import { Figure, Look } from '../components/three/Figure';
import { Clouds, Grass, mountainHeight, Sky, Terrain } from '../components/three/Landscape';
import { Key, Spot } from '../components/three/Lights';
import { add, alive, HIP_STAND, mix, POSES, pose, seq, walk } from '../components/three/poses';
import { Stage } from '../components/three/Stage';
import { cueIn, FEATURED, scene } from '../config/production';

const HERO: Look = { skin: '#4b2d1d', shirt: '#5a4632', pants: '#2c261f', hair: '#0c0907', hairStyle: 'short', build: 'm', shirtSheen: '#ffcf9a' };
const PENITENT: Look = { skin: '#6a432b', shirt: '#d8d0c2', pants: '#3a3530', hair: '#100b08', hairStyle: 'cropped', build: 'm' };
const FATHER: Look = { skin: '#3e2618', shirt: '#7a5b3a', pants: '#3b3226', hair: '#c9c2b8', hairStyle: 'short', build: 'm' };
const SON: Look = { skin: '#5a3826', shirt: '#2f3b4c', pants: '#2a2622', hair: '#0d0907', hairStyle: 'cropped', build: 'm' };

// Screen-space god rays from a point (percent coords)
const GodRays: React.FC<{ x: number; y: number; strength: number; color?: string; spin?: number }> = ({ x, y, strength, color = '255,214,150', spin = 0 }) => (
  <AbsoluteFill style={{ pointerEvents: 'none', mixBlendMode: 'screen', opacity: strength }}>
    <AbsoluteFill style={{ background: `repeating-conic-gradient(from ${spin}deg at ${x}% ${y}%, rgba(${color},0.0) 0deg, rgba(${color},0.22) 2.5deg, rgba(${color},0.0) 6deg, rgba(${color},0.0) 11deg)`, maskImage: `radial-gradient(circle at ${x}% ${y}%, black 0%, rgba(0,0,0,0.5) 35%, transparent 75%)`, WebkitMaskImage: `radial-gradient(circle at ${x}% ${y}%, black 0%, rgba(0,0,0,0.5) 35%, transparent 75%)`, filter: 'blur(6px)' }} />
    <AbsoluteFill style={{ background: `radial-gradient(circle at ${x}% ${y}%, rgba(${color},0.55) 0%, rgba(${color},0.12) 25%, transparent 55%)` }} />
  </AbsoluteFill>
);

// A: aerial over golden mountains, discovering a lone figure on the ridge
const RIDGE: V3 = [4, 0, -38];
export const Mountains: React.FC<{ len: number }> = ({ len }) => {
  const f = useCurrentFrame();
  const ry = mountainHeight(RIDGE[0], RIDGE[2]);
  const fig = pose({ x: RIDGE[0], y: ry + HIP_STAND, z: RIDGE[2], ry: Math.PI * 0.92 }, add(mix(POSES.stand, POSES.armsOpen, ramp(f, len * 0.55, len * 0.9)), alive(f, 61, 1.3)));
  const cam = track3(f, [[0, [-16, ry + 26, 24]], [len * 0.6, [0, ry + 7, -22]], [len, [2.2, ry + 1.6, -33.5]]]);
  const tgt = track3(f, [[0, [6, ry + 10, -160]], [len * 0.6, [4, ry + 4, -60]], [len, [4, ry + 2.2, -44]]]);
  return (
    <Stage background="#f0b070" fog={{ color: '#f4b98a', density: 0.0085 }} exposure={1.1}>
      <CameraRig position={cam} target={tgt} fov={track(f, [[0, 42], [len, 30]])} handheld={0.04} seed={12} />
      <Sky top="#3a5b8c" horizon="#ffb36b" bottom="#5a3b2a" sunDir={[0.15, 0.08, -1]} sunColor="#ffd9a0" glow={1.3} />
      <hemisphereLight args={['#ffd8c0', '#2a2030', 0.7]} />
      <directionalLight position={[-30, 25, 60]} intensity={1.1} color="#ffc8b0" />
      <Key position={[15, 18, -120]} target={[0, 0, -30]} intensity={3.2} color="#ffc27a" box={60} shadowSize={2048} />
      <Terrain height={(x, z) => mountainHeight(x, z)} low="#1e1a1c" high="#4a3a34" snow="#f6e2cc" snowLine={16} roughness={0.9} />
      <Clouds center={[0, 18, -150]} spread={[300, 20, 60]} count={30} color="#ffcf9a" opacity={0.4} seed={7} />
      <Figure pose={fig} look={HERO} face={{ smile: 0.2 }} />
      <Glow position={[RIDGE[0] + 3, ry + 3, -90]} scale={[60, 30]} color="#ffcf8a" opacity={0.35} />
    </Stage>
  );
};

// B: kneeling in a shaft of light (faith)
export const Shaft: React.FC<{ len: number }> = ({ len }) => {
  const f = useCurrentFrame();
  const rise = ramp(f, len * 0.45, len);
  const kneel = pose({ x: 0, y: 0.52, z: 0, ry: 0.4 }, add(mix(POSES.kneel, { ...POSES.kneel, head: [-0.35, 0, 0], chest: [-0.12, 0, 0], lShoulder: [-0.4, 0, 0.5], rShoulder: [-0.4, 0, -0.5], lElbow: [-0.3, 0, 0], rElbow: [-0.3, 0, 0] }, rise), alive(f, 62, 1.2, 0.2)));
  const cols = Array.from({ length: 10 }, (_, i) => [(i % 2 ? 1 : -1) * 4.2, -10 + Math.floor(i / 2) * 5.2] as const);
  return (
    <Stage background="#020203" fog={{ color: '#06050a', density: 0.07 }} exposure={1.05}>
      <CameraRig position={track3(f, [[0, [2.6, 0.45, 4.2]], [len, [1.3, 0.7, 2.4]]])} target={track3(f, [[0, [0, 1.1, 0]], [len, [0, 1.6, -0.2]]])} fov={34} handheld={0.01} seed={13} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[60, 60]} /><meshStandardMaterial color="#2a2622" roughness={0.6} metalness={0.1} /></mesh>
      {cols.map(([x, z], i) => <mesh key={i} position={[x, 5, z]} castShadow receiveShadow><cylinderGeometry args={[0.5, 0.6, 10, 24]} /><meshStandardMaterial color="#4a4038" roughness={0.9} /></mesh>)}
      <ambientLight intensity={0.03} />
      <Spot position={[0.4, 14, 0.6]} target={[0, 0, 0]} intensity={2600 * (0.7 + rise * 0.6)} angle={0.13} penumbra={0.5} decay={2} color="#ffe2b0" castShadow shadowSize={2048} />
      <VolumetricBeam position={[0.4, 14, 0.6]} rotation={[0.03, 0, -0.03]} length={14.5} radius={1.9} color="#ffd9a0" intensity={0.3 + rise * 0.15} falloff={0.7} />
      <Dust center={[0.2, 3, 0.2]} size={[2.6, 6, 2.6]} count={500} color="#ffe6b8" opacity={0.9} pointSize={0.035} seed={66} drift={0.5} />
      <Figure pose={kneel} look={PENITENT} face={{ blink: 1 - rise * 0.8, smile: rise * 0.3 }} />
      <Glow position={[0, 0.05, 0]} scale={[3.5, 1.2]} color="#ffcf8a" opacity={0.35} />
    </Stage>
  );
};

// C: reunion in a sunset field (forgiveness, love)
export const Reunion: React.FC<{ len: number }> = ({ len }) => {
  const f = useCurrentFrame();
  const meet = Math.round(len * 0.55);
  const runX = track(f, [[0, 6.5], [meet, 0.55]]);
  const running = f < meet;
  const w = walk(f * 0.62, 1.35);
  const sonJ = running ? add({ ...POSES.stand, spine: [0.18, 0, 0] }, w.j) : add(seq(f, [[meet, POSES.embrace], [len, { ...POSES.embrace, head: [0.25, -0.5, -0.1] }]]), alive(f, 63));
  const son = pose({ x: runX, y: HIP_STAND + (running ? w.bob * 2 : 0), z: 0, ry: -Math.PI / 2 }, sonJ);
  const dadJ = add(seq(f, [[0, POSES.stand], [meet - 25, POSES.armsOpen], [meet, POSES.embrace], [len, { ...POSES.embrace, head: [0.3, 0.55, 0.1] }]]), alive(f, 64));
  const dad = pose({ x: 0, y: HIP_STAND, z: 0, ry: Math.PI / 2 }, dadJ);
  return (
    <Stage background="#e88a4a" fog={{ color: '#e0905a', density: 0.03 }} exposure={1.0}>
      <CameraRig position={track3(f, [[0, [3.8, 0.9, 4.6]], [len, [-0.6, 1.0, 3.6]]])} target={track3(f, [[0, [2.5, 1.2, 0]], [len, [0.3, 1.35, 0]]])} fov={track(f, [[0, 36], [len, 30]])} handheld={0.015} seed={14} />
      <Sky top="#4a4a7a" horizon="#ff9a5a" bottom="#6a3a24" sunDir={[-0.05, 0.03, -1]} sunColor="#ffcf8a" sunSize={0.004} glow={1.6} />
      <hemisphereLight args={['#ffbf8a', '#3a2418', 0.6]} />
      <Key position={[-1, 3, -30]} target={[0, 1, 0]} intensity={3.5} color="#ffb16a" box={8} />
      <Spot position={[3, 3, 6]} target={[0.3, 1.2, 0]} intensity={2.5} angle={0.5} color="#ffd2a8" />
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[200, 200]} /><meshStandardMaterial color="#5a4420" roughness={1} /></mesh>
      <Grass center={[1.5, 0, -1]} size={[16, 10]} count={7000} color="#4a3d1a" tip="#e0b660" height={0.5} seed={9} />
      <Clouds center={[0, 10, -120]} spread={[240, 18, 30]} count={26} color="#ffc08a" opacity={0.45} seed={11} />
      <Figure pose={son} look={SON} face={{ smile: 0.4 }} />
      <Figure pose={dad} look={FATHER} face={{ smile: 0.9 }} />
    </Stage>
  );
};

// D: hilltop cross at sunrise (hope, redemption)
export const Calvary: React.FC<{ len: number }> = ({ len }) => {
  const f = useCurrentFrame();
  const sunY = track(f, [[0, -0.02], [len, 0.08]]);
  const hill = (x: number, z: number) => 7 * Math.exp(-((x * x) / 900 + ((z + 40) * (z + 40)) / 500)) + mountainHeight(x, z, 3) * 0.08 - 1;
  const top = hill(0, -40);
  return (
    <Stage background="#ffb060" fog={{ color: '#f0a060', density: 0.012 }} exposure={1.0}>
      <CameraRig position={track3(f, [[0, [6, 0.6, -8]], [len, [3, 2.4, -16]]])} target={track3(f, [[0, [0, top + 3.5, -40]], [len, [0, top + 4.2, -40]]])} fov={track(f, [[0, 30], [len, 26]])} handheld={0.02} seed={15} />
      <Sky top="#2f3f6a" horizon="#ffb06a" bottom="#4a2a1e" sunDir={[0.03, sunY, -1]} sunColor="#ffe0a0" sunSize={0.006} glow={2} />
      <hemisphereLight args={['#ffc890', '#2a1a12', 0.5]} />
      <Key position={[2, 6, -150]} target={[0, top, -40]} intensity={3} color="#ffbe7a" box={20} />
      <Terrain size={200} segments={160} center={[0, -40]} height={hill} low="#3a2a1c" high="#5a4630" />
      {/* the cross */}
      <group position={[0, top - 0.2, -40]}>
        <mesh castShadow position={[0, 3, 0]}><boxGeometry args={[0.32, 6.2, 0.32]} /><meshStandardMaterial color="#2a1c12" roughness={0.9} /></mesh>
        <mesh castShadow position={[0, 4.6, 0]}><boxGeometry args={[3.2, 0.3, 0.3]} /><meshStandardMaterial color="#2a1c12" roughness={0.9} /></mesh>
      </group>
      <Clouds center={[0, 16, -160]} spread={[260, 26, 40]} count={36} color="#ffd0a0" opacity={0.5} seed={17} />
      <Glow position={[1.2, top + 3 + sunY * 60, -120]} scale={[50, 50]} color="#ffd890" opacity={0.6} />
    </Stage>
  );
};

export const StoryMontage: React.FC = () => {
  const frame = useCurrentFrame();
  const S = scene('montage');
  const c = (k: string) => cueIn('montage', k);
  const cuts = [20, 200, 325, 420, S.durationInFrames];
  const shot = (i: number) => ({ from: cuts[i], len: cuts[i + 1] - cuts[i] });
  // Through the screen: the TV image rushes toward camera and burns to white.
  const zoom = interpolate(frame, [0, 26], [1.0, 3.6], { extrapolateRight: 'clamp', easing: (t) => t * t });
  const white = ramp(frame, 12, 24) * (1 - ramp(frame, 26, 46));
  const flash = (at: number) => Math.max(0, 1 - Math.abs(frame - at) / 5) * 0.55;
  const toBlack = ramp(frame, c('wordRedemption') + 6, S.durationInFrames - 2);
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      {[Mountains, Shaft, Reunion, Calvary].map((C, i) => (
        <Sequence key={i} from={shot(i).from} durationInFrames={shot(i).len} layout="none"><AbsoluteFill><C len={shot(i).len} /></AbsoluteFill></Sequence>
      ))}
      {/* god rays per outdoor shot */}
      <Sequence from={cuts[0]} durationInFrames={cuts[1] - cuts[0]} layout="none"><GodRays x={56} y={42} strength={0.55 * (1 - ramp(frame, 90, 130))} spin={frame * 0.05} /></Sequence>
      <Sequence from={cuts[2]} durationInFrames={cuts[3] - cuts[2]} layout="none"><GodRays x={46} y={52} strength={0.6} spin={-frame * 0.06} /></Sequence>
      <Sequence from={cuts[3]} durationInFrames={cuts[4] - cuts[3]} layout="none"><GodRays x={52} y={44} strength={0.75} spin={frame * 0.05} /></Sequence>
      {frame < 30 && (
        <AbsoluteFill style={{ overflow: 'hidden', background: '#000', opacity: 1 - ramp(frame, 22, 30) }}>
          <Img src={staticFile(FEATURED.image)} style={{ width: '100%', height: '100%', objectFit: 'cover', scale: `${zoom}`, filter: `blur(${clamp01((frame - 6) / 20) * 14}px) brightness(${1 + clamp01((frame - 8) / 18) * 2.2})` }} />
        </AbsoluteFill>
      )}
      <AbsoluteFill style={{ background: '#fff4dc', opacity: white, pointerEvents: 'none' }} />
      {/* impact flashes on the slams */}
      {['wordFaith', 'wordCourage', 'wordHope', 'wordRedemption'].map((k) => <AbsoluteFill key={k} style={{ background: '#ffe9c4', opacity: flash(c(k)), mixBlendMode: 'screen', pointerEvents: 'none' }} />)}
      <WordSlam word="FAITH." at={c('wordFaith')} dur={60} />
      <WordSlam word="COURAGE." at={c("wordCourage")} dur={40} />
      <WordSlam word="HOPE." at={c('wordHope')} dur={52} />
      <WordSlam word="REDEMPTION." at={c('wordRedemption')} dur={16} size={180} />
      <Black opacity={toBlack} />
    </AbsoluteFill>
  );
};
