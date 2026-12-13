// SCENE 6 — THE FINAL EXPERIENCE
// Quick, choreographed cuts back through the film; the reunion embrace at the musical peak; the camera pulls back
// into darkness; golden particles form the official logo; end card with taglines and lumendeo.tv.
import React from 'react';
import { AbsoluteFill, Sequence, useCurrentFrame } from 'remotion';
import { FONT } from '../components/fonts';
import { LogoLockup } from '../components/Logo';
import { clamp01, easeOut, ramp, track } from '../components/math';
import { LogoParticles } from '../components/ParticleSystem';
import { BRAND, cueIn, lineIn, scene } from '../config/production';
import { BrandRevealScene } from './BrandRevealScene';
import { FamilyScene } from './FamilyScene';
import { Mountains, Reunion, Shaft } from './StoryMontage';
import { Couple, Unwind } from './TogetherScene';

// Show `children` (a scene with its own timeline) between `at` and `at + len`, starting from its frame `src`.
const Cut: React.FC<{ at: number; len: number; src: number; children: React.ReactNode; punch?: boolean }> = ({ at, len, src, children, punch = true }) => {
  const frame = useCurrentFrame();
  const f = frame - at;
  const scale = punch ? 1.06 - 0.06 * easeOut(clamp01(f / 14)) : 1;
  return (
    <Sequence from={at} durationInFrames={len} layout="none">
      <AbsoluteFill style={{ scale: `${scale}` }}>
        <Sequence from={-src} layout="none">{children}</Sequence>
      </AbsoluteFill>
    </Sequence>
  );
};

const Line: React.FC<{ text: string; at: number; y: number; size: number; color?: string; tracking?: number; weight?: number }> = ({ text, at, y, size, color = BRAND.ivory, tracking = 0.34, weight = 600 }) => {
  const f = useCurrentFrame() - at;
  if (f < 0) return null;
  const a = easeOut(clamp01(f / 24));
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: y, textAlign: 'center', fontFamily: FONT, fontWeight: weight, fontSize: size, letterSpacing: `${tracking + (1 - a) * 0.25}em`, color, opacity: a, filter: `blur(${(1 - a) * 8}px)`, textShadow: '0 0 24px rgba(0,0,0,0.7)' }}>
      <span style={{ marginRight: `-${tracking}em` }}>{text}</span>
    </div>
  );
};

