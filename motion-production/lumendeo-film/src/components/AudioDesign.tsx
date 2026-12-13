import { Audio } from '@remotion/media';
import React from 'react';
import { staticFile } from 'remotion';
import { MIX, TIMELINE } from '../config/production';

// Narration, score and sound design. The music ducks smoothly under every narration line.
const DUCK_ATTACK = 8, DUCK_RELEASE = 14;
const voiceLevel = (f: number) => {
  let v = 0;
  for (const l of TIMELINE.lines) {
    const a = l.from - DUCK_ATTACK, b = l.from + l.durationInFrames + DUCK_RELEASE;
    if (f < a || f > b) continue;
    const up = Math.min(1, (f - a) / DUCK_ATTACK), down = Math.min(1, (b - f) / DUCK_RELEASE);
    v = Math.max(v, Math.min(up, down));
  }
  return v;
};

export const AudioDesign: React.FC = () => (
  <>
    <Audio src={staticFile('audio/score.wav')} name="Score" volume={(f: number) => MIX.music + (MIX.musicUnderVoice - MIX.music) * voiceLevel(f)} />
    <Audio src={staticFile('audio/sfx.wav')} name="Sound design" volume={MIX.sfx} />
    {MIX.voiceEnabled && TIMELINE.lines.map((l) => <Audio key={l.id} name={`VO ${l.id}`} from={l.from} durationInFrames={l.durationInFrames + 6} src={staticFile(l.file)} volume={MIX.voice} />)}
  </>
);
