// Golden particles that drift as dust, then swirl in and settle into the official logo's shape.
// Drawn on a canvas at device pixel ratio (sharp in 4K), fully deterministic per frame.
import React, { useLayoutEffect, useMemo, useRef } from 'react';
import { useCurrentFrame, useVideoConfig } from 'remotion';
import logoPoints from '../data/logo-points.json';
import { clamp01, mulberry } from './math';

type P = { sx: number; sy: number; sz: number; tx: number; ty: number; delay: number; dur: number; spin: number; size: number; tw: number };

export const LogoParticles: React.FC<{
  formStart: number; formEnd: number; fadeOut: number;   // frames: begin converging, all settled, particles gone
  cx: number; cy: number; height: number;               // where the logo will sit (px, 1080p space)
  intro?: number;                                        // dust fade-in start frame
}> = ({ formStart, formEnd, fadeOut, cx, cy, height, intro = 0 }) => {
  const frame = useCurrentFrame();
  const { width: W, height: H } = useVideoConfig();
  const ref = useRef<HTMLCanvasElement>(null);
  const dpr = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1;
  const parts = useMemo<P[]>(() => {
    const r = mulberry(777);
    const s = height / 2 * (409 / 409); // points normalised by the long side (height ~ width)
    return (logoPoints.points as [number, number][]).map(([nx, ny]) => {
      const a = r() * Math.PI * 2, rad = 380 + r() * 900;
      return { sx: Math.cos(a) * rad * 1.6, sy: Math.sin(a) * rad * 0.8, sz: 0.4 + r() * 1.8, tx: cx + nx * s, ty: cy - ny * s, delay: r() * 0.45 + (1 - (ny + 1) / 2) * 0.12, dur: 0.45 + r() * 0.2, spin: (r() - 0.5) * 2.4, size: 0.8 + r() * 1.5, tw: r() * 6.28 };
    });
  }, [cx, cy, height]);
  useLayoutEffect(() => {
    const cv = ref.current; if (!cv) return;
    const g = cv.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    g.globalCompositeOperation = 'lighter';
    const T = clamp01((frame - formStart) / (formEnd - formStart));
    const alive = 1 - clamp01((frame - fadeOut + 20) / 20);
    const inA = clamp01((frame - intro) / 30);
    const t = frame / 30;
    for (const p of parts) {
      const local = clamp01((T - p.delay) / p.dur);
      const e = 1 - Math.pow(1 - local, 3);
      const swirl = (1 - e) * p.spin;
      const drift = (1 - e);
      const fx = W / 2 + p.sx * Math.cos(swirl) - p.sy * Math.sin(swirl) + Math.sin(t * 0.4 + p.tw) * 30 * drift;
      const fy = H / 2 + p.sx * Math.sin(swirl) * 0.5 + p.sy * Math.cos(swirl) + t * -12 * drift;
      const x = fx + (p.tx - fx) * e, y = fy + (p.ty - fy) * e;
      const twinkle = 0.65 + 0.35 * Math.sin(t * 3 + p.tw);
      const a = inA * alive * (0.35 + 0.65 * e) * twinkle;
      if (a <= 0.01) continue;
      const r0 = p.size * (1 + (1 - e) * p.sz * 1.4);
      g.fillStyle = `rgba(255,196,90,${a * 0.18})`; g.beginPath(); g.arc(x, y, r0 * 3.2, 0, 6.283); g.fill();
      g.fillStyle = `rgba(255,236,160,${a})`; g.beginPath(); g.arc(x, y, r0, 0, 6.283); g.fill();
    }
  }, [frame, parts, W, H, dpr, formStart, formEnd, fadeOut, intro]);
  return <canvas ref={ref} width={W * dpr} height={H * dpr} style={{ position: 'absolute', inset: 0, width: W, height: H, pointerEvents: 'none' }} />;
};
