"""Independent listen: transcribe every line and compare with the script.  .tools/vo/Scripts/python scripts/check_voice.py"""
import json, re, difflib
from pathlib import Path
from faster_whisper import WhisperModel
R = Path(__file__).resolve().parent.parent
m = WhisperModel('base.en', device='cpu', compute_type='int8', cpu_threads=2, download_root=str(R / '.tools/whisper'))
norm = lambda s: re.sub(r'[^a-z ]', '', s.lower().replace('-', ' ')).split()
for l in json.loads((R / 'voiceover/script.json').read_text('utf8'))['lines']:
    segs, _ = m.transcribe(str(R / f"public/audio/vo/{l['id']}.wav"), beam_size=3); t = ' '.join(s.text.strip() for s in segs)
    r = difflib.SequenceMatcher(None, norm(l['text']), norm(t)).ratio(); print(f"{l['id']:15} {r:.2f}  {t}", flush=True)
