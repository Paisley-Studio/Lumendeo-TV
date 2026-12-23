import {Composition} from 'remotion';
import {Film} from './Film';
import {timeline} from './timeline';

export const Root: React.FC = () => (
  <Composition id="LumenDeoFilm" component={Film} width={1920} height={1080} fps={timeline.fps} durationInFrames={timeline.totalFrames} />
);
