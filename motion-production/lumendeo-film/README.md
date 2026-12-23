# LumenDeo TV: "Make every moment worth watching"

A 73-second commercial. Blender (EEVEE) makes the 3D shots, Python performs the voice and composes the score,
Remotion edits, titles, mixes and renders the film. Nothing here touches the LumenDeo application.

The shot list and the look are in [docs/SHOTLIST.md](docs/SHOTLIST.md).

## How it fits together

```
voiceover/script.json ─ scripts/voice.py ──► public/audio/vo + src/data/vo.json
                                                   │
                                     scripts/timeline.py ──► src/data/timeline.json  (every cut, hit and title)
                                                   │
               ┌───────────────────────────────────┼──────────────────────────────┐
     blender/scene1-6.py                    scripts/score.py                 src/ (Remotion)
     work/frames ─ encode.py ─► public/shots     public/audio/{music,sfx}.wav
```

The voice sets the timing. Change a line and everything downstream re-times itself.

## Set up once

1. `npm install`
2. Unpack Blender 4.5 LTS (portable) to `.tools/blender`.
3. `python scripts/fetch_assets.py all` and `python scripts/fetch_props.py`
4. `.tools/blender/blender -b -P blender/cache_clip.py -- <clip names from work/assets/clips, without .fbx>`
5. Voice only: a Python 3.12 environment at `.tools/vo` with `kokoro-onnx soundfile scipy`, plus the model files in `.tools/kokoro`.

## Make the film

| Step | Command |
|---|---|
| Voice | `.tools/vo/Scripts/python scripts/voice.py perform` |
| Re-time | `python scripts/timeline.py` |
| Score and effects | `.tools/vo/Scripts/python scripts/score.py` |
| Test stills | `scripts/blend.sh blender/scene2.py 2A,2C 1280x720 12,40` |
| Shots | `scripts/blend.sh blender/scene2.py 2A,2B,2C,2D 1280x720 all` then `python scripts/encode.py 2A,2B,2C,2D` |
| Studio | `npm run dev` |
| Film | `npm run render:draft`, `npm run render:1080p`, `npm run render:4k` |

Shot renders resume where they stopped, and draw every 12th frame first so motion can be judged early.
In the 4K master the type and logo are native 4K; the 3D shots are scaled up from the size they were rendered at.

## Using a professional narrator

Record one WAV per line and save each as `voiceover/final/<id>.wav`, using the ids in `voiceover/script.json`
(each has a direction note). Then run Voice, Re-time and Score again. If the read changes a shot's length,
render the extra frames for that shot.

## Sources and licences

| What | Source | Licence |
|---|---|---|
| People and motion capture | Microsoft Rocketbox | MIT |
| Furniture, plants, rocks, skies | Poly Haven | CC0 |
| Voice | Kokoro-82M | Apache 2.0 |
| Score and sound effects | Synthesised in `scripts/score.py` | Original |
| Logo, typeface, film artwork | LumenDeo application | Film artwork is third-party: confirm promotional rights |
