# Production report: LumenDeo TV, "Give your moments meaning"

## Delivered

| Item | Status |
|------|--------|
| Remotion project (`motion-production/lumendeo-film`) | Complete: six scenes, about 100 s, 3011 frames at 30 fps |
| 1080p preview render | **Not finished.** The first full render reached frame 2167 of 3011, then Claude Code stopped it because the machine ran low on memory. Every scene was rendered and inspected frame by frame during development. |
| 4K master | Renders natively at 3840×2160 (`npm run render:4k`, or the GitHub workflow's `master` mode) |
| Original score and sound design | Generated in code, synced to picture cues |
| Narration | **Scratch** voice, timing-locked. Must be replaced with a professional recording |
| GitHub Actions workflow | `.github/workflows/render-lumendeo.yml`: 1080p preview, or a 4K master rendered in parallel chunks |
| Security audit | `SECURITY-AUDIT.md` at the repository root |

## The film, scene by scene (timings from the scratch narration)

1. **When life gets heavy (0:00–0:14).** Darkness, then a narrow beam of moonlight cuts through a rain-streaked window, full of dust motes. Wide orbit of a man sitting alone, hunched, breathing slowly, silhouetted against rain and a soft night city. A close shot on bowed head and hands; on "hope is never lost", warm light rises from outside as he lifts his head. Title: *WHEN LIFE GETS HEAVY...* A light sweep carries us out.
2. **Make your weekends mean something (0:14–0:26).** A warm living room: floor lamp, fairy-light bokeh, plants, frames. Dad and Mum on the sofa. The daughter runs in and hops onto the sofa; the son walks in carrying a popcorn bowl and offers it, and Dad takes some while Mum turns and smiles. Over-the-shoulder push toward the TV, which shows *War Room*. Title: *MAKE YOUR WEEKENDS MEAN MORE.*
3. **The moments that matter (0:26–0:36).** Three vignettes joined by light leaks: a couple at a dusk window (her head on his shoulder, his arm around her), a mother and daughter (side hug, the daughter looking up), and a young woman dropping into an armchair after a long day, stretching and settling, lit by the screen. Title: *GOOD STORIES. BEAUTIFUL MOMENTS.*
4. **The power of an impactful story (0:36–0:52).** We go "through the TV": the War Room frame rushes at the lens and burns to white. A golden-hour flight over mountain ranges discovers a lone figure on a ridge who opens his arms. A man kneels in a shaft of light in a vast colonnaded hall, then looks up. A son runs across a sunset field into his father's embrace. A hilltop cross stands against the rising sun. *FAITH. COURAGE. HOPE. REDEMPTION.* slam in on orchestral impacts. Then a cut to black.
5. **Meet LumenDeo TV (0:52–1:15).** A black theatre. A giant curved screen ignites with the featured film; golden volumetric beams sweep. *MEET LUMENDEO TV.* The catalogue artwork emerges from darkness onto a curved wall as the camera sweeps past. The LumenDeo interface floats forward in 3D, in the site's dark theme: "Film of the month", War Room, *Play* and *Watch trailer*, catalogue row. *CHRISTIAN ENTERTAINMENT. REIMAGINED.* The scope letterbox opens to full frame here.
6. **The final experience (1:15–1:40).** Seven quick cuts with flash transitions (faith, family, couple, mountains, posters, unwinding, interface) under "Whether you're restoring your faith…". At the musical peak, the reunion embrace ("There's a place for you here"). The image recedes into darkness as golden particles form the official logo. The logo lands crisp with a light sweep and the brand audio signature, then rises for the end card: *STORIES THAT MOVE YOU. / FAITH THAT INSPIRES.* and **lumendeo.tv**, held for about 6 s.

## Technology actually used

- **Remotion 4.0.549** with `@remotion/three` (React Three Fiber 9, Three.js r187), `@remotion/media` and `@remotion/fonts`. Everything is frame-driven and deterministic: there is no `Math.random`, no `useFrame`, and no CSS animation.
- **3D:** every scene is a real-time 3D set with a moving camera, PBR materials, shadowed key lights, spot and area lights, fog, custom-shader volumetric beams, dust particles, rain, procedural mountains and hills, wind-blown grass, a sky dome, clouds, and a reflective theatre floor.
- **Characters:** procedural 3D humans (`components/three/Figure.tsx`). Each has a jointed skeleton (spine, chest, neck, head, shoulders, elbows, wrists, hips, knees, ankles), sculpted heads, eyes with moving lids and gaze, a mouth whose curve reads as a smile or sorrow, five hair styles, adult and child builds, and clothing. Fourteen distinct characters appear. Their motion is keyframed and procedural: breathing, idle sway, blinking, walking and running cycles, sitting, hopping onto a sofa, carrying and offering a bowl, reaching for popcorn, a lean onto a shoulder, embracing, kneeling, opening arms, and stretching.
- **Typography:** Quicksand (the site's typeface). Letter-by-letter perspective reveals with blur and tracking, light sweeps, and word slams.
- **Logo:** the official `logo-full.png`, upscaled 6× with edge-preserving alpha reconstruction and colour bleed (no redrawing), so it is sharp in 4K. 2,600 particles sampled from the same logo form it.
- **Audio:** a 48 kHz score (modelled piano, a detuned string ensemble, a formant choir, ostinatos, taiko, sub impacts, risers, whooshes, reverse swells, bells, rain) with a dynamic arc from about -29 dB in the opening to -13 dB at the peak. The music ducks under each narration line.

## Assets used

From the LumenDeo project (copied individually, nothing else):
- `public/img/logo-full.png` (official lockup), `public/img/logo-mark.svg` (official mark; used in the interface header), and `public/fonts/quicksand.woff2`.
- Catalogue artwork from `scripts/.work/sample-media/`: War Room, Heaven Is for Real, Inside the Vatican, and the golden-particles image used for Saints of Africa.
  - War Room: a crude tagline line printed on that artwork was removed.
  - Inside the Vatican: third-party "4K HDR / Dolby Vision" badges were cropped off.
- Brand colours from `public/css/tokens.css`: navy `#01294A`/`#001A2E`, accent `#FF7A0F`, logo gold `#F2EC72`.
- Interface copy only from the site: "Film of the month", "Play", "Watch trailer", the strapline, and the films' titles and taglines.

## Not available, and what was done instead

- **Photoreal, licensed, rigged human models** (Mixamo, Character Creator, MetaHuman, and so on). None were available locally. Mixamo needs an Adobe sign-in. A head scan from the three.js examples was considered, but its license could not be verified, so it was not used. Instead the characters are procedural, stylised 3D figures. The cinematography is built around that choice: silhouettes against windows, sunsets and light, backlit and practical-lit mid and wide shots, and no frontal facial close-ups. **This is the main gap against the brief's "highly realistic" goal.** To close it, supply licensed rigged GLB characters (for example Character Creator or Reallusion exports, or Mixamo FBX converted to GLB). They can replace `Figure` in each scene, and the poses and camera work stay as they are.
- **Blender:** not installed. Not needed for this pipeline.
- **Professional voiceover:** no voice service or credentials were available. A local scratch voice locks the timing, and the per-line file pipeline swaps in the final recording.
- **Licensed orchestral score:** replaced by an original synthesised score. It is functional and synced, but a composer or a licensed cue will sound richer. Drop-in replacement is documented in the README.
- **Trailer footage:** `public/media/war-room-trailer.mp4` exists, but it was not used. It is a third-party trailer, and the stills carry the story.

## Known limitations

- **Duration is about 100 s, not 75 s.** The supplied narration is 231 words: about 80 s of speech at commercial pace, before any pauses or the end-card hold. For a true 75 s cut, trim the copy to about 165 words. The best candidates are the second sentence of Scene 4's VO, "Discover a world of stories…", and part of the finale's "Whether you're restoring…" line. The edit then needs only `npm run audio`.
- Characters are stylised (see above). Lip-sync was not attempted, because the narrator is off-screen.
- Depth of field is suggested with fog, blur on overlays and focus pulls between layers, not a per-pixel DOF pass. Motion blur is not used.
- Software rendering on GitHub runners is slow. The 4K master is split into parallel jobs for that reason.
- The film artwork is third-party key art. Confirm promotional rights.
