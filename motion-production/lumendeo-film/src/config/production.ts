// Single source of production settings. Timing comes from src/data/timeline.json (scripts/build-timeline.mjs),
// which is generated from the measured narration, so picture, music and voice always line up.
import timelineJson from '../data/timeline.json';

export type SceneId = 'opening' | 'family' | 'together' | 'montage' | 'brand' | 'finale';
export type Timeline = {
  fps: number;
  totalFrames: number;
  seconds: number;
  scenes: { id: SceneId; title: string; from: number; durationInFrames: number }[];
  lines: { id: string; scene: SceneId; text: string; file: string; from: number; durationInFrames: number }[];
  cues: Record<string, number>;
};
export const TIMELINE = timelineJson as Timeline;
export const FPS = TIMELINE.fps;

// The film is composed on a 1920x1080 canvas. The 4K master renders the same composition at --scale=2
// (3840x2160), so every pixel value below is in 1080p units and WebGL renders at full 4K resolution.
export const WIDTH = 1920;
export const HEIGHT = 1080;

export const scene = (id: SceneId) => {
  const s = TIMELINE.scenes.find((x) => x.id === id);
  if (!s) throw new Error(`Unknown scene ${id}`);
  return s;
};
// Cue as a frame relative to a scene's start.
export const cueIn = (id: SceneId, cue: string) => {
  const c = TIMELINE.cues[cue];
  if (c === undefined) throw new Error(`Unknown cue ${cue}`);
  return c - scene(id).from;
};
export const lineIn = (id: SceneId, line: string) => {
  const l = TIMELINE.lines.find((x) => x.id === line);
  if (!l) throw new Error(`Unknown line ${line}`);
  return { from: l.from - scene(id).from, durationInFrames: l.durationInFrames };
};

// Brand identity, taken from the LumenDeo site (public/css/tokens.css) and the official logo.
export const BRAND = {
  gold: '#F2EC72',          // official logo gold
  goldDeep: '#C9A227',
  amber: '#FF7A0F',         // site accent ("--light")
  navy: '#01294A',          // site feature colour
  navyDeep: '#001A2E',      // site player background
  navyDark: '#012C4C',      // site dark-theme background
  ivory: '#F5FEFE',         // site text on dark
  black: '#030508',
  font: 'Quicksand',        // the site's only typeface
  url: 'lumendeo.tv',
  name: 'LumenDeo.TV',
  strap: 'Christian Faith, Scriptures, Saints and More',
} as const;

// Audio mix (linear gains). Music ducks under the narrator; see components/AudioDesign.tsx.
export const MIX = {
  voice: 1.0,
  music: 0.62,
  musicUnderVoice: 0.34,
  sfx: 0.7,
  voiceEnabled: true,
} as const;

// Film catalogue shown in the brand reveal: the titles in the LumenDeo catalogue artwork supplied with the site.
// Replace or extend by adding images to public/images/posters and editing this list (see README).
export const FILMS = [
  { title: 'War Room', image: 'images/posters/war-room.jpg', meta: '2015 · Drama' },
  { title: 'Heaven Is for Real', image: 'images/posters/heaven-is-for-real.jpg', meta: '2014 · Drama' },
  { title: 'Inside the Vatican', image: 'images/posters/inside-the-vatican.jpg', meta: '2019 · Documentary' },
  { title: 'Saints of Africa', image: 'images/posters/saints-of-africa.jpg', meta: '2021 · Documentary' },
] as const;
export const FEATURED = FILMS[0];
