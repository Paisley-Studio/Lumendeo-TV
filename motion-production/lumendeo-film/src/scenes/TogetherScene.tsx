// SCENE 3 — THE MOMENTS THAT MATTER
// Three intimate vignettes, each its own world and palette, joined by warm light leaks:
// a couple at dusk, a mother and daughter, a young woman unwinding after a demanding day.
import React from 'react';
import { AbsoluteFill, interpolate, Sequence, useCurrentFrame } from 'remotion';
import { TitleReveal } from '../components/CinematicTypography';
import { LightLeak } from '../components/LightSweep';
import { ramp, track, track3 } from '../components/math';
import { Bokeh, Dust, Glow } from '../components/three/Atmosphere';
import { CameraRig } from '../components/three/CameraRig';
import { Figure, Look } from '../components/three/Figure';
import { Key, Spot } from '../components/three/Lights';
import { add, alive, blinkAt, HIP_STAND, mix, POSES, pose, seq } from '../components/three/poses';
import { Curtain, FloorLamp, Mug, PictureFrame, Plant, Room, Rug, Screen, Sofa, TableLamp } from '../components/three/SetPieces';
import { Stage } from '../components/three/Stage';
import { FILMS, lineIn, scene } from '../config/production';

const LOOKS = {
  husband: { skin: '#3f2618', shirt: '#e3dccf', pants: '#2b3444', hair: '#0b0806', hairStyle: 'short', build: 'm', shirtSheen: '#ffffff' } as Look,
  wife: { skin: '#7a4c30', shirt: '#7d2e3c', pants: '#2a2530', hair: '#110b08', hairStyle: 'long', build: 'f', shirtSheen: '#ff9fb0' } as Look,
  mother: { skin: '#5c3a26', shirt: '#2f6f6a', pants: '#2b2a30', hair: '#0f0a08', hairStyle: 'bun', build: 'f', shirtSheen: '#a8fff0' } as Look,
  daughter: { skin: '#6b442c', shirt: '#f0c35a', pants: '#3d3a52', hair: '#120c09', hairStyle: 'braids', build: 'f', scale: 0.78, sleeves: 'short' } as Look,
  unwind: { skin: '#83563a', shirt: '#4b5d7a', pants: '#25252b', hair: '#140e0a', hairStyle: 'curly', build: 'f', shirtSheen: '#c6d6ff' } as Look,
};
const SEAT = 0.58;

// a) Couple at dusk
export const Couple: React.FC<{ len: number }> = ({ len }) => {
  const f = useCurrentFrame();
  const lean = ramp(f, 8, 50);
  const him = pose({ x: -0.3, y: SEAT, z: -0.12, ry: 0.15 }, add(mix(POSES.sitBack, { ...POSES.sitBack, lShoulder: [-0.15, -0.55, 1.2], lElbow: [-0.35, 0, 0.75], lWrist: [0, 0, 0.3], head: [0.15, 0.4, 0.08] }, lean), alive(f, 31)));
  const her = pose({ x: 0.28, y: SEAT, z: -0.1, ry: -0.2 }, add(mix(POSES.sit, { ...POSES.sit, ...POSES.leanOnShoulder, rShoulder: [-0.45, 0.35, -0.25], rElbow: [-1.0, 0, 0], lShoulder: [-0.4, 0, 0.1] }, lean), alive(f, 32)));
  return (
    <Stage background="#0d0810" fog={{ color: '#1a0f14', near: 5, far: 14 }} exposure={1.05}>
      <CameraRig position={track3(f, [[0, [1.6, 1.05, 2.5]], [len, [0.9, 1.0, 2.0]]])} target={[0, 0.85, -0.2]} fov={32} handheld={0.008} seed={8} />
      <Room size={[6, 3, 5]} wall="#4a3640" floor="#8f7a6a" opening={[0, 1.55, 2.6, 1.7]} />
      {/* dusk sky behind the glass */}
      <mesh position={[0, 1.4, -4]}><planeGeometry args={[12, 6]} /><meshBasicMaterial color="#5a2f4a" /></mesh>
      <Glow position={[0.4, 0.9, -3.8]} scale={[7, 3]} color="#ff8a4a" opacity={0.85} />
      <Glow position={[0.4, 0.75, -3.7]} scale={[2.2, 1.2]} color="#ffd08a" opacity={0.9} />
      <Bokeh center={[0, 0.6, -3.5]} size={[8, 0.6, 0.5]} count={40} colors={['#ffcf8a', '#ffb070']} scale={[0.06, 0.18]} opacity={0.8} seed={12} />
      <ambientLight intensity={0.12} color="#ffc8b0" />
      <Key position={[0.5, 1.8, -5]} target={[0, 0.8, 0]} intensity={2.4} color="#ff9e66" box={3} />
      <Spot position={[2.2, 2.4, 2.2]} target={[0, 0.9, -0.1]} intensity={5} angle={0.5} color="#ffd9b0" />
      <Sofa position={[0, 0, -0.3]} width={1.7} color="#7a6a5c" />
      <TableLamp position={[-1.35, 0.55, -0.4]} intensity={1.2} />
      <mesh position={[-1.35, 0.27, -0.4]}><cylinderGeometry args={[0.22, 0.22, 0.55, 20]} /><meshStandardMaterial color="#2a1d16" /></mesh>
      <Mug position={[-1.25, 0.6, -0.3]} />
      <Figure pose={him} look={LOOKS.husband} face={{ blink: blinkAt(f, 31), smile: 0.6 }} />
      <Figure pose={her} look={LOOKS.wife} face={{ blink: Math.max(blinkAt(f, 32), lean * 0.55), smile: 0.75 }} />
      <Curtain position={[-1.5, 1.45, -2.45]} height={2.6} width={0.6} color="#8a5560" />
      <Curtain position={[1.5, 1.45, -2.45]} height={2.6} width={0.6} color="#8a5560" />
    </Stage>
  );
};

