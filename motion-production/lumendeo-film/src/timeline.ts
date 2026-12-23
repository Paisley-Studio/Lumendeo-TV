import data from './data/timeline.json';

export type Shot = {shot: string; scene: number; from: number; frames: number; in: number};
export const timeline = data;
export const shots: Shot[] = data.shots;
const words = data.cues.words as unknown as Record<string, [number, number]>;
/** Frame at which a voice line starts (or ends). */
export const said = (id: string, end = false) => Math.round(words[id][end ? 1 : 0] * data.fps);
export const cue = (name: 'wait' | 'warm' | 's2' | 's3' | 's4' | 'dark' | 's5' | 'meet' | 's6' | 'thin' | 'logo') => Math.round(data.cues[name] * data.fps);
