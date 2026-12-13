// SCENE 1 — WHEN LIFE GETS HEAVY
// Darkness. A narrow beam of moonlight cuts through a rain-streaked window. A man sits alone, weighed down.
// Slow push and orbit; cut to a tight shot of bowed head and clasped hands; warm light of hope rises as he lifts his head.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { TitleReveal } from '../components/CinematicTypography';
import { Black } from '../components/FilmLook';
import { ramp, track, track3, V3 } from '../components/math';
import { Bokeh, Dust, GlassDrops, Glow, Rain, VolumetricBeam } from '../components/three/Atmosphere';
import { CameraRig } from '../components/three/CameraRig';
import { Key, Spot } from '../components/three/Lights';
import { Figure, Look } from '../components/three/Figure';
import { add, alive, blinkAt, HIP_SIT, mix, POSES, pose } from '../components/three/poses';
import { Chair, Curtain, Mug, NightWindow, PictureFrame, Room, TableLamp } from '../components/three/SetPieces';
import { Stage } from '../components/three/Stage';
import { cueIn, lineIn, scene } from '../config/production';

const MAN: Look = { skin: '#5a3826', shirt: '#33363d', pants: '#1c1f26', shoes: '#120e0b', hair: '#0c0907', hairStyle: 'cropped', build: 'm', shirtSheen: '#8a93a8' };
const WINDOW_POS: V3 = [-0.6, 1.55, -2.95];

