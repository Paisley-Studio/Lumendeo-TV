import React, { useMemo } from 'react';
import * as THREE from 'three';
import { V3 } from '../math';

// Spot light with an aim point that lives in the scene graph (three.js needs the target in the scene).
export const Spot: React.FC<{ position: V3; target: V3; color?: string; intensity: number; angle?: number; penumbra?: number; distance?: number; decay?: number; castShadow?: boolean; shadowSize?: number }> = ({ position, target, color = '#ffffff', intensity, angle = 0.5, penumbra = 0.8, distance = 0, decay = 1.6, castShadow = false, shadowSize = 1024 }) => {
  const t = useMemo(() => new THREE.Object3D(), []);
  return (
    <>
      <primitive object={t} position={target} />
      <spotLight position={position} target={t} color={color} intensity={intensity} angle={angle} penumbra={penumbra} distance={distance} decay={decay} castShadow={castShadow} shadow-mapSize={[shadowSize, shadowSize]} shadow-bias={-0.0005} />
    </>
  );
};

// Directional key with an aim point and a shadow box sized to the set.
export const Key: React.FC<{ position: V3; target?: V3; color?: string; intensity: number; castShadow?: boolean; box?: number; shadowSize?: number }> = ({ position, target = [0, 0, 0], color = '#ffffff', intensity, castShadow = true, box = 4, shadowSize = 2048 }) => {
  const t = useMemo(() => new THREE.Object3D(), []);
  return (
    <>
      <primitive object={t} position={target} />
      <directionalLight position={position} target={t} color={color} intensity={intensity} castShadow={castShadow} shadow-mapSize={[shadowSize, shadowSize]} shadow-camera-left={-box} shadow-camera-right={box} shadow-camera-top={box} shadow-camera-bottom={-box} shadow-camera-near={0.5} shadow-camera-far={40} shadow-bias={-0.0004} shadow-normalBias={0.02} />
    </>
  );
};