// b) Mother and daughter
export const MotherDaughter: React.FC<{ len: number }> = ({ len }) => {
  const f = useCurrentFrame();
  const hug = ramp(f, 10, 45);
  const look = ramp(f, 30, 60);
  const mum = pose({ x: -0.25, y: SEAT, z: 0, ry: 0.25 }, add(mix(POSES.sit, { ...POSES.sit, chest: [0.06, 0.25, 0.1], head: [0.3, 0.5, 0.12], lShoulder: [0.2, -0.35, 0.7], lElbow: [-0.55, 0, 0.2] }, hug), alive(f, 41)));
  const girl = pose({ x: 0.3, y: SEAT, z: 0.02, ry: -0.2 }, add(mix(POSES.sit, { ...POSES.sit, chest: [0, -0.15, -0.08], head: [-0.25, -0.55, -0.15] }, look), alive(f, 42, 1.1, 0.3)));
  return (
    <Stage background="#07090b" fog={{ color: '#0d1012', near: 5, far: 14 }} exposure={1.05}>
      <CameraRig position={track3(f, [[0, [-1.4, 1.0, 2.1]], [len, [-0.8, 1.05, 1.75]]])} target={[0.05, 0.95, 0]} fov={30} handheld={0.008} seed={9} />
      <Room size={[6, 3, 5]} wall="#3b4a4a" floor="#a08c78" opening={[-1.5, 1.6, 1.2, 1.5]} />
      <mesh position={[-1.5, 1.6, -3.5]}><planeGeometry args={[4, 3]} /><meshBasicMaterial color="#2c4a6a" /></mesh>
      <ambientLight intensity={0.1} color="#bcd4ff" />
      <Key position={[-2.2, 2.6, -4]} target={[0, 0.9, 0]} intensity={1.8} color="#a8c4ff" box={3} />
      <FloorLamp position={[1.4, 0, -0.6]} intensity={3.2} castShadow />
      <Spot position={[0.8, 2.2, 2.4]} target={[0, 0.95, 0]} intensity={4} angle={0.45} color="#ffcf9e" />
      <Sofa position={[0, 0, -0.2]} width={1.6} color="#c9b9a2" />
      <Rug position={[0, 0.005, 0.6]} size={[2.4, 1.6]} color="#3d5a5a" />
      <Plant position={[-1.6, 0, -0.5]} scale={1.2} seed={5} />
      <PictureFrame position={[0.6, 1.8, -2.48]} size={[0.55, 0.7]} tone="#c8b08a" />
      <Figure pose={mum} look={LOOKS.mother} face={{ blink: blinkAt(f, 41), smile: 0.8 }} />
      <Figure pose={girl} look={LOOKS.daughter} face={{ blink: blinkAt(f, 42), smile: 0.95, gazeY: 0.5 }} />
      <Dust center={[0, 1.4, 0]} size={[3, 2, 2]} count={160} color="#ffe2b8" opacity={0.3} pointSize={0.007} seed={44} />
    </Stage>
  );
};

