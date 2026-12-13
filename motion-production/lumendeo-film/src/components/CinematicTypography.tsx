import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../config/production';
import { FONT } from './fonts';
import { clamp01, easeOut, ramp } from './math';

type Align = 'center' | 'lower' | 'upper' | 'left';
const place = (a: Align): React.CSSProperties =>
  a === 'center' ? { justifyContent: 'center', alignItems: 'center' }
  : a === 'lower' ? { justifyContent: 'flex-end', alignItems: 'center', paddingBottom: 150 }
  : a === 'upper' ? { justifyContent: 'flex-start', alignItems: 'center', paddingTop: 150 }
  : { justifyContent: 'center', alignItems: 'flex-start', paddingLeft: 160 };

// Letter-by-letter title: each glyph rises out of blur with tracking that settles, then a light sweep crosses it.
export const TitleReveal: React.FC<{ text: string; from: number; hold: number; size?: number; color?: string; align?: Align; weight?: number; tracking?: number; stagger?: number; sweep?: boolean; exitBlur?: boolean; style?: React.CSSProperties }> = ({ text, from, hold, size = 64, color = BRAND.ivory, align = 'center', weight = 600, tracking = 0.32, stagger = 1.6, sweep = true, exitBlur = true, style }) => {
  const frame = useCurrentFrame() - from;
  if (frame < -1 || frame > hold + 30) return null;
  const chars = [...text];
  const inDur = 22;
  const out = ramp(frame, hold, hold + 24, 0, 1);
  const trackNow = interpolate(clamp01(frame / (inDur + chars.length * stagger)), [0, 1], [tracking + 0.18, tracking], { easing: easeOut });
  const sweepX = interpolate(frame, [inDur * 0.6, inDur * 0.6 + 50], [-30, 130], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill style={{ ...place(align), pointerEvents: 'none' }}>
      <div style={{ position: 'relative', perspective: 900, opacity: 1 - out, filter: exitBlur ? `blur(${out * 10}px)` : undefined, translate: `0 ${-out * 14}px`, ...style }}>
        <div style={{ fontFamily: FONT, fontWeight: weight, fontSize: size, letterSpacing: `${trackNow}em`, color, whiteSpace: 'pre', textShadow: '0 0 30px rgba(0,0,0,0.6)', textAlign: 'center', marginRight: `-${trackNow}em` }}>
          {chars.map((c, i) => {
            const t = clamp01((frame - i * stagger) / inDur);
            const e = easeOut(t);
            return <span key={i} style={{ display: 'inline-block', opacity: e, filter: `blur(${(1 - e) * 12}px)`, translate: `0 ${(1 - e) * 26}px`, rotate: `x ${(1 - e) * 70}deg` }}>{c}</span>;
          })}
        </div>
        {sweep && (
          <div style={{ position: 'absolute', inset: 0, fontFamily: FONT, fontWeight: weight, fontSize: size, letterSpacing: `${trackNow}em`, whiteSpace: 'pre', textAlign: 'center', marginRight: `-${trackNow}em`, color: 'transparent', backgroundImage: `linear-gradient(100deg, transparent ${sweepX - 14}%, rgba(255,236,180,0.95) ${sweepX}%, transparent ${sweepX + 14}%)`, WebkitBackgroundClip: 'text', backgroundClip: 'text', mixBlendMode: 'screen' }}>{text}</div>
        )}
      </div>
    </AbsoluteFill>
  );
};

// Trailer word slam: huge word punches in from depth on the beat and burns out.
export const WordSlam: React.FC<{ word: string; at: number; dur?: number; size?: number; color?: string }> = ({ word, at, dur = 22, size = 210, color = BRAND.gold }) => {
  const frame = useCurrentFrame() - at;
  if (frame < -2 || frame > dur + 14) return null;
  const inT = clamp01((frame + 2) / 6);
  const out = clamp01((frame - dur) / 14);
  const scale = interpolate(inT, [0, 1], [1.9, 1], { easing: easeOut }) * (1 + frame * 0.0025);
  return (
    <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', pointerEvents: 'none' }}>
      <div style={{ fontFamily: FONT, fontWeight: 700, fontSize: size, letterSpacing: '0.16em', marginRight: '-0.16em', color, scale: `${scale}`, opacity: inT * (1 - out), filter: `blur(${(1 - inT) * 18 + out * 16}px) drop-shadow(0 0 40px rgba(255,190,90,0.55))`, textShadow: `0 0 ${60 * (1 - out)}px rgba(255,200,120,0.6)` }}>
        {word}
      </div>
    </AbsoluteFill>
  );
};

// Small supporting line (subtitle style)
export const Caption: React.FC<{ text: string; from: number; hold: number; size?: number; color?: string; top?: number; tracking?: number; weight?: number }> = ({ text, from, hold, size = 30, color = 'rgba(245,254,254,0.82)', top, tracking = 0.4, weight = 500 }) => {
  const f = useCurrentFrame() - from;
  if (f < 0 || f > hold + 20) return null;
  const a = ramp(f, 0, 20) * (1 - ramp(f, hold, hold + 20));
  return (
    <AbsoluteFill style={{ justifyContent: top === undefined ? 'center' : 'flex-start', alignItems: 'center', paddingTop: top }}>
      <div style={{ fontFamily: FONT, fontWeight: weight, fontSize: size, letterSpacing: `${tracking}em`, marginRight: `-${tracking}em`, color, opacity: a, translate: `0 ${(1 - a) * 10}px` }}>{text}</div>
    </AbsoluteFill>
  );
};
