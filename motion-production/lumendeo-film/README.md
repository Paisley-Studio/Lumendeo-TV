# LumenDeo TV: "Give your moments meaning"

A cinematic commercial for LumenDeo TV, built entirely in code with Remotion, React Three Fiber and Three.js, plus an original score synthesised in Node.
This folder is independent of the LumenDeo website: it only uses copies of approved brand assets and needs no credentials.

- **Length:** about 100 s. The scene lengths follow the measured narration (see *Timing*).
- **Picture:** 1920×1080 preview, or the 3840×2160 master (rendered natively at `--scale=2`). 30 fps, H.264, AAC 320 kb/s.
- **Scenes:** 1 When life gets heavy · 2 Make your weekends mean something · 3 The moments that matter · 4 The power of an impactful story · 5 Meet LumenDeo TV · 6 The final experience.

## What's inside

```
src/
  LumenDeoFilm.tsx        the film: scenes on the timeline, transitions, letterbox, grain, audio
  Root.tsx                compositions (LumenDeoFilm + development "Lab" comps)
  config/production.ts    brand colours, font, mix levels, film catalogue, timing helpers
  data/timeline.json      generated: scene lengths, narration placement, music and picture cues
  scenes/                 Opening, Family, Together, StoryMontage, BrandReveal, Finale
  components/
    three/                Figure (procedural 3D humans), poses, SetPieces, Landscape, Atmosphere, Lights, CameraRig, Stage
    CinematicTypography   letter-by-letter reveals, light sweeps, word slams
    ParticleSystem        gold particles that form the official logo
    Logo, FilmLook, LightSweep, AudioDesign
public/
  audio/vo/*.wav          narration, one file per line (currently a SCRATCH voice, see below)
  audio/score.wav         original score (generated)
  audio/sfx.wav           sound design: rain, risers, impacts, whooshes, shimmer (generated)
  images/brand, images/posters, fonts/quicksand.woff2
scripts/
  build-timeline.mjs      measures narration and writes src/data/timeline.json
  compose-score.mjs       synthesises score.wav and sfx.wav on the timeline's cues
  make-scratch-vo.ps1     scratch narration with the Windows voice (placeholder only)
  process-scratch-vo.mjs  deepens, EQs and levels the scratch narration
  prepare-assets.py       copies approved assets from the site, builds the 4K logo and particle targets
  validate.mjs            checks assets, timing, and that no secrets are in this folder
voiceover/script.json     the narration script (source of truth)
```

## Run it locally

Requires Node 20.19+ (22 LTS recommended). Python 3 with Pillow and NumPy is only needed to re-run `npm run assets`.

```bash
cd motion-production/lumendeo-film
npm ci
npm run dev              # Remotion Studio: preview and scrub the film in the browser
npm run validate         # types, assets, timing, secret scan, compositions
npm run render:preview   # out/lumendeo-tv-preview-1080p.mp4
npm run render:4k        # out/lumendeo-tv-master-4k.mp4 (3840x2160)
```

`npm run render` is an alias of `render:preview`. `npm run build` bundles the Studio as a static site.
Rendering uses the GPU through ANGLE by default. On a machine without a GPU, set `REMOTION_GL=swangle` (slower).

## Render on GitHub Actions and download the MP4

The workflow is `.github/workflows/render-lumendeo.yml` at the repository root. It only runs after the project is committed and pushed.

1. On GitHub, open **Actions**, choose **Render LumenDeo film**, then **Run workflow**.
2. Pick **quality**:
   - `preview`: 1080p in a single job (usually under an hour).
   - `master`: 4K, split across parallel jobs (`chunks`, default 8). The chunks are joined losslessly and the soundtrack is muxed in once.
3. Optionally set **output_name**.
4. When the run finishes, open it and download the MP4 from **Artifacts** at the bottom of the summary page: `<name>-1080p` or `<name>-4k-master`. Artifacts arrive as zip files.

