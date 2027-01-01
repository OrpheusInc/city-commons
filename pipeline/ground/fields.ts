// Smooth ground heights from the lidar terrain: one field for streets and sidewalks, one for the underpass floor, one for yards.
import type { P2 } from '../../contracts/types.ts'; import type { Face } from './planar.ts';
export const LAT = 4; // heights are bilinear between points this far apart, so streets and sidewalks are clean planes
/** A raster over the detailed area. */
export class Grid { x0: number; z0: number; s: number; w: number; h: number; d: Float32Array;
  constructor(D: number[], s: number, v = 0) { this.x0 = D[0]; this.z0 = D[1]; this.s = s; this.w = Math.round((D[2] - D[0]) / s) + 1; this.h = Math.round((D[3] - D[1]) / s) + 1; this.d = new Float32Array(this.w * this.h).fill(v); }
  at(x: number, z: number): number { const fx = Math.max(0, Math.min(this.w - 1.0001, (x - this.x0) / this.s)), fz = Math.max(0, Math.min(this.h - 1.0001, (z - this.z0) / this.s)), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * this.w + i, d = this.d; return (d[k] * (1 - u) + d[k + 1] * u) * (1 - v) + (d[k + this.w] * (1 - u) + d[k + this.w + 1] * u) * v; }
  near(x: number, z: number): number { const i = Math.round((x - this.x0) / this.s), j = Math.round((z - this.z0) / this.s); return i < 0 || j < 0 || i >= this.w || j >= this.h ? NaN : this.d[j * this.w + i]; }
  each(f: (k: number, x: number, z: number) => void) { for (let j = 0, k = 0; j < this.h; j++) for (let i = 0; i < this.w; i++, k++) f(k, this.x0 + i * this.s, this.z0 + j * this.s); }
}
/** Call f for every grid point inside the rings (even-odd). */
export function fill(g: Grid, rings: P2[][], f: (k: number, i: number, j: number) => void) {
  let lo = Infinity, hi = -Infinity; for (const p of rings[0]) { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); }
  for (let j = Math.max(0, Math.ceil((lo - g.z0) / g.s)); j <= Math.min(g.h - 1, Math.floor((hi - g.z0) / g.s)); j++) { const z = g.z0 + j * g.s + 1e-6; const X: number[] = []; for (const r of rings) for (let a = 0; a < r.length; a++) { const p = r[a], q = r[(a + 1) % r.length]; if (p[1] > z !== q[1] > z) X.push(p[0] + ((q[0] - p[0]) * (z - p[1])) / (q[1] - p[1])); } X.sort((a, b) => a - b); for (let m = 0; m + 1 < X.length; m += 2) for (let i = Math.max(0, Math.ceil((X[m] - g.x0) / g.s)); i <= Math.min(g.w - 1, Math.floor((X[m + 1] - g.x0) / g.s)); i++) f(j * g.w + i, i, j); }
}
/** Distance in metres to the nearest marked point (two-pass chamfer). */
export function distance(g: Grid, on: (k: number) => boolean): Grid { const o = new Grid([g.x0, g.z0, g.x0 + (g.w - 1) * g.s, g.z0 + (g.h - 1) * g.s], g.s), d = o.d, w = g.w, h = g.h, a = g.s, b = g.s * Math.SQRT2; for (let k = 0; k < d.length; k++) d[k] = on(k) ? 0 : 1e6; return relax(o, a, b, d, w, h); }
function relax(o: Grid, a: number, b: number, d: Float32Array, w: number, h: number) {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const k = j * w + i; let v = d[k]; if (i) v = Math.min(v, d[k - 1] + a); if (j) { v = Math.min(v, d[k - w] + a); if (i) v = Math.min(v, d[k - w - 1] + b); if (i < w - 1) v = Math.min(v, d[k - w + 1] + b); } d[k] = v; }
  for (let j = h - 1; j >= 0; j--) for (let i = w - 1; i >= 0; i--) { const k = j * w + i; let v = d[k]; if (i < w - 1) v = Math.min(v, d[k + 1] + a); if (j < h - 1) { v = Math.min(v, d[k + w] + a); if (i) v = Math.min(v, d[k + w - 1] + b); if (i < w - 1) v = Math.min(v, d[k + w + 1] + b); } d[k] = v; } return o;
}
/** Largest surface at or below `g` that is never steeper than `slope`. */
export const limitSlope = (g: Grid, slope: number) => relax(g, g.s * slope, g.s * slope * Math.SQRT2, g.d, g.w, g.h);
function blur(a: Float32Array, w: number, h: number, sig: number): Float32Array { const r = Math.ceil(sig * 2.6), K: number[] = []; for (let i = -r; i <= r; i++) K.push(Math.exp((-i * i) / (2 * sig * sig))); const s = K.reduce((p, q) => p + q); const t = new Float32Array(a.length), o = new Float32Array(a.length); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { let v = 0; for (let k = Math.max(-r, -i); k <= Math.min(r, w - 1 - i); k++) v += a[j * w + i + k] * K[k + r]; t[j * w + i] = v / s; } for (let j = 0; j < h; j++) for (let k = Math.max(-r, -j); k <= Math.min(r, h - 1 - j); k++) { const c = K[k + r] / s, q = (j + k) * w; for (let i = 0; i < w; i++) o[j * w + i] += t[q + i] * c; } return o; }
/** Smooth the trusted points of `val` and carry them over the rest. Radii in metres, finest first. Returned on the lattice. */
export function smooth(val: Grid, ok: Uint8Array, radii: number[], lat = LAT): Grid {
  const { w, h, s } = val, n = new Float32Array(w * h), d = new Float32Array(w * h); let gain = 1;
  for (const R of radii) { // broad passes work on a coarser copy
    const f = Math.max(1, Math.floor(R / s / 3)), W = Math.ceil(w / f), H = Math.ceil(h / f), a = new Float32Array(W * H), b = new Float32Array(W * H); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const k = j * w + i; if (!ok[k]) continue; const q = Math.floor(j / f) * W + Math.floor(i / f); a[q] += val.d[k]; b[q] += 1; }
    const A = blur(a, W, H, R / s / f), B = blur(b, W, H, R / s / f); const bi = (q: Float32Array, i: number, j: number) => { const fx = Math.max(0, Math.min(W - 1.001, (i + 0.5) / f - 0.5)), fz = Math.max(0, Math.min(H - 1.001, (j + 0.5) / f - 0.5)), a0 = Math.floor(fx), b0 = Math.floor(fz), u = fx - a0, v = fz - b0, k = b0 * W + a0; return (q[k] * (1 - u) + q[k + 1] * u) * (1 - v) + (q[k + W] * (1 - u) + q[k + W + 1] * u) * v; };
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const k = j * w + i; n[k] += (gain / f / f) * bi(A, i, j); d[k] += (gain / f / f) * bi(B, i, j); } gain *= 0.02;
  }
  const D = [val.x0, val.z0, val.x0 + (w - 1) * s, val.z0 + (h - 1) * s], o = new Grid(D, lat), st = Math.round(lat / s); for (let j = 0; j < o.h; j++) for (let i = 0; i < o.w; i++) { const k = j * st * w + i * st; o.d[j * o.w + i] = d[k] > 1e-12 ? n[k] / d[k] : val.d[k]; } return o;
}
export interface Lower { c: P2; t: P2; n: P2; half: number; flare: number; depth: number; ramp: boolean }
/** How far a dropped curb pulls the surface down at a point: 1 at the street, 0 at the back. */
export const lowered = (l: Lower, x: number, z: number) => { const dx = x - l.c[0], dz = z - l.c[1], s = Math.abs(dx * l.t[0] + dz * l.t[1]), d = dx * l.n[0] + dz * l.n[1]; return Math.max(0, Math.min(1, (l.half + l.flare - s) / l.flare)) * Math.max(0, Math.min(1, 1 - Math.max(0, d - 0.16) / (l.depth - 0.16))) * (d < -1.5 ? 0 : 1); };
export type { Face };
