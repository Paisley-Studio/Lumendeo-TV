import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';

// Final picture finish: animated film grain (seeded per frame), vignette, anamorphic letterbox, warm bloom wash.
export const FilmGrain: React.FC<{ amount?: number }> = ({ amount = 0.09 }) => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', opacity: amount, mixBlendMode: 'overlay' }}>
      <svg width="100%" height="100%" preserveAspectRatio="none">
        <filter id={`grain${frame}`}>
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed={frame % 97} stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width="100%" height="100%" filter={`url(#grain${frame})`} />
      </svg>
    </AbsoluteFill>
  );
};

export const Vignette: React.FC<{ strength?: number }> = ({ strength = 0.75 }) => (
  <AbsoluteFill style={{ pointerEvents: 'none', background: `radial-gradient(ellipse at 50% 50%, rgba(0,0,0,0) 45%, rgba(0,0,0,${strength * 0.55}) 78%, rgba(0,0,0,${strength}) 100%)` }} />
);

// 2.39:1 bars; `open` 0 = scope bars, 1 = full 16:9.
export const Letterbox: React.FC<{ open: number }> = ({ open }) => {
  const bar = (1 - open) * ((1080 - 1920 / 2.39) / 2);
  if (bar <= 0.5) return null;
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: bar, background: '#000' }} />
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: bar, background: '#000' }} />
    </AbsoluteFill>
  );
};

// Fade to/from black
export const Black: React.FC<{ opacity: number }> = ({ opacity }) => (opacity <= 0 ? null : <AbsoluteFill style={{ background: '#000', opacity, pointerEvents: 'none' }} />);
