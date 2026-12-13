import { useThree } from '@react-three/fiber';
import { useLayoutEffect } from 'react';
import * as THREE from 'three';
import { useCurrentFrame } from 'remotion';
import { noise1, V3 } from '../math';

// Frame-driven camera: position, look-at target, lens, roll and a subtle deterministic hand-held drift.
export const CameraRig: React.FC<{ position: V3; target: V3; fov?: number; roll?: number; handheld?: number; seed?: number }> = ({ position, target, fov = 35, roll = 0, handheld = 0, seed = 1 }) => {
  const { camera } = useThree();
  const frame = useCurrentFrame();
  useLayoutEffect(() => {
    const t = frame / 30;
    const hx = noise1(t * 0.55, seed) * handheld, hy = noise1(t * 0.47, seed + 3) * handheld * 0.7, hr = noise1(t * 0.4, seed + 7) * handheld * 0.25;
    camera.position.set(position[0] + hx, position[1] + hy, position[2]);
    camera.up.set(0, 1, 0);
    camera.lookAt(new THREE.Vector3(target[0] + hx * 0.5, target[1] + hy * 0.5, target[2]));
    camera.rotateZ(roll + hr);
    const cam = camera as THREE.PerspectiveCamera;
    if (cam.fov !== fov) { cam.fov = fov; cam.updateProjectionMatrix(); }
  }, [camera, frame, position, target, fov, roll, handheld, seed]);
  return null;
};
