import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { clamp01 } from './math';

// A controlled band of warm light that crosses the frame and blooms; used to cut between scenes.
export const LightSweep: React.FC<{ at: number; dur?: number; angle?: number; color?: string; peak?: number }> = ({ at, dur = 26, angle = 105, color = '255,214,150', peak = 1 }) => {
  const f = useCurrentFrame() - at;
  if (f < -dur / 2 || f > dur / 2) return null;
  const t = clamp01((f + dur / 2) / dur);
  const x = interpolate(t, [0, 1], [-40, 140]);
  const bloom = Math.sin(t * Math.PI) * peak;
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', mixBlendMode: 'screen' }}>
      <AbsoluteFill style={{ background: `linear-gradient(${angle}deg, rgba(${color},0) ${x - 30}%, rgba(${color},${0.35 * bloom}) ${x - 12}%, rgba(255,250,235,${0.95 * bloom}) ${x}%, rgba(${color},${0.35 * bloom}) ${x + 12}%, rgba(${color},0) ${x + 30}%)` }} />
      <AbsoluteFill style={{ background: `rgba(${color},${0.55 * Math.pow(bloom, 3)})` }} />
    </AbsoluteFill>
  );
};

// Soft anamorphic light leak drifting across (warm accent between shots).
export const LightLeak: React.FC<{ at: number; dur?: number; color?: string; from?: 'left' | 'right'; strength?: number }> = ({ at, dur = 40, color = '255,150,60', from = 'left', strength = 0.7 }) => {
  const f = useCurrentFrame() - at;
  if (f < 0 || f > dur) return null;
  const t = f / dur, a = Math.sin(t * Math.PI) * strength;
  const cx = from === 'left' ? -10 + t * 80 : 110 - t * 80;
  return <AbsoluteFill style={{ pointerEvents: 'none', mixBlendMode: 'screen', background: `radial-gradient(ellipse 45% 70% at ${cx}% 50%, rgba(${color},${a}) 0%, rgba(${color},${a * 0.3}) 40%, rgba(${color},0) 75%)` }} />;
};