// c) Unwinding after a demanding day
export const Unwind: React.FC<{ len: number }> = ({ len }) => {
  const f = useCurrentFrame();
  const drop = ramp(f, 0, 26);
  const stretch = ramp(f, 30, 62);
  const y = interpolate(drop, [0, 0.7, 1], [HIP_STAND, SEAT + 0.02, SEAT]);
  const joints = f < 26 ? mix(POSES.stand, POSES.sitBack, drop) : seq(f, [[26, POSES.sitBack], [62, POSES.sitUnwind], [80, POSES.sitUnwind], [len, { ...POSES.sitBack, spine: [-0.3, 0, 0], head: [-0.22, 0.12, 0.05] }]]);
  const p = pose({ x: 0, y, z: 0.05, ry: 0 }, add(joints, alive(f, 51, 1.2, 0.18)));
  return (
    <Stage background="#030407" fog={{ color: '#05070b', near: 4, far: 12 }} exposure={1.1}>
      <CameraRig position={track3(f, [[0, [0.9, 1.1, 2.4]], [len, [0.45, 1.05, 1.75]]])} target={track3(f, [[0, [0, 0.95, 0]], [len, [0, 1.0, 0]]])} fov={track(f, [[0, 32], [len, 28]])} handheld={0.006} seed={10} />
      <Room size={[6, 3, 6]} wall="#1f242c" floor="#4c4640" />
      <ambientLight intensity={0.05} color="#9fb6ff" />
      {/* the screen she is watching: off-camera behind us, lighting her face */}
      <Screen position={[0, 1.2, 2.9]} rotation={[0, Math.PI, 0]} width={1.9} image={FILMS[1].image} lightIntensity={4} />
      <Spot position={[0, 1.25, 2.6]} target={[0, 1.0, 0]} intensity={7 * stretch + 3} angle={0.55} penumbra={1} color="#cfe0ff" />
      <TableLamp position={[-1.0, 0.55, -0.4]} intensity={0.9} />
      <mesh position={[-1.0, 0.27, -0.4]}><cylinderGeometry args={[0.2, 0.2, 0.55, 20]} /><meshStandardMaterial color="#1c1611" /></mesh>
      <Sofa position={[0, 0, -0.2]} width={1.05} color="#3d3430" />
      <Figure pose={p} look={LOOKS.unwind} face={{ blink: Math.max(blinkAt(f, 51), stretch * (1 - ramp(f, 70, 90)) * 0.9), smile: 0.2 + stretch * 0.5 }} />
      <Glow position={[0, 1.2, 2.85]} scale={[3, 2]} color="#a9c4ff" opacity={0.4} />
    </Stage>
  );
};

export const TogetherScene: React.FC = () => {
  const frame = useCurrentFrame();
  const S = scene('together');
  const v7 = lineIn('together', 'vo07');
  const seg = Math.floor(S.durationInFrames / 3);
  const X = 12; // cross-dissolve overlap
  const fade = (from: number, len: number) => ramp(frame, from, from + X) * (from + len >= S.durationInFrames ? 1 : 1 - ramp(frame, from + len - X, from + len));
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      <Sequence from={0} durationInFrames={seg + X} layout="none"><AbsoluteFill style={{ opacity: frame < X ? 1 : 1 - ramp(frame, seg, seg + X) }}><Couple len={seg + X} /></AbsoluteFill></Sequence>
      <Sequence from={seg} durationInFrames={seg + X} layout="none"><AbsoluteFill style={{ opacity: fade(seg, seg + X) }}><MotherDaughter len={seg + X} /></AbsoluteFill></Sequence>
      <Sequence from={seg * 2} durationInFrames={S.durationInFrames - seg * 2} layout="none"><AbsoluteFill style={{ opacity: fade(seg * 2, S.durationInFrames - seg * 2) }}><Unwind len={S.durationInFrames - seg * 2} /></AbsoluteFill></Sequence>
      <LightLeak at={seg - 16} dur={36} from="left" strength={0.6} />
      <LightLeak at={seg * 2 - 16} dur={36} from="right" strength={0.55} color="255,190,120" />
      <TitleReveal text="GOOD STORIES. BEAUTIFUL MOMENTS." from={Math.max(v7.from + 60, seg - 10)} hold={130} size={52} align="lower" weight={600} tracking={0.3} />
    </AbsoluteFill>
  );
};
