import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { Stage } from '../components/three/Stage';
import { CameraRig } from '../components/three/CameraRig';
import { Figure, Look } from '../components/three/Figure';
import { POSES, HIP_SIT, HIP_STAND, add, alive, blinkAt, pose } from '../components/three/poses';

const man: Look = { skin: '#6b4430', shirt: '#2b3442', pants: '#1d2230', hair: '#0f0b09', hairStyle: 'cropped', build: 'm' };
const woman: Look = { skin: '#8a5a3c', shirt: '#7a3b2e', pants: '#2a2a33', hair: '#120c0a', hairStyle: 'braids', build: 'f' };

// Development check for the character system (not part of the film).
export const CharacterLab: React.FC<{ shot: 'wide' | 'face' | 'profile' }> = ({ shot }) => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      <Stage background="#07090d">
        {shot === 'profile' ? <CameraRig position={[0.0, 1.66, 0.75]} target={[0, 1.64, 0]} fov={28} /> : shot === 'wide' ? <CameraRig position={[2.2, 1.4, 3.2]} target={[0, 0.9, 0]} fov={35} /> : <CameraRig position={[-0.95, 1.6, -0.2]} target={[-1.2, 1.57, -0.6]} fov={30} />}
        <ambientLight intensity={0.15} />
        <directionalLight position={[3, 4, 2]} intensity={2.4} color="#ffe0b8" castShadow shadow-mapSize={[2048, 2048]} />
        <directionalLight position={[-3, 2, -2]} intensity={1.8} color="#7fa6ff" />
        <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[20, 20]} /><meshStandardMaterial color="#1a1612" /></mesh>
        <mesh position={[0, 0.24, 0]} castShadow receiveShadow><boxGeometry args={[0.5, 0.48, 0.5]} /><meshStandardMaterial color="#3a2a20" /></mesh>
        {shot === 'profile' && <><mesh position={[0, 1.6, -2]}><planeGeometry args={[3, 2]} /><meshBasicMaterial color="#6f8fbf" /></mesh><Figure pose={pose({ x: 0, y: HIP_STAND, z: 0, ry: Math.PI / 2 }, add(POSES.stand, alive(frame, 3)))} look={man} face={{ blink: 0, smile: 0 }} /></>}
        {shot !== 'profile' && <Figure pose={pose({ x: 0, y: HIP_SIT, z: 0, ry: 0.3 }, add(POSES.sitHeavy, alive(frame, 1)))} look={man} face={{ blink: blinkAt(frame, 1), smile: -0.3 }} />}
        <Figure pose={pose({ x: -1.2, y: HIP_STAND, z: -0.6, ry: 0.6 }, add(POSES.stand, alive(frame, 2)))} look={woman} face={{ blink: blinkAt(frame, 2), smile: 0.6 }} />
      </Stage>
    </AbsoluteFill>
  );
};
