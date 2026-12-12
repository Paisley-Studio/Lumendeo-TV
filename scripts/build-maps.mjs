// Build the static map files used by the admin analytics.
//
//   node scripts/build-maps.mjs
//
// Inputs (downloaded once into scripts/.work, not committed):
//   ke.geojson       geoBoundaries gbOpen KEN ADM1 (simplified) — https://www.geoboundaries.org
//   world50.geojson  Natural Earth 1:50m admin 0 countries   — https://www.naturalearthdata.com
// Outputs:
//   public/maps/ke-counties.json   47 counties, pre-projected SVG paths, ISO 3166-2 ids, centroids
//   public/maps/world.json         countries, pre-projected (Equal Earth), ISO 3166-1 alpha-2 ids
//   public/maps/ke-population-2019.json  KNBS 2019 census county totals
//
// The build fails if the county count is not exactly 47, if any ISO code is unexpected,
// if the population total does not match the published national total, or if a file
// is over 150 KB.

import { readFileSync, writeFileSync, mkdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const work = join(root, 'scripts', '.work');
const out = join(root, 'public', 'maps');
mkdirSync(out, { recursive: true });

// ISO 3166-2:KE codes and official county names.
const COUNTIES = {
  'KE-01': 'Baringo', 'KE-02': 'Bomet', 'KE-03': 'Bungoma', 'KE-04': 'Busia', 'KE-05': 'Elgeyo-Marakwet',
  'KE-06': 'Embu', 'KE-07': 'Garissa', 'KE-08': 'Homa Bay', 'KE-09': 'Isiolo', 'KE-10': 'Kajiado',
  'KE-11': 'Kakamega', 'KE-12': 'Kericho', 'KE-13': 'Kiambu', 'KE-14': 'Kilifi', 'KE-15': 'Kirinyaga',
  'KE-16': 'Kisii', 'KE-17': 'Kisumu', 'KE-18': 'Kitui', 'KE-19': 'Kwale', 'KE-20': 'Laikipia',
  'KE-21': 'Lamu', 'KE-22': 'Machakos', 'KE-23': 'Makueni', 'KE-24': 'Mandera', 'KE-25': 'Marsabit',
  'KE-26': 'Meru', 'KE-27': 'Migori', 'KE-28': 'Mombasa', 'KE-29': "Murang'a", 'KE-30': 'Nairobi',
  'KE-31': 'Nakuru', 'KE-32': 'Nandi', 'KE-33': 'Narok', 'KE-34': 'Nyamira', 'KE-35': 'Nyandarua',
  'KE-36': 'Nyeri', 'KE-37': 'Samburu', 'KE-38': 'Siaya', 'KE-39': 'Taita-Taveta', 'KE-40': 'Tana River',
  'KE-41': 'Tharaka-Nithi', 'KE-42': 'Trans Nzoia', 'KE-43': 'Turkana', 'KE-44': 'Uasin Gishu', 'KE-45': 'Vihiga',
  'KE-46': 'Wajir', 'KE-47': 'West Pokot',
};

// 2019 Kenya Population and Housing Census, Volume I: Population by County and Sub-County,
// Kenya National Bureau of Statistics (KNBS), November 2019. Total enumerated: 47,564,296.
const POP_2019 = {
  'KE-28': 1208333, 'KE-19': 866820, 'KE-14': 1453787, 'KE-40': 315943, 'KE-21': 143920, 'KE-39': 340671,
  'KE-07': 841353, 'KE-46': 781263, 'KE-24': 867457, 'KE-25': 459785, 'KE-09': 268002, 'KE-26': 1545714,
  'KE-41': 393177, 'KE-06': 608599, 'KE-18': 1136187, 'KE-22': 1421932, 'KE-23': 987653, 'KE-35': 638289,
  'KE-36': 759164, 'KE-15': 610411, 'KE-29': 1056640, 'KE-13': 2417735, 'KE-43': 926976, 'KE-47': 621241,
  'KE-37': 310327, 'KE-42': 990341, 'KE-44': 1163186, 'KE-05': 454480, 'KE-32': 885711, 'KE-01': 666763,
  'KE-20': 518560, 'KE-31': 2162202, 'KE-33': 1157873, 'KE-10': 1117840, 'KE-12': 901777, 'KE-02': 875689,
  'KE-11': 1867579, 'KE-45': 590013, 'KE-03': 1670570, 'KE-04': 893681, 'KE-38': 993183, 'KE-17': 1155574,
  'KE-08': 1131950, 'KE-27': 1116436, 'KE-16': 1266860, 'KE-34': 605576, 'KE-30': 4397073,
};
const KNBS_TOTAL = 47564296;

// ---------- geometry helpers ----------
function rings(geom) {
  if (geom.type === 'Polygon') return [geom.coordinates];
  if (geom.type === 'MultiPolygon') return geom.coordinates;
  throw new Error('unexpected geometry ' + geom.type);
}

// Douglas–Peucker on projected points.
function simplify(pts, tol) {
  if (pts.length <= 4) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  const t2 = tol * tol;
  while (stack.length) {
    const [a, b] = stack.pop();
    let max = 0, idx = -1;
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = pts[i];
      let d;
      if (len === 0) d = (px - ax) ** 2 + (py - ay) ** 2;
      else {
        let t = ((px - ax) * dx + (py - ay) * dy) / len;
        t = Math.max(0, Math.min(1, t));
        d = (px - ax - t * dx) ** 2 + (py - ay - t * dy) ** 2;
      }
      if (d > max) { max = d; idx = i; }
    }
    if (max > t2 && idx > 0) { keep[idx] = 1; stack.push([a, idx], [idx, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

function area(pts) {
  let s = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) s += (pts[j][0] + pts[i][0]) * (pts[j][1] - pts[i][1]);
  return s / 2;
}

function centroid(pts) {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const f = pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
    a += f; cx += (pts[j][0] + pts[i][0]) * f; cy += (pts[j][1] + pts[i][1]) * f;
  }
  a *= 3;
  return a === 0 ? pts[0] : [cx / a, cy / a];
}

const r1 = (v) => Math.round(v * 10) / 10;

function toPath(polys, project, tol, minArea) {
  let d = '';
  let best = null, bestArea = 0;
  for (const poly of polys) {
    poly.forEach((ring, ri) => {
      const p = simplify(ring.map(project), tol);
      const ar = Math.abs(area(p));
      if (p.length < 4 || (ri === 0 && ar < minArea) || (ri > 0 && ar < minArea * 2)) return;
      if (ri === 0 && ar > bestArea) { bestArea = ar; best = p; }
      // Relative coordinates keep the file small.
      let [px, py] = [r1(p[0][0]), r1(p[0][1])];
      d += `M${px} ${py}`;
      for (let i = 1; i < p.length - 1; i++) {
        const x = r1(p[i][0]), y = r1(p[i][1]);
        const dx = r1(x - px), dy = r1(y - py);
        if (dx === 0 && dy === 0) continue;
        d += `l${dx} ${dy}`;
        px = x; py = y;
      }
      d += 'z';
    });
  }
  const c = best ? centroid(best) : [0, 0];
  return { d: d.replace(/ -/g, '-').replace(/l0 /g, 'l0 '), cx: r1(c[0]), cy: r1(c[1]) };
}

function bounds(features, project) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const f of features) for (const poly of rings(f.geometry)) for (const [lon, lat] of poly[0]) {
    const [x, y] = project([lon, lat]);
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  return [x0, y0, x1, y1];
}

function write(name, data) {
  const file = join(out, name);
  writeFileSync(file, JSON.stringify(data));
  const kb = statSync(file).size / 1024;
  console.log(`${name.padEnd(26)} ${kb.toFixed(1)} KB`);
  if (kb > 150) throw new Error(`${name} is ${kb.toFixed(1)} KB, over the 150 KB budget`);
}

// ---------- Kenya counties ----------
{
  const ke = JSON.parse(readFileSync(join(work, 'ke.geojson'), 'utf8'));
  const feats = ke.features;
  if (feats.length !== 47) throw new Error(`Expected 47 counties, got ${feats.length}`);
  const W = 800;
  const k = Math.cos(0.5 * Math.PI / 180); // Kenya sits on the equator; equirectangular is accurate here.
  const raw = ([lon, lat]) => [lon * k, -lat];
  const [x0, y0, x1, y1] = bounds(feats, raw);
  const s = W / (x1 - x0);
  const H = Math.round((y1 - y0) * s);
  const project = (p) => { const [x, y] = raw(p); return [(x - x0) * s, (y - y0) * s]; };

  const seen = new Set();
  const features = feats.map((f) => {
    const id = f.properties.shapeISO;
    if (!COUNTIES[id]) throw new Error(`Unknown ISO code ${id} (${f.properties.shapeName})`);
    if (seen.has(id)) throw new Error(`Duplicate ${id}`);
    seen.add(id);
    const { d, cx, cy } = toPath(rings(f.geometry), project, 0.9, 0.5);
    return { id, name: COUNTIES[id], d, cx, cy };
  }).sort((a, b) => a.id.localeCompare(b.id));
  if (seen.size !== 47) throw new Error('County count check failed');

  write('ke-counties.json', {
    viewBox: `0 0 ${W} ${H}`,
    credit: 'County boundaries: geoBoundaries (gbOpen KEN ADM1, RCMRD, public domain). Runfola et al. (2020) geoBoundaries: A global database of political administrative boundaries. PLoS ONE 15(4): e0231866.',
    features,
  });

  const total = Object.values(POP_2019).reduce((a, b) => a + b, 0);
  if (Object.keys(POP_2019).length !== 47) throw new Error('Population table must have 47 counties');
  if (total !== KNBS_TOTAL) throw new Error(`Population total ${total} does not match KNBS total ${KNBS_TOTAL}`);
  write('ke-population-2019.json', {
    source: 'Kenya National Bureau of Statistics, 2019 Kenya Population and Housing Census, Volume I: Population by County and Sub-County (November 2019).',
    total,
    counties: POP_2019,
  });
}

// ---------- World countries (Equal Earth projection) ----------
{
  const world = JSON.parse(readFileSync(join(work, 'world50.geojson'), 'utf8'));
  const A1 = 1.340264, A2 = -0.081106, A3 = 0.000893, A4 = 0.003796, M = Math.sqrt(3) / 2;
  const rad = Math.PI / 180;
  const raw = ([lon, lat]) => {
    const l = lon * rad, p = Math.asin(M * Math.sin(lat * rad)), p2 = p * p, p6 = p2 * p2 * p2;
    const x = (l * Math.cos(p)) / (M * (A1 + 3 * A2 * p2 + p6 * (7 * A3 + 9 * A4 * p2)));
    const y = p * (A1 + A2 * p2 + p6 * (A3 + A4 * p2));
    return [x, -y];
  };
  const feats = world.features.filter((f) => f.properties.ISO_A2_EH !== 'AQ');
  const [x0, y0, x1, y1] = bounds(feats, raw);
  const W = 1000;
  const s = W / (x1 - x0);
  const H = Math.round((y1 - y0) * s);
  const project = (p) => { const [x, y] = raw(p); return [(x - x0) * s, (y - y0) * s]; };
  const features = [];
  for (const f of feats) {
    let id = f.properties.ISO_A2_EH;
    if (!id || id === '-99') id = f.properties.ADM0_A3; // e.g. Kosovo, N. Cyprus
    const { d, cx, cy } = toPath(rings(f.geometry), project, 0.7, 1.2);
    if (!d) continue;
    features.push({ id, name: f.properties.NAME, d, cx, cy });
  }
  features.sort((a, b) => a.name.localeCompare(b.name));
  if (!features.find((f) => f.id === 'KE')) throw new Error('Kenya missing from world map');
  write('world.json', {
    viewBox: `0 0 ${W} ${H}`,
    credit: 'Country boundaries: Made with Natural Earth. Free vector and raster map data @ naturalearthdata.com. Equal Earth projection.',
    features,
  });
}
console.log('47 counties checked; population total matches KNBS.');