export const FinaleScene: React.FC = () => {
  const frame = useCurrentFrame();
  const S = scene('finale');
  const c = (k: string) => cueIn('finale', k);
  const v18 = lineIn('finale', 'vo18');
  const peak = c('peak'), pull = c('pullBack'), land = c('logoLand'), end = c('endCard'), url = c('url');
  const cuts = [0, 34, 66, 98, 130, 160, 192, peak];
  const flash = cuts.slice(1).reduce((m, at) => Math.max(m, 1 - Math.abs(frame - at) / 3), 0);

  // Pull back: the last image recedes into the dark.
  const recede = ramp(frame, pull - 6, pull + 34);
  // Logo: particles converge, the crisp official logo lands, then rises to make room for the end card.
  const logoIn = ramp(frame, land - 4, land + 26);
  const rise = ramp(frame, end, end + 36);
  const logoH = track(frame, [[land, 520], [end, 540], [end + 36, 400]]);
  const logoCy = track(frame, [[end, 520], [end + 36, 350]]);
  const sweep = (frame - (land + 8)) / 34;
  const bg = ramp(frame, pull, pull + 40);
  const urlA = easeOut(clamp01((frame - url) / 26));
  const out = ramp(frame, S.durationInFrames - 14, S.durationInFrames - 1);

  return (
    <AbsoluteFill style={{ background: '#000' }}>
      <Cut at={cuts[0]} len={34} src={70}><Shaft len={125} /></Cut>
      <Cut at={cuts[1]} len={32} src={28}><FamilyScene /></Cut>
      <Cut at={cuts[2]} len={32} src={45}><Couple len={110} /></Cut>
      <Cut at={cuts[3]} len={32} src={8}><Mountains len={180} /></Cut>
      <Cut at={cuts[4]} len={30} src={300}><BrandRevealScene /></Cut>
      <Cut at={cuts[5]} len={32} src={44}><Unwind len={100} /></Cut>
      <Cut at={cuts[6]} len={28} src={445}><BrandRevealScene /></Cut>
      <Sequence from={peak} durationInFrames={pull + 40 - peak} layout="none">
        <AbsoluteFill style={{ scale: `${1 - recede * 0.55}`, opacity: 1 - recede, borderRadius: recede * 40, overflow: 'hidden', filter: `blur(${recede * 6}px)` }}>
          <Sequence from={-52} layout="none"><Reunion len={95} /></Sequence>
        </AbsoluteFill>
      </Sequence>
      <AbsoluteFill style={{ background: '#fff2d6', opacity: flash * 0.55, mixBlendMode: 'screen', pointerEvents: 'none' }} />

      {/* end card world: deep navy-black with a soft gold light behind the logo */}
      <AbsoluteFill style={{ opacity: bg, background: `radial-gradient(ellipse 60% 55% at 50% ${(logoCy / 1080) * 100}%, rgba(1,41,74,0.95) 0%, rgba(0,26,46,0.9) 35%, #000 80%)` }} />
      <AbsoluteFill style={{ opacity: bg * 0.8, background: `radial-gradient(ellipse 22% 30% at 50% ${(logoCy / 1080) * 100}%, rgba(255,190,90,${0.22 + logoIn * 0.12}) 0%, rgba(255,190,90,0) 100%)`, mixBlendMode: 'screen' }} />
      <AbsoluteFill style={{ opacity: bg * 0.5, background: 'linear-gradient(180deg, rgba(255,200,110,0.16) 0%, rgba(255,200,110,0) 45%)', maskImage: 'linear-gradient(90deg, transparent 30%, black 50%, transparent 70%)', WebkitMaskImage: 'linear-gradient(90deg, transparent 30%, black 50%, transparent 70%)' }} />

      <LogoParticles formStart={c('logoForm') - 30} formEnd={land + 10} fadeOut={land + 34} cx={960} cy={520} height={520} intro={pull - 30} />
      {logoIn > 0 && (
        <AbsoluteFill style={{ justifyContent: 'flex-start', alignItems: 'center' }}>
          <div style={{ position: 'absolute', top: logoCy - logoH / 2, opacity: logoIn, scale: `${1.04 - 0.04 * logoIn}` }}>
            <LogoLockup height={logoH} sweep={sweep} glow={0.5 + (1 - rise) * 0.4} />
          </div>
        </AbsoluteFill>
      )}
      <Line text="STORIES THAT MOVE YOU." at={v18.from + 4} y={612} size={46} weight={700} tracking={0.3} />
      <Line text="FAITH THAT INSPIRES." at={v18.from + Math.round(v18.durationInFrames * 0.36)} y={680} size={46} weight={700} tracking={0.3} color={BRAND.gold} />
      {/* lumendeo.tv: large, gold underline drawing on */}
      <div style={{ position: 'absolute', left: 0, right: 0, top: 800, textAlign: 'center', opacity: urlA, translate: `0 ${(1 - urlA) * 16}px` }}>
        <div style={{ display: 'inline-block', fontFamily: FONT, fontWeight: 700, fontSize: 78, letterSpacing: '0.06em', color: BRAND.ivory, textShadow: '0 0 30px rgba(255,200,110,0.35)' }}>
          {BRAND.url}
          <div style={{ height: 4, marginTop: 10, borderRadius: 2, background: `linear-gradient(90deg, rgba(255,122,15,0), ${BRAND.amber}, ${BRAND.gold}, rgba(242,236,114,0))`, width: `${easeOut(clamp01((frame - url - 8) / 30)) * 100}%`, marginLeft: 'auto', marginRight: 'auto' }} />
        </div>
      </div>
      <AbsoluteFill style={{ background: '#000', opacity: out }} />
    </AbsoluteFill>
  );
};
