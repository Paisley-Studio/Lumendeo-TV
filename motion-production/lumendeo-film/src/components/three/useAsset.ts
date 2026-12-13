import { useThree } from '@react-three/fiber';
import { useEffect, useState } from 'react';
import * as THREE from 'three';
import { cancelRender, continueRender, delayRender, staticFile } from 'remotion';

const cache = new Map<string, Promise<THREE.Texture>>();

// Loads a texture from public/, holding the render until it is ready AND drawn. Missing optional files resolve to null.
// Must be used inside a ThreeCanvas: the canvas only redraws on frame changes, so we force a redraw once the
// texture is in the scene before releasing the render (otherwise a frame can be captured without it).
export const useTextureFile = (path: string | null, { optional = false } = {}) => {
  const [tex, setTex] = useState<THREE.Texture | null>(null);
  const [handle] = useState(() => (path ? delayRender(`texture ${path}`) : null));
  const advance = useThree((s) => s.advance);
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done || handle === null) return;
    advance(performance.now());
    requestAnimationFrame(() => requestAnimationFrame(() => continueRender(handle)));
  }, [done, handle, advance]);
  useEffect(() => {
    if (!path || handle === null) return;
    let p = cache.get(path);
    if (!p) {
      p = new Promise<THREE.Texture>((res, rej) => new THREE.TextureLoader().load(staticFile(path), (t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; res(t); }, undefined, rej));
      cache.set(path, p);
    }
    p.then((t) => { setTex(t); setDone(true); }).catch((e) => {
      if (optional) { console.warn(`Optional texture missing: ${path}`); setDone(true); } else cancelRender(e);
    });
  }, [path, handle, optional]);
  return tex;
};

// Procedural canvas textures (gradients, glows), created once per key.
const canvasCache = new Map<string, THREE.CanvasTexture>();
export const canvasTexture = (key: string, size: number, draw: (ctx: CanvasRenderingContext2D, s: number) => void) => {
  let t = canvasCache.get(key);
  if (!t) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    draw(c.getContext('2d')!, size);
    t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    canvasCache.set(key, t);
  }
  return t;
};
export const glowTexture = () => canvasTexture('glow', 256, (g, s) => {
  const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,0.55)'); r.addColorStop(0.6, 'rgba(255,255,255,0.12)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, s, s);
});