Why chunks for 4K: GitHub's hosted runners have no GPU, so WebGL is rendered in software, and 3,000 4K frames would exceed one job's time limit. Each chunk renders only its own frame range, with no audio. The join job concatenates them without re-encoding, renders the audio once, and muxes the two. Then it checks that the frame count matches the timeline.

Security: the workflow checks out only this folder, uses a read-only token and no secrets, and uploads only the MP4.

## Timing

Scene lengths come from the narration. `scripts/build-timeline.mjs` measures each `public/audio/vo/<id>.(wav|mp3)` and lays out the scenes. It applies each line's pause from `voiceover/script.json`, plus per-scene lead-in, tail and minimum length. It writes `src/data/timeline.json`. Every picture cue (word slams, logo landing, URL) and every music cue (impacts, risers, the brand signature) is derived from that file, so a new recording keeps everything in sync.

## Replace the voiceover (required before release)

The narration in `public/audio/vo/` is a **scratch track** made with the Windows built-in voice, pitched and EQed. It exists to lock timing. It is not suitable for broadcast. To use the final recording:

1. Record the script in `voiceover/script.json` with your narrator. The direction: deep, warm, mature American male; reassuring at first, confident at the brand, inspiring in the finale.
2. Export one file per line named by its id (`vo01.wav` … `vo19.wav`): 48 kHz, mono or stereo, trimmed tight, around -19 LUFS. `.mp3` also works.
3. Put them in `public/audio/vo/`, replacing the scratch files.
4. Run `npm run audio`. This rebuilds the timeline and re-composes the score to the new timing.
5. Run `npm run validate`, then render.

To use a text-to-speech service instead (for example ElevenLabs), generate the same per-line files with your account and follow steps 3 to 5. Keep API keys in your own environment. Never commit them.

To change the words, edit `voiceover/script.json`, re-record (or run `npm run vo:scratch` on Windows for a new scratch), then `npm run audio`. The on-screen titles are in the scene files.

## Change the music

`npm run score` regenerates `public/audio/score.wav` (music) and `public/audio/sfx.wav` (sound design) from the timeline. The composition (chords, instruments, hits) is in `scripts/compose-score.mjs`.
To use a licensed track instead, replace `public/audio/score.wav` with your own file (same name, or change the path in `src/components/AudioDesign.tsx`). The music still ducks under the narrator automatically. Levels are in `MIX` in `src/config/production.ts`.

## Replace or update the films and posters

The films shown are listed in `FILMS` in `src/config/production.ts`. The first one is the featured "Film of the month": it plays on the TV, the giant screen and in the interface.

1. Add 16:9 artwork (1600×900 or larger, JPG) to `public/images/posters/`.
2. Edit `FILMS` with the title, image path and meta line.
3. If the featured film changes, also update its tagline in `src/scenes/BrandRevealScene.tsx` (in `Interface`).

Only show titles you are licensed to stream and promote.

## Development compositions

In the Studio, the **Lab** folder holds `SceneLab` (one scene on its own, chosen with the `scene` prop), `CharacterLab` and `LogoCompare` (the official PNG beside the 4K version). For QC stills:

```bash
npx remotion render SceneLab out/qc --props='{"scene":"montage"}' --frames=40,250,470 --sequence --image-format=jpeg
python scripts/contact-sheet.py out/qc out/qc-sheet.jpg
```

## Licensing notes

- **Remotion** is free for individuals and companies of up to 3 people. Larger companies need a company license: https://www.remotion.dev/license
- **Score and sound design** are original, synthesised by `scripts/compose-score.mjs` with no samples.
- **Scratch narration** is the Windows built-in voice. Use it as a placeholder only.
- **Film artwork** (War Room, Heaven Is for Real, the Vatican image, the golden-particles image) is third-party key art from the site's catalogue. Confirm that promotional rights come with your streaming licences before publishing the ad.
- **Brand assets** (logo, Quicksand font) come from the LumenDeo site. Quicksand is SIL Open Font License.
