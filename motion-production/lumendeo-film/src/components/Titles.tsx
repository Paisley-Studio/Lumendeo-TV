import {AbsoluteFill, Easing, Img, interpolate, Sequence, staticFile, useCurrentFrame} from 'remotion';
import {cue, said, shots, timeline} from '../timeline';
import {brand} from './fonts';

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;

/** "WAIT." slams over the frozen frame. */
const Wait: React.FC<{frames: number}> = ({frames}) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{justifyContent: 'center', alignItems: 'flex-start', paddingLeft: 120}}>
      <div
        style={{
          fontFamily: brand, fontWeight: 700, fontSize: 330, letterSpacing: '-0.03em', color: 'white', lineHeight: 1,
          scale: interpolate(f, [0, 4, 7, frames], [2.1, 0.96, 1, 1.03], clamp),
          opacity: interpolate(f, [0, 2, frames - 4, frames], [0, 1, 1, 0], clamp),
          filter: `blur(${interpolate(f, [0, 4], [22, 0], clamp)}px)`,
          textShadow: '0 12px 60px rgba(0,0,0,0.55)',
        }}
      >
        WAIT.
      </div>
    </AbsoluteFill>
  );
};

/** One word per epic shot, set small and wide like a film title so the picture stays the hero. */
const StoryWord: React.FC<{children: string; frames: number}> = ({children, frames}) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{justifyContent: 'flex-end', alignItems: 'center', paddingBottom: 110}}>
      <div
        style={{
          fontFamily: brand, fontWeight: 600, fontSize: 64, color: 'white', textTransform: 'uppercase',
          letterSpacing: interpolate(f, [0, frames], [0.42, 0.56], clamp) + 'em', marginRight: '-0.5em',
          opacity: interpolate(f, [2, 9, frames - 6, frames], [0, 1, 1, 0], clamp),
          filter: `blur(${interpolate(f, [2, 11], [10, 0], clamp)}px)`, textShadow: '0 4px 40px rgba(0,0,0,0.7)',
        }}
      >
        {children}
      </div>
    </AbsoluteFill>
  );
};

/** The closing card: official logo, a single sweep of light, the promise, the address. */
const EndCard: React.FC = () => {
  const f = useCurrentFrame();
  const at = (id: string) => said(id) - cue('logo');
  const line = at('16') + 42;
  const url = at('17');
  const logo = staticFile('img/logo.png');
  const sweep = interpolate(f, [10, 52], [-40, 140], {...clamp, easing: Easing.inOut(Easing.cubic)});
  const mask = `url(${logo}) center / contain no-repeat`;
  return (
    <AbsoluteFill style={{background: 'radial-gradient(ellipse 75% 85% at 50% 42%, #064170 0%, #01294A 42%, #001220 100%)', opacity: interpolate(f, [0, 10], [0, 1], clamp)}}>
      <AbsoluteFill style={{alignItems: 'center', justifyContent: 'center', scale: interpolate(f, [0, 260], [1, 1.035], clamp)}}>
        <div style={{position: 'relative', width: 560, height: 560, marginBottom: 34, translate: `0 ${interpolate(f, [line - 14, line + 10], [70, 0], {...clamp, easing: Easing.out(Easing.cubic)})}px`}}>
          <div style={{position: 'absolute', inset: -190, background: 'radial-gradient(circle, rgba(255,214,110,0.24), rgba(255,214,110,0) 62%)', opacity: interpolate(f, [4, 30], [0, 1], clamp)}} />
          <Img src={logo} style={{width: '100%', height: '100%', objectFit: 'contain', opacity: interpolate(f, [2, 16], [0, 1], clamp), scale: interpolate(f, [2, 26], [1.14, 1], {...clamp, easing: Easing.out(Easing.exp)}), filter: `brightness(${interpolate(f, [2, 24], [2.2, 1], clamp)})`}} />
          <div style={{position: 'absolute', inset: 0, mask, WebkitMask: mask, background: `linear-gradient(105deg, transparent ${sweep - 14}%, rgba(255,255,255,0.95) ${sweep}%, transparent ${sweep + 14}%)`}} />
        </div>
        <div style={{fontFamily: brand, fontWeight: 500, fontSize: 54, color: 'white', opacity: interpolate(f, [line, line + 14], [0, 1], clamp), translate: `0 ${interpolate(f, [line, line + 18], [22, 0], {...clamp, easing: Easing.out(Easing.cubic)})}px`}}>
          Your next great story starts here.
        </div>
        <div style={{marginTop: 34, fontFamily: brand, fontWeight: 700, fontSize: 76, color: '#01294A', background: '#FFD84A', padding: '10px 52px 16px', borderRadius: 999, opacity: interpolate(f, [url, url + 8], [0, 1], clamp), scale: interpolate(f, [url, url + 16], [0.86, 1], {...clamp, easing: Easing.out(Easing.back(1.7))})}}>
          lumendeo.tv
        </div>
      </AbsoluteFill>
      <AbsoluteFill style={{background: 'black', opacity: interpolate(f, [timeline.totalFrames - cue('logo') - 16, timeline.totalFrames - cue('logo') - 2], [0, 1], clamp)}} />
    </AbsoluteFill>
  );
};

const words: Record<string, string> = {'4A': 'Courage', '4B': 'Faith', '4C': 'Second chances', '4D': 'Redemption'};

export const Titles: React.FC = () => (
  <>
    <Sequence name="WAIT" from={timeline.freeze.from} durationInFrames={timeline.freeze.to - timeline.freeze.from}>
      <Wait frames={timeline.freeze.to - timeline.freeze.from} />
    </Sequence>
    {shots.filter((s) => words[s.shot]).map((s) => (
      <Sequence key={s.shot} name={words[s.shot]} from={s.from} durationInFrames={s.frames}>
        <StoryWord frames={s.frames}>{words[s.shot]}</StoryWord>
      </Sequence>
    ))}
    <Sequence name="End card" from={cue('logo')}>
      <EndCard />
    </Sequence>
  </>
);
