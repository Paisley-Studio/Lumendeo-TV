// Direct-to-S3 multipart upload: 10 MB parts, 4 at a time, retry per part, pause and resume
// (also after a reload or a dropped connection), progress with time remaining.
// Film bytes never pass through the Worker.
import { adm } from './ui.js';

const CONCURRENCY = 4;
const fingerprint = (f, filmId, kind) => `ld-up-${kind}-${filmId}-${f.name}-${f.size}-${f.lastModified}`;

export function multipartUpload(file, { filmId, kind, onProgress = () => {}, onState = () => {} }) {
  const fp = fingerprint(file, filmId, kind);
  let saved = JSON.parse(localStorage.getItem(fp) || 'null');
  let paused = false, aborted = false;
  const controllers = new Set();
  const samples = [];
  let resolveRun, rejectRun;
  const done = new Promise((res, rej) => { resolveRun = res; rejectRun = rej; });

  const persist = () => localStorage.setItem(fp, JSON.stringify(saved));

  async function begin() {
    try {
      if (saved) {
        // Resume: ask S3 which parts it already has.
        try {
          const { parts } = await adm('/uploads/list', { method: 'POST', body: { key: saved.key, uploadId: saved.uploadId } });
          saved.etags = Object.fromEntries(parts.map((p) => [p.n, p.etag]));
          onState('resuming');
        } catch { saved = null; }
      }
      if (!saved) {
        const s = await adm('/uploads/start', { method: 'POST', body: { kind, filmId, size: file.size, type: file.type || 'video/mp4' } });
        saved = { key: s.key, uploadId: s.uploadId, partSize: s.partSize, total: s.parts, etags: {} };
        persist();
      }
      await run();
    } catch (e) { rejectRun(e); }
  }

  async function run() {
    const total = Math.ceil(file.size / saved.partSize);
    const queue = [];
    for (let n = 1; n <= total; n++) if (!saved.etags[n]) queue.push(n);
    const urls = {};
    const getUrls = async (ns) => { const r = await adm('/uploads/parts', { method: 'POST', body: { key: saved.key, uploadId: saved.uploadId, parts: ns } }); Object.assign(urls, r.urls); };
    const report = () => {
      const doneBytes = Object.keys(saved.etags).reduce((s, n) => s + Math.min(saved.partSize, file.size - (n - 1) * saved.partSize), 0);
      samples.push([performance.now(), doneBytes]);
      while (samples.length > 12) samples.shift();
      const [t0, b0] = samples[0], [t1, b1] = samples[samples.length - 1];
      const rate = t1 > t0 ? (b1 - b0) / ((t1 - t0) / 1000) : 0;
      onProgress({ loaded: doneBytes, total: file.size, rate, remaining: rate > 0 ? (file.size - doneBytes) / rate : null });
    };
    report();
    onState('uploading');
    async function worker() {
      while (queue.length && !paused && !aborted) {
        const n = queue.shift();
        if (!urls[n]) await getUrls(queue.slice(0, 40).concat(n).filter((x) => !urls[x]).slice(0, 50));
        const blob = file.slice((n - 1) * saved.partSize, Math.min(file.size, n * saved.partSize));
        let tries = 0;
        for (;;) {
          const ctl = new AbortController();
          controllers.add(ctl);
          try {
            const res = await fetch(urls[n], { method: 'PUT', body: blob, signal: ctl.signal });
            if (res.status === 403) { delete urls[n]; await getUrls([n]); throw new Error('expired link'); }
            if (!res.ok) throw new Error(`part ${n}: ${res.status}`);
            const etag = res.headers.get('etag');
            if (!etag) throw new Error('The bucket CORS rule must expose the ETag header (see SETUP.md).');
            saved.etags[n] = etag;
            persist();
            report();
            break;
          } catch (e) {
            if (paused || aborted) { queue.unshift(n); return; }
            if (/ETag header/.test(e.message)) throw e;
            if (++tries >= 6) { queue.unshift(n); throw new Error(`Part ${n} failed after several tries. Check the connection and press Resume.`); }
            onState('retrying');
            await new Promise((r) => setTimeout(r, Math.min(30000, 1000 * 2 ** tries)));
            if (!navigator.onLine) await new Promise((r) => addEventListener('online', r, { once: true }));
            onState('uploading');
          } finally { controllers.delete(ctl); }
        }
      }
    }
    try {
      await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    } catch (e) {
      paused = true;
      controllers.forEach((c) => c.abort());
      onState('paused', e.message);
      return;
    }
    if (paused || aborted) return;
    onState('finishing');
    const parts = Object.entries(saved.etags).map(([n, etag]) => ({ n: Number(n), etag }));
    const res = await adm('/uploads/complete', { method: 'POST', body: { key: saved.key, uploadId: saved.uploadId, parts, filmId, kind } });
    localStorage.removeItem(fp);
    onState('done');
    resolveRun(res);
  }

  begin();
  return {
    done,
    pause() { paused = true; controllers.forEach((c) => c.abort()); onState('paused'); },
    resume() { if (!paused) return; paused = false; run().catch(rejectRun); },
    async cancel() {
      aborted = true;
      controllers.forEach((c) => c.abort());
      if (saved) await adm('/uploads/abort', { method: 'POST', body: { key: saved.key, uploadId: saved.uploadId } }).catch(() => {});
      localStorage.removeItem(fp);
      onState('cancelled');
    },
  };
}

