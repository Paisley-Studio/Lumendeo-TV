import {Audio} from '@remotion/media';
import {interpolate, Sequence, staticFile} from 'remotion';
import {timeline} from '../timeline';

const {voice, fps} = timeline;
/** Music steps back under every spoken line and breathes in the gaps. */
const duck = (f: number) =>
  Math.min(
    ...voice.map((v) => {
      const end = v.from + v.seconds * fps;
      return interpolate(f, [v.from - 6, v.from, end, end + 12], [1, 0.34, 0.34, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
    }),
  );

export const Sound: React.FC = () => (
  <>
    <Audio name="Score" src={staticFile('audio/music.wav')} volume={(f) => 0.62 * duck(f)} />
    <Audio name="Sound design" src={staticFile('audio/sfx.wav')} volume={(f) => 0.6 * (0.45 + 0.55 * duck(f))} />
    {voice.map((v) => (
      <Sequence key={v.id} name={`Voice ${v.id}`} from={v.from} layout="none">
        <Audio src={staticFile(`audio/vo/${v.id}.wav`)} volume={1.5} />
      </Sequence>
    ))}
  </>
);
