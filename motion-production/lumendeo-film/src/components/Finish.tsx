import {AbsoluteFill, interpolate, random, useCurrentFrame} from 'remotion';
import {cue, shots} from '../timeline';

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const start = (id: string) => shots.find((s) => s.shot === id)?.from ?? -999;
// Light carries the film between worlds: warm blooms on the big turns, small flares on the vignette cuts.
const blooms = [
  {at: cue('s2'), size: 13, max: 1, color: '255,190,110'},
  {at: cue('s4'), size: 10, max: 1, color: '255,225,190'},
  {at: cue('meet'), size: 9, max: 1, color: '255,240,215'},
  {at: start('5C'), size: 8, max: 0.8, color: '255,215,150'},
  ...['3B', '3C', '3D', '3E', '6B', '6C', '6D', '6E', '6F'].map((s) => ({at: start(s), size: 4, max: 0.34, color: '255,205,150'})),
];

/** Final grade: lens bloom transitions, a soft vignette and fine moving grain that unify the shots. */
export const Finish: React.FC = () => {
  const f = useCurrentFrame();
  const end = cue('logo');
  return (
    <AbsoluteFill style={{pointerEvents: 'none'}}>
      {blooms.map((b) => {
        const o = interpolate(f, [b.at - b.size, b.at, b.at + b.size * 1.6], [0, b.max, 0], clamp);
        return o > 0 ? <AbsoluteFill key={b.at} style={{mixBlendMode: 'screen', opacity: o, background: `radial-gradient(ellipse 120% 120% at ${40 + 20 * random(b.at)}% 45%, rgba(${b.color},1), rgba(${b.color},0.55) 60%, rgba(${b.color},0.2))`}} /> : null;
      })}
      <AbsoluteFill style={{background: 'radial-gradient(ellipse 80% 80% at 50% 48%, transparent 58%, rgba(0,4,12,0.5) 115%)', opacity: f < end ? 1 : 0}} />
      <svg width="100%" height="100%" style={{position: 'absolute', opacity: 0.075, mixBlendMode: 'overlay'}}>
        <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves={2} seed={f % 97} /><feColorMatrix type="saturate" values="0" /></filter>
        <rect width="100%" height="100%" filter="url(#grain)" />
      </svg>
    </AbsoluteFill>
  );
};