// Resize an image in the browser to WebP at 480, 960 and 1600 px wide (16:9 for posters, like video thumbnails).
export async function resizeToWebp(file, { ratio = 16 / 9, widths = [480, 960, 1600] } = {}) {
  const bmp = await createImageBitmap(file);
  let sw = bmp.width, sh = bmp.height, sx = 0, sy = 0;
  if (ratio) {
    if (sw / sh > ratio) { sw = Math.round(sh * ratio); sx = Math.round((bmp.width - sw) / 2); }
    else { sh = Math.round(sw / ratio); sy = Math.round((bmp.height - sh) / 2); }
  }
  const out = {};
  for (const w of widths) {
    const h = Math.round(w / (sw / sh));
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bmp, sx, sy, sw, sh, 0, 0, w, h);
    out[w] = await new Promise((r) => c.toBlob(r, 'image/webp', w <= 480 ? 0.74 : w >= 1600 ? 0.8 : 0.8));
    if (!out[w] || out[w].type !== 'image/webp') throw new Error('This browser cannot make WebP images. Use Chrome, Edge or Firefox.');
  }
  return out;
}

export async function uploadPoster(file, purpose = 'poster') {
  const blobs = await resizeToWebp(file, { ratio: 16 / 9 });
  const { base, urls } = await adm('/uploads/image', { method: 'POST', body: { purpose } });
  await Promise.all(Object.entries(blobs).map(async ([w, b]) => {
    const r = await fetch(urls[w], { method: 'PUT', body: b, headers: { 'content-type': 'image/webp' } });
    if (!r.ok) throw new Error(`Image upload failed (${r.status})`);
  }));
  return base;
}

// Single image (logo, favicon, share image) or WOFF2 font for the site editor.
export async function uploadAsset(file, purpose) {
  let blob = file, ext = (file.name.split('.').pop() || '').toLowerCase();
  if (purpose === 'share') { blob = (await resizeToWebp(file, { ratio: 1200 / 630, widths: [1200] }))[1200]; ext = 'webp'; }
  if (purpose === 'font' && ext !== 'woff2') throw new Error('Upload a .woff2 font file.');
  if (['logo', 'favicon'].includes(purpose) && !['svg', 'png', 'webp'].includes(ext)) throw new Error('Use an SVG, PNG or WebP image.');
  const r = await adm('/uploads/image', { method: 'POST', body: { purpose, ext } });
  const res = await fetch(r.url, { method: 'PUT', body: blob, headers: { 'content-type': purpose === 'font' ? 'font/woff2' : blob.type || 'application/octet-stream' } });
  if (!res.ok) throw new Error(`Upload failed (${res.status})`);
  if (!r.publicUrl) throw new Error('Save the CloudFront domain in Keys and health first.');
  return r.publicUrl;
}

export const fmtBytes = (b) => (b > 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(2)} GB` : `${(b / 1024 ** 2).toFixed(1)} MB`);
export const fmtEta = (s) => (s == null ? 'working out time left…' : s < 60 ? `${Math.ceil(s)} s left` : s < 3600 ? `${Math.ceil(s / 60)} min left` : `${Math.floor(s / 3600)} h ${Math.ceil((s % 3600) / 60)} min left`);
