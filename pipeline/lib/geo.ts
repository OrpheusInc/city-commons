import { readFileSync } from 'node:fs';
export const config = JSON.parse(readFileSync(new URL('../../area.config.json', import.meta.url), 'utf8'));
const rad = Math.PI / 180;
const phi = config.origin.lat * rad;
// WGS84 series for metres per degree at the origin latitude.
export const M_LAT = 111132.92 - 559.82 * Math.cos(2 * phi) + 1.175 * Math.cos(4 * phi);
export const M_LON = 111412.84 * Math.cos(phi) - 93.5 * Math.cos(3 * phi);
export type P2 = [number, number];
/** lon/lat to local [x east, z south] metres. */
export const toLocal = (lon: number, lat: number): P2 => [(lon - config.origin.lon) * M_LON, -(lat - config.origin.lat) * M_LAT];
export const toLonLat = (x: number, z: number): P2 => [config.origin.lon + x / M_LON, config.origin.lat - z / M_LAT];
const [x0, z1] = toLocal(config.bounds.west, config.bounds.south);
const [x1, z0] = toLocal(config.bounds.east, config.bounds.north);
export const area = { x0, x1, z0, z1 };
export const inArea = (x: number, z: number, m = 0) => x >= x0 - m && x <= x1 + m && z >= z0 - m && z <= z1 + m;
/** Tile ids: r0c0 is the northwest tile, r1c1 the southeast. */
export function tileOf(x: number, z: number): string {
  const n = config.tileGrid;
  const c = Math.min(n - 1, Math.max(0, Math.floor(((x - x0) / (x1 - x0)) * n)));
  const r = Math.min(n - 1, Math.max(0, Math.floor(((z - z0) / (z1 - z0)) * n)));
  return `r${r}c${c}`;
}
export const ringArea = (r: P2[]) => { let a = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
export function inRing(x: number, z: number, r: P2[]): boolean {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, zi] = r[i], [xj, zj] = r[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}
export function segDist(x: number, z: number, a: P2, b: P2): number {
  const dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz;
  const t = l ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l)) : 0;
  return Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz);
}
export const ringDist = (x: number, z: number, r: P2[]) => { let d = Infinity; for (let i = 0; i < r.length; i++) d = Math.min(d, segDist(x, z, r[i], r[(i + 1) % r.length])); return d; };
/** Deterministic random generator, seeded per object so builds repeat exactly. */
export function rng(seed: number) { let s = (seed * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
