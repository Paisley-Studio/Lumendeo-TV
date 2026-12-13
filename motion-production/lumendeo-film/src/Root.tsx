import { Composition, Folder } from 'remotion';
import { TIMELINE, FPS, WIDTH, HEIGHT, scene } from './config/production';
import { LumenDeoFilm } from './LumenDeoFilm';
import { CharacterLab } from './lab/CharacterLab';
import { LogoCompare } from './lab/LogoCompare';
import { SceneLab } from './lab/SceneLab';

// One master composition, authored at 1920x1080 and rendered at --scale=2 for the 3840x2160 master
// (WebGL draws at the full 4K pixel ratio, so this is native 4K, not an upscale).
export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="LumenDeoFilm" component={LumenDeoFilm} durationInFrames={TIMELINE.totalFrames} fps={FPS} width={WIDTH} height={HEIGHT} />
    <Folder name="Lab">
      <Composition id="SceneLab" component={SceneLab} durationInFrames={scene('opening').durationInFrames} fps={FPS} width={WIDTH} height={HEIGHT} defaultProps={{ scene: 'opening' }} calculateMetadata={({ props }) => ({ durationInFrames: scene(props.scene as 'opening').durationInFrames })} />
      <Composition id="CharacterLab" component={CharacterLab} durationInFrames={120} fps={FPS} width={WIDTH} height={HEIGHT} defaultProps={{ shot: 'wide' as 'wide' | 'face' | 'profile' }} />
      <Composition id="LogoCompare" component={LogoCompare} durationInFrames={1} fps={FPS} width={WIDTH} height={HEIGHT} />
    </Folder>
  </>
);