export const OpeningScene: React.FC = () => {
  const frame = useCurrentFrame();
  const S = scene('opening');
  const beamOn = cueIn('opening', 'beamOn');
  const v1 = lineIn('opening', 'vo01'), v3 = lineIn('opening', 'vo03');
  const cutToClose = v3.from - 18;           // close shot lands just before "And sometimes..."
  const hope = ramp(frame, v3.from + v3.durationInFrames * 0.45, S.durationInFrames, 0, 1);
  const lift = ramp(frame, v3.from + v3.durationInFrames * 0.55, v3.from + v3.durationInFrames + 25, 0, 1);

  // Character: heavy, breathing slowly; the head rises toward the light as hope arrives.
  const joints = add(mix(POSES.sitHeavy, { ...POSES.sitHeavy, spine: [0.12, 0, 0], chest: [0.02, 0, 0], neck: [0.05, 0, 0], head: [-0.22, -0.35, 0] }, lift), alive(frame, 4, 1.4, 0.18));
  const man = pose({ x: 0.45, y: HIP_SIT, z: -2.35, ry: -Math.PI / 2 + 0.42 }, joints);

  // Camera
  const wide = frame < cutToClose;
  const cam = wide
    ? { p: track3(frame, [[0, [1.35, 1.3, 1.9]], [cutToClose, [0.95, 1.18, 0.55]]]), t: track3(frame, [[0, [-0.2, 1.35, -2.8]], [cutToClose, [-0.05, 1.12, -2.6]]]), fov: track(frame, [[0, 30], [cutToClose, 30]]) }
    : { p: track3(frame, [[cutToClose, [0.8, 1.0, -1.15]], [S.durationInFrames, [0.78, 1.08, -1.32]]]), t: track3(frame, [[cutToClose, [0.15, 1.02, -2.55]], [S.durationInFrames, [0.08, 1.12, -2.6]]]), fov: 30 };

  const beam = ramp(frame, beamOn, beamOn + 60, 0, 1);
  const roomReveal = ramp(frame, beamOn + 20, v1.from + 20, 0, 1);

  return (
    <AbsoluteFill style={{ background: '#000' }}>
      <Stage background="#010204" fog={{ color: '#05070c', near: 4, far: 14 }} exposure={0.95}>
        <CameraRig position={cam.p} target={cam.t} fov={cam.fov} handheld={wide ? 0.012 : 0.006} seed={2} />
        <Room size={[6, 3, 6]} wall="#2a2622" floor="#6d6d6d" opening={[WINDOW_POS[0], WINDOW_POS[1], 1.5, 1.9]} />
        <ambientLight intensity={0.03 + roomReveal * 0.02} color="#6b7fa8" />
        {/* Moonlight through the window: the dramatic side light */}
        <Key position={[-1.4, 3.4, -7]} target={[0.3, 0.5, -1.8]} intensity={beam * 2.6} color="#8eacf0" box={3} />
        <Spot position={[-0.6, 1.9, -3.4]} target={[0.4, 0.6, -1.6]} angle={0.42} penumbra={0.9} intensity={beam * 6} distance={7} color="#a7bff5" />
        {/* faint warm practical across the room */}
        <TableLamp position={[2.2, 0.75, -2.4]} intensity={0.35 * roomReveal} color="#ff9a4a" />
        <mesh position={[2.2, 0.37, -2.4]} castShadow receiveShadow><cylinderGeometry args={[0.25, 0.25, 0.74, 24]} /><meshStandardMaterial color="#1e1812" /></mesh>
        <Mug position={[2.05, 0.8, -2.3]} />
        {/* Hope: warm light rising from outside */}
        <pointLight position={[-0.6, 1.6, -2.4]} intensity={hope * 5} distance={6} decay={1.5} color="#ffb766" />
        {/* cool rim on the man from the window side, so his silhouette separates in the close shot */}
        <Spot position={[-0.4, 1.8, -3.3]} target={[0.45, 1.0, -2.35]} angle={0.35} penumbra={0.7} intensity={beam * 4 * (wide ? 0.6 : 1.4)} distance={4} color="#b9ccff" />
        <Glow position={[-0.6, 1.5, -3.2]} scale={[3.4 * (0.6 + hope), 2.4 * (0.6 + hope)]} color="#ffae5a" opacity={hope * 0.7} />

        <NightWindow position={WINDOW_POS} width={1.5} height={1.9}>
          <GlassDrops center={[0, 0, 0.03]} width={1.45} height={1.85} count={220} />
        </NightWindow>
        <Curtain position={[-1.65, 1.45, -2.9]} height={2.6} width={0.55} />
        <Curtain position={[0.45, 1.45, -2.9]} height={2.6} width={0.5} />
        {/* outside: rain and a soft city */}
        <Rain center={[-0.6, 1.5, -3.9]} size={[2.6, 3.4, 1.4]} count={950} opacity={0.26 * beam + 0.05} color="#b8cdf0" />
        <Bokeh center={[-0.6, 1.2, -8]} size={[7, 3, 3]} count={80} colors={['#ffcf8a', '#8fb5ff', '#ff9e5e', '#c8d8ff']} scale={[0.25, 0.8]} opacity={0.55} seed={4} />
        <mesh position={[-0.6, 1.0, -12]}><planeGeometry args={[30, 10]} /><meshBasicMaterial color="#13213d" /></mesh>
        <Glow position={[-0.6, 0.6, -10]} scale={[9, 4]} color="#3d5d9c" opacity={0.55} />
        <Glow position={[-1.4, 0.2, -9]} scale={[4, 2]} color="#c98a4a" opacity={0.25} />

        <VolumetricBeam position={[-0.6, 2.35, -3.1]} rotation={[-0.95, 0, -0.28]} length={4.6} radius={0.95} color="#9fb8ff" intensity={0.12 * beam} />
        <Dust center={[-0.2, 1.1, -2.1]} size={[1.6, 1.8, 1.6]} count={300} color="#cfdcff" opacity={0.45 * beam} pointSize={0.006} seed={7} drift={0.6} />

        <Chair position={[0.45, 0, -2.35]} rotation={-Math.PI / 2 + 0.42} color="#1f1812" />
        <Figure pose={man} look={MAN} face={{ blink: blinkAt(frame, 4) * 0.8 + 0.2 - lift * 0.15, smile: -0.35 + lift * 0.3, gazeY: -0.4 + lift * 0.6 }} />
        <PictureFrame position={[1.7, 1.7, -2.97]} size={[0.6, 0.8]} tone="#3b3229" />
      </Stage>
      <Black opacity={1 - ramp(frame, beamOn - 10, beamOn + 45, 0, 1) * 0.999} />
      <TitleReveal text="WHEN LIFE GETS HEAVY..." from={v1.from + 12} hold={110} size={58} align="lower" weight={500} tracking={0.42} />
    </AbsoluteFill>
  );
};
