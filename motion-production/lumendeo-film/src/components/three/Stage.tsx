import { ThreeCanvas } from '@remotion/three';
import React from 'react';
import * as THREE from 'three';
import { useVideoConfig } from 'remotion';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';

RectAreaLightUniformsLib.init();

// A 3D shot. Renders at the device pixel ratio Remotion sets (--scale=2 gives a true 4K drawing buffer).
export const Stage: React.FC<{
  children: React.ReactNode;
  background?: string;
  fog?: { color: string; near: number; far: number } | { color: string; density: number };
  exposure?: number;
  shadows?: boolean;
  style?: React.CSSProperties;
}> = ({ children, background = '#000000', fog, exposure = 1, shadows = true, style }) => {
  const { width, height } = useVideoConfig();
  const dpr = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1;
  return (
    <ThreeCanvas
      width={width}
      height={height}
      dpr={dpr}
      shadows={shadows ? { type: THREE.PCFShadowMap } : false}
      gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: exposure, outputColorSpace: THREE.SRGBColorSpace, powerPreference: 'high-performance' }}
      camera={{ fov: 35, near: 0.05, far: 400, position: [0, 1.6, 5] }}
      style={style}
    >
      <color attach="background" args={[background]} />
      {fog && ('density' in fog ? <fogExp2 attach="fog" args={[fog.color, fog.density]} /> : <fog attach="fog" args={[fog.color, fog.near, fog.far]} />)}
      {children}
    </ThreeCanvas>
  );
};
