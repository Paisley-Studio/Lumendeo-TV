// The official LumenDeo.TV lockup (public/img/logo-full.png), used as a 6x edge-reconstructed upscale
// (scripts/prepare-assets.py) so it stays crisp in the 4K master. A light sweep can travel across it.
import React from 'react';
import { AbsoluteFill, Img, staticFile } from 'remotion';

export const LOGO_W = 405, LOGO_H = 409;
const SRC = 'images/brand/logo-full-hd.png';

export const LogoLockup: React.FC<{ height: number; sweep?: number; glow?: number; opacity?: number; style?: React.CSSProperties }> = ({ height, sweep = -1, glow = 0.5, opacity = 1, style }) => {
  const width = (height * LOGO_W) / LOGO_H;
  const mask = `url(${staticFile(SRC)})`;
  const s = sweep * 140 - 20;
  return (
    <div style={{ position: 'relative', width, height, opacity, filter: `drop-shadow(0 0 ${24 * glow}px rgba(255,214,110,${0.5 * glow}))`, ...style }}>
      <Img src={staticFile(SRC)} style={{ width, height, display: 'block' }} />
      {sweep > -0.2 && sweep < 1.2 && (
        <AbsoluteFill style={{ background: `linear-gradient(105deg, rgba(255,255,255,0) ${s - 12}%, rgba(255,255,240,0.95) ${s}%, rgba(255,255,255,0) ${s + 12}%)`, maskImage: mask, WebkitMaskImage: mask, maskSize: '100% 100%', WebkitMaskSize: '100% 100%', mixBlendMode: 'screen' }} />
      )}
    </div>
  );
};
