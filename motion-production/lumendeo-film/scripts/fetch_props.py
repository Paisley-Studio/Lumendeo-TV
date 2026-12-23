"""Fetch CC0 props and skies from Poly Haven into work/assets/{props,skies}. Existing files are skipped."""
import json, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / 'work/assets'
PROPS = ['modern_coffee_table_01', 'modern_wooden_cabinet', 'throw_pillows_01', 'potted_plant_01', 'potted_plant_02', 'potted_plant_04',
         'decorative_book_set_01', 'hanging_picture_frame_01', 'side_table_01', 'wooden_bowl_01', 'mid_century_lounge_chair',
         'mountainside', 'rock_face_01', 'namaqualand_cliff_01']
SKIES = {'belfast_sunset_puresky': '2k', 'the_sky_is_on_fire': '2k', 'qwantani_dusk_2_puresky': '1k', 'modern_buildings_night': '2k'}


def get(url):
    for i in range(4):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'asset-fetch'}), timeout=90).read()
        except Exception:
            if i == 3:
                raise


def save(url, dst):
    if not dst.exists():
        dst.parent.mkdir(parents=True, exist_ok=True)
        dst.write_bytes(get(url))


def main():
    jobs = []
    for p in PROPS:
        files = json.loads(get(f'https://api.polyhaven.com/files/{p}'))
        if 'gltf' not in files:
            print('no glTF for', p, sorted(files)); continue
        g = files['gltf']['1k']['gltf']
        jobs.append((g['url'], OUT / 'props' / p / f'{p}.gltf'))
        jobs += [(v['url'], OUT / 'props' / p / k) for k, v in g['include'].items()]
    for s, res in SKIES.items():
        jobs.append((json.loads(get(f'https://api.polyhaven.com/files/{s}'))['hdri'][res]['hdr']['url'], OUT / 'skies' / f'{s}.hdr'))
    with ThreadPoolExecutor(4) as ex:
        list(ex.map(lambda j: save(*j), jobs))
    print('props done', len(jobs), 'files')


main()
