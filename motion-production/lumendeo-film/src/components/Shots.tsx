import {Video} from '@remotion/media';
import {AbsoluteFill, Freeze, interpolate, Sequence, staticFile, useCurrentFrame} from 'remotion';
import {shots, timeline, type Shot} from '../timeline';

/** One Blender shot. The opening freeze is done here so "WAIT" can land on any frame. */
const Clip: React.FC<{shot: Shot}> = ({shot}) => {
  const frame = useCurrentFrame();
  const video = <Video src={staticFile(`shots/${shot.shot}.mp4`)} muted style={{width: '100%', height: '100%', objectFit: 'cover'}} />;
  if (shot.shot !== '1C') return video;
  const a = timeline.freeze.from - shot.from;
  const b = timeline.freeze.to - shot.from;
  const held = Math.min(Math.max(frame - a, 0), b - a);
  const frozen = frame >= a && frame < b;
  return (
    <AbsoluteFill
      style={{
        scale: interpolate(frame, [a, a + 5, b, b + 10], [1, 1.09, 1.12, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'}),
        filter: frozen ? 'grayscale(0.85) contrast(1.18) brightness(0.8)' : undefined,
      }}
    >
      <Freeze frame={frame - held}>{video}</Freeze>
    </AbsoluteFill>
  );
};

export const Shots: React.FC = () => (
  <>
    {shots.map((s) => (
      <Sequence key={s.shot + s.from} name={`Shot ${s.shot}`} from={s.from} durationInFrames={s.frames} premountFor={30}>
        <Clip shot={s} />
      </Sequence>
    ))}
  </>
);
