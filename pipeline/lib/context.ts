// Shared build context: normalized data, spatial lookups, ground surface and the output manifest.
import { readFileSync, existsSync, mkdirSync } from 'node:fs'; import type { Building, P2 } from '../../contracts/types.ts'; import { inRing, ringDist, segDist } from './geo.ts';
export const OUT = 'public/assets/';
export interface Entry { file: string; role: 'ground' | 'tile' | 'landmark' | 'trees' | 'props' | 'surround' | 'collision' | 'tex' | 'map' | 'data' | 'far'; cell?: string; box?: number[]; tile?: string; id?: string; c?: P2; bytes?: number }
export function loadContext() {
  for (const d of ['', 'tiles', 'landmarks', 'tex', 'trees', 'props']) mkdirSync(OUT + d, { recursive: true });
  const area = JSON.parse(readFileSync('data/derived/area.json', 'utf8')); const buf = readFileSync('data/derived/terrain.bin'); const T = new Float32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length)); const t = area.terrain;
  const terrainY = (x: number, z: number) => { const fx = Math.max(0, Math.min(t.w - 1.001, x - t.x0)), fz = Math.max(0, Math.min(t.h - 1.001, z - t.z0)); const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j; return (T[j * t.w + i] * (1 - u) + T[j * t.w + i + 1] * u) * (1 - v) + (T[(j + 1) * t.w + i] * (1 - u) + T[(j + 1) * t.w + i + 1] * u) * v; };
  const bbox = (r: P2[]) => [Math.min(...r.map(p => p[0])), Math.min(...r.map(p => p[1])), Math.max(...r.map(p => p[0])), Math.max(...r.map(p => p[1]))];
  const B = (area.buildings as Building[]).map(b => ({ b, k: bbox(b.rings[0]) })); const pub = [...area.roads.filter((r: any) => !/Parking|Hidden|Alley|Drive/.test(r.kind)), ...area.sidewalks].map((r: any) => ({ r, k: bbox(r.rings[0]) }));
  const streets = area.paths.filter((w: any) => w.tags.name && /primary|secondary|tertiary|residential/.test(w.tags.highway));
  let S: { x0: number; z0: number; w: number; h: number; step: number; d: Int16Array; unit: number } | null = null;
  const loadSurface = () => { if (existsSync('data/derived/surface.json')) { const m = JSON.parse(readFileSync('data/derived/surface.json', 'utf8')), q = readFileSync('data/derived/surface.bin'); S = { ...m, d: new Int16Array(q.buffer.slice(q.byteOffset, q.byteOffset + q.length)) }; } };
  loadSurface();
  return {
    area, terrainY, loadSurface, entries: [] as Entry[],
    /** Final walking surface: what the player stands on. Falls back to raw terrain outside the area. */
    surfaceY: (x: number, z: number) => { if (S) { const i = Math.round((x - S.x0) / S.step), j = Math.round((z - S.z0) / S.step); if (i >= 0 && j >= 0 && i < S.w && j < S.h) { const v = S.d[j * S.w + i]; if (v !== -32768) return v * S.unit; } } return terrainY(x, z); },
    near: (x: number, z: number, r: number) => B.filter(({ b, k }) => x > k[0] - r && x < k[2] + r && z > k[1] - r && z < k[3] + r && (inRing(x, z, b.rings[0]) || (r > 0 && ringDist(x, z, b.rings[0]) < r))).map(q => q.b),
    isPublic: (x: number, z: number) => pub.some(({ r, k }) => x > k[0] && x < k[2] && z > k[1] && z < k[3] && inRing(x, z, r.rings[0]) && !r.rings.slice(1).some((h: P2[]) => inRing(x, z, h))),
    streetAt: (x: number, z: number) => { let d = 40, n: string | undefined; for (const w of streets) for (let i = 0; i + 1 < w.pts.length; i++) { const q = segDist(x, z, w.pts[i], w.pts[i + 1]); if (q < d) { d = q; n = w.tags.name; } } return n; },
  };
}
export type Build = ReturnType<typeof loadContext>;
