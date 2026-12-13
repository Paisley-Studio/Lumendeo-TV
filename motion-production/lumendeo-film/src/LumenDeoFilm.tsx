// LUMENDEO TV — "Give your moments meaning." The full film.
// Scene lengths and every cue come from src/data/timeline.json (built from the measured narration).
import React from 'react';
import { AbsoluteFill, Sequence, useCurrentFrame } from 'remotion';
import { AudioDesign } from './components/AudioDesign';
import { FilmGrain, Letterbox, Vignette } from './components/FilmLook';
import './components/fonts';
import { LightLeak, LightSweep } from './components/LightSweep';
import { ramp } from './components/math';
import { scene, TIMELINE } from './config/production';
import { BrandRevealScene } from './scenes/BrandRevealScene';
import { FamilyScene } from './scenes/FamilyScene';
import { FinaleScene } from './scenes/FinaleScene';
import { OpeningScene } from './scenes/OpeningScene';
import { StoryMontage } from './scenes/StoryMontage';
import { TogetherScene } from './scenes/TogetherScene';

// Scope bars through the story; they open to full frame as the LumenDeo screen ignites.
const Bars: React.FC = () => {
  const frame = useCurrentFrame();
  const open = TIMELINE.cues.screenOn;
  return <Letterbox open={ramp(frame, open - 6, open + 40)} />;
};

export const LumenDeoFilm: React.FC = () => {
  const s = (id: Parameters<typeof scene>[0]) => scene(id);
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      <Sequence name="1 · When life gets heavy" from={s('opening').from} durationInFrames={s('opening').durationInFrames}><OpeningScene /></Sequence>
      <Sequence name="2 · Make your weekends mean something" from={s('family').from} durationInFrames={s('family').durationInFrames}><FamilyScene /></Sequence>
      <Sequence name="3 · The moments that matter" from={s('together').from} durationInFrames={s('together').durationInFrames}><TogetherScene /></Sequence>
      <Sequence name="4 · The power of an impactful story" from={s('montage').from} durationInFrames={s('montage').durationInFrames}><StoryMontage /></Sequence>
      <Sequence name="5 · Meet LumenDeo TV" from={s('brand').from} durationInFrames={s('brand').durationInFrames}><BrandRevealScene /></Sequence>
      <Sequence name="6 · The final experience" from={s('finale').from} durationInFrames={s('finale').durationInFrames}><FinaleScene /></Sequence>

      {/* transitions between scenes */}
      <LightSweep at={TIMELINE.cues.lightSweep} dur={30} />
      <LightLeak at={s('together').from - 14} dur={30} from="left" strength={0.55} />

      <Bars />
      <Vignette strength={0.55} />
      <FilmGrain amount={0.07} />
      <AudioDesign />
    </AbsoluteFill>
  );
};
