// QC a rendered MP4: stream info, frame count, loudness (EBU R128) and sampled frames for a contact sheet.
//   node scripts/qc-video.mjs out/lumendeo-tv-preview-1080p.mp4 [everySeconds]
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
const [file, every = '4'] = process.argv.slice(2);
const sh = process.platform === 'win32';
const run = (tool, args) => execFileSync('npx', ['remotion', tool, ...args], { shell: sh, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const runErr = (args) => { try { execFileSync('npx', ['remotion', 'ffmpeg', ...args], { shell: sh, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); return ''; } catch (e) { return String(e.stderr || ''); } };
console.log(run('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,codec_type,width,height,r_frame_rate,sample_rate,channels,bit_rate:format=duration,size', '-of', 'compact', file]).trim());
console.log('video frames:', run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-count_packets', '-show_entries', 'stream=nb_read_packets', '-of', 'csv=p=0', file]).trim());
const ln = (() => { try { return execFileSync('npx', ['remotion', 'ffmpeg', '-hide_banner', '-nostats', '-i', file, '-af', 'loudnorm=print_format=json', '-f', 'null', '-'], { shell: sh, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { return String(e.stderr || e.stdout || ''); } })();
const j = /\{[\s\S]*?\}/.exec(ln);
if (j) { const o = JSON.parse(j[0]); console.log(`loudness: ${o.input_i} LUFS integrated, true peak ${o.input_tp} dBTP, LRA ${o.input_lra} LU`); }
const dur = parseFloat(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]));
rmSync('out/qc/film', { recursive: true, force: true }); mkdirSync('out/qc/film', { recursive: true });
for (let t = 1, i = 0; t < dur; t += Number(every), i++) {
  const err = runErr(['-y', '-loglevel', 'error', '-ss', t.toFixed(2), '-i', file, '-frames:v', '1', '-vf', 'scale=640:-1', `out/qc/film/t${String(Math.round(t * 10)).padStart(5, '0')}.jpg`]);
  if (err) console.error(err);
}
console.log('frames written to out/qc/film');
