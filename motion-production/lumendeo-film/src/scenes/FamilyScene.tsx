// SCENE 2 — MAKE YOUR WEEKENDS MEAN SOMETHING
// A warm family room. A daughter hops onto the sofa, a son walks in with popcorn and offers it; Dad takes a handful,
// Mum turns and smiles. The TV, showing a LumenDeo film, becomes the focal point as we move behind the family.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { TitleReveal } from '../components/CinematicTypography';
import { LightLeak } from '../components/LightSweep';
import { ramp, track, track3 } from '../components/math';
import { Bokeh, Dust } from '../components/three/Atmosphere';
import { CameraRig } from '../components/three/CameraRig';
import { Figure, Look } from '../components/three/Figure';
import { Key, Spot } from '../components/three/Lights';
import { add, alive, blinkAt, HIP_STAND, mix, POSES, pose, seq, walk } from '../components/three/poses';
import { CoffeeTable, Curtain, FloorLamp, PictureFrame, Plant, PopcornBowl, Room, Rug, Screen, Sofa, TableLamp } from '../components/three/SetPieces';
import { Stage } from '../components/three/Stage';
import { FEATURED, lineIn, scene } from '../config/production';

export const FAMILY_LOOKS = {
  dad: { skin: '#4e3020', shirt: '#2f4b6e', pants: '#2a2724', hair: '#0d0a08', hairStyle: 'short', build: 'm', shirtSheen: '#9fb4d4' } as Look,
  mum: { skin: '#6a4129', shirt: '#b5543a', pants: '#2c2a33', hair: '#120b08', hairStyle: 'braids', build: 'f', shirtSheen: '#ffc2a8' } as Look,
  son: { skin: '#5b3a26', shirt: '#d7a43c', pants: '#334055', hair: '#0e0a08', hairStyle: 'cropped', build: 'm', scale: 0.68, sleeves: 'short' } as Look,
  girl: { skin: '#6e452c', shirt: '#7c5cc4', pants: '#4a3f6e', hair: '#120c09', hairStyle: 'bun', build: 'f', scale: 0.58, dress: true } as Look,
};
const SOFA_Z = -2.3, SEAT_Y = 0.58, HIPZ = SOFA_Z + 0.08;

// Shared set so later scenes (finale cut-backs) can reuse it.
export const LivingRoom: React.FC<{ tv?: boolean; lamp?: number }> = ({ tv = true, lamp = 1 }) => (
  <>
    <Room size={[7.5, 3, 7]} wall="#6e5848" floor="#c9b49a" />
    <Rug position={[0, 0.005, -0.6]} size={[3.4, 2.4]} color="#6d4b3a" />
    <Sofa position={[0, 0, SOFA_Z]} width={2.7} color="#58606c" />
    <CoffeeTable position={[0.1, 0, -0.95]} />
    <FloorLamp position={[-1.85, 0, -2.6]} intensity={3.2 * lamp} castShadow />
    <TableLamp position={[2.1, 0.62, -2.6]} intensity={1.4 * lamp} />
    <mesh position={[2.1, 0.31, -2.6]} castShadow receiveShadow><boxGeometry args={[0.5, 0.62, 0.5]} /><meshStandardMaterial color="#3a2a1e" roughness={0.6} /></mesh>
    <Plant position={[-3.1, 0, -3.0]} scale={1.3} seed={3} />
    <Plant position={[3.0, 0, 1.2]} scale={1.1} seed={8} />
    <PictureFrame position={[-0.7, 1.85, -3.48]} size={[0.7, 0.5]} tone="#b08d5e" />
    <PictureFrame position={[0.35, 1.9, -3.48]} size={[0.45, 0.6]} tone="#7f9aa8" />
    <PictureFrame position={[1.15, 1.75, -3.48]} size={[0.4, 0.4]} tone="#c59a6a" />
    <Curtain position={[-3.7, 1.45, -1.2]} height={2.8} width={0.9} color="#6b4a3c" />
    {/* TV wall unit facing the sofa */}
    <mesh position={[0, 0.25, 2.25]} castShadow receiveShadow><boxGeometry args={[2.4, 0.5, 0.45]} /><meshStandardMaterial color="#2b2019" roughness={0.45} /></mesh>
    {tv && <Screen position={[0, 1.3, 2.35]} rotation={[0, Math.PI, 0]} width={2.15} image={FEATURED.image} lightIntensity={3.2} />}
    {/* window glow on the left wall, the last of the evening */}
    <mesh position={[-3.73, 1.6, -1.2]} rotation={[0, Math.PI / 2, 0]}><planeGeometry args={[1.4, 1.6]} /><meshBasicMaterial color="#3b2a4c" /></mesh>
  </>
);

export const FamilyScene: React.FC = () => {
  const frame = useCurrentFrame();
  const S = scene('family');
  const v6 = lineIn('family', 'vo06');
  const cutB = 200;

  // Mum and Dad on the sofa
  const dadJ = add(seq(frame, [[0, POSES.sit], [60, POSES.sitBack], [150, { ...POSES.sitBack, head: [0.1, -0.45, 0] }], [175, { ...POSES.sit, chest: [0.12, 0.3, 0], head: [0.25, 0.4, 0], lShoulder: [-1.0, -0.35, 0.15], lElbow: [-0.45, 0, 0] }], [200, { ...POSES.sit, chest: [0.05, 0.15, 0], head: [0.1, 0.2, 0], lShoulder: [-1.0, -0.3, 0.15], lElbow: [-0.6, 0, 0] }], [230, { ...POSES.sitBack, lShoulder: [-0.85, -0.25, 0.1], lElbow: [-1.95, -0.2, 0] }], [270, POSES.sitBack]]), alive(frame, 11));
  const dad = pose({ x: -0.72, y: SEAT_Y, z: HIPZ, ry: 0.12 }, dadJ);
  const mumJ = add(seq(frame, [[0, POSES.sit], [50, { ...POSES.sit, head: [0.05, -0.55, 0.05], chest: [0, -0.15, 0] }], [120, { ...POSES.sit, head: [0.1, 0.5, 0], chest: [0, 0.18, 0] }], [190, { ...POSES.sitBack, head: [0.12, 0.3, 0.06] }], [280, { ...POSES.sitBack, ...POSES.leanOnShoulder, head: [0.1, -0.35, -0.25] }]]), alive(frame, 12));
  const mum = pose({ x: -0.12, y: SEAT_Y, z: HIPZ, ry: -0.05 }, mumJ);

  // Daughter runs in and hops onto the sofa
  const hopT = ramp(frame, 18, 52, 0, 1);
  const girlX = track(frame, [[0, 1.9], [18, 1.2], [52, 0.5]]);
  const girlZ = track(frame, [[0, -0.6], [18, -1.0], [52, HIPZ]]);
  const girlY = frame < 18 ? HIP_STAND * 0.58 : frame < 52 ? (HIP_STAND * 0.58 * (1 - hopT) + SEAT_Y * hopT + Math.sin(hopT * Math.PI) * 0.35) : SEAT_Y;
  const girlRun = walk(frame * 0.45, 1.1);
  const girlJ = frame < 18 ? add(POSES.stand, girlRun.j) : frame < 52 ? mix(add(POSES.stand, { lHip: [-0.9, 0, 0.1], rHip: [-0.9, 0, -0.1], lKnee: [1.3, 0, 0], rKnee: [1.3, 0, 0], lShoulder: [-1.2, 0, 0.5], rShoulder: [-1.2, 0, -0.5] }), POSES.sit, ramp(frame, 38, 56)) : add(seq(frame, [[52, { ...POSES.sit, head: [-0.1, -0.4, 0], lShoulder: [-0.8, 0, 0.4], rShoulder: [-0.8, 0, -0.4] }], [90, POSES.sit], [200, { ...POSES.sit, head: [0, 0.3, 0] }]]), alive(frame, 13, 1.2, 0.35));
  const girl = pose({ x: girlX, y: girlY + (frame < 18 ? girlRun.bob : 0), z: girlZ, ry: track(frame, [[0, -2.3], [18, -2.6], [46, Math.PI * 0.1], [60, 0]]) }, girlJ);

  // Son walks in with the popcorn, offers it, then sits on the floor cushion by the table
  const walkEnd = 140;
  const sonX = track(frame, [[30, 3.2], [walkEnd, 0.0], [230, 0.0], [270, 0.95]]);
  const sonZ = track(frame, [[30, -0.2], [walkEnd, -1.45], [230, -1.45], [270, HIPZ]]);
  const sonWalking = frame >= 30 && frame < walkEnd;
  const w = walk((frame - 30) * 0.32, 0.8);
  const offer = ramp(frame, walkEnd - 10, walkEnd + 25);
  const sonSit = ramp(frame, 232, 272);
  const sonUpper = mix(POSES.carry, POSES.reachForward, offer * (1 - ramp(frame, 205, 225)));
  const sonJ = add(mix(add(mix(POSES.stand, sonUpper, 1), sonWalking ? { ...w.j, lShoulder: [0, 0, 0], rShoulder: [0, 0, 0], lElbow: [0, 0, 0], rElbow: [0, 0, 0] } : {}), POSES.sit, sonSit), alive(frame, 14, 1, 0.3));
  const sonY = (1 - sonSit) * (HIP_STAND * 0.68 + (sonWalking ? w.bob : 0)) + sonSit * SEAT_Y;
  const son = pose({ x: sonX, y: sonY, z: sonZ, ry: track(frame, [[30, -Math.PI / 2 - 0.25], [walkEnd - 20, -Math.PI / 2 - 0.4], [walkEnd + 10, Math.PI * 0.92], [228, Math.PI * 0.92], [250, 0.1]]) }, sonJ);
  const bowlOnTable = frame > 215;

  // Camera
  const A = frame < cutB;
  const cam = A
    ? { p: track3(frame, [[0, [2.3, 1.2, 1.35]], [cutB, [1.45, 1.12, 0.95]]]), t: track3(frame, [[0, [0.2, 0.85, -1.8]], [cutB, [-0.2, 0.85, -1.9]]]), fov: track(frame, [[0, 34], [cutB, 32]]) }
    : { p: track3(frame, [[cutB, [0.85, 1.08, -3.3]], [S.durationInFrames, [0.45, 1.05, -3.05]]]), t: track3(frame, [[cutB, [-0.15, 1.05, 2.3]], [S.durationInFrames, [0.0, 1.15, 2.3]]]), fov: track(frame, [[cutB, 40], [S.durationInFrames, 33]]) };

  const blink = (seed: number) => blinkAt(frame, seed);
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      <Stage background="#0b0705" fog={{ color: '#120c08', near: 6, far: 16 }} exposure={1.05}>
        <CameraRig position={cam.p} target={cam.t} fov={cam.fov} handheld={0.01} seed={5} />
        <ambientLight intensity={0.16} color="#ffdcb8" />
        <hemisphereLight args={['#ffd9b0', '#2a1c14', 0.25]} />
        <Key position={[-3, 4.5, 2]} target={[0, 0.6, -1.8]} intensity={0.55} color="#ffd2a0" box={4} />
        <LivingRoom />
        {/* the TV's glow keys the family's faces */}
        <Spot position={[0, 1.3, 2.0]} target={[-0.2, 0.95, -2.2]} angle={0.62} penumbra={1} intensity={9} distance={7} color="#ffd9b8" />
        <Figure pose={dad} look={FAMILY_LOOKS.dad} face={{ blink: blink(11), smile: 0.55 + ramp(frame, 150, 190) * 0.4 }} rightHand={null} />
        <Figure pose={mum} look={FAMILY_LOOKS.mum} face={{ blink: blink(12), smile: 0.7 }} />
        <Figure pose={girl} look={FAMILY_LOOKS.girl} face={{ blink: blink(13), smile: 0.9 }} />
        <Figure pose={son} look={FAMILY_LOOKS.son} face={{ blink: blink(14), smile: 0.8 }} rightHand={bowlOnTable ? null : <PopcornBowl position={[0.07, -0.02, 0.06]} scale={0.95} />} />
        {bowlOnTable && <PopcornBowl position={[0.0, 0.43, -0.95]} />}
        <Dust center={[0, 1.3, -0.5]} size={[5, 2.4, 4]} count={260} color="#ffd9a6" opacity={0.35} pointSize={0.008} seed={21} drift={0.4} />
        <Bokeh center={[0, 1.8, -3.3]} size={[6, 0.8, 0.2]} count={26} colors={['#ffcf7a', '#ffb05c']} scale={[0.05, 0.12]} opacity={0.9} seed={7} twinkle={0.3} />
      </Stage>
      <LightLeak at={cutB - 14} dur={34} from="right" strength={0.5} />
      <TitleReveal text="MAKE YOUR WEEKENDS MEAN MORE." from={v6.from + 8} hold={125} size={54} align="lower" weight={600} tracking={0.3} />
    </AbsoluteFill>
  );
};
