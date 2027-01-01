import { inflateSync } from 'node:zlib';
import { toLocal, type P2, ringArea } from './geo.ts';
export interface Solid { tris: number[]; /* x,y(elevation),z per vertex, 9 per triangle */ zmin: number; zmax: number }
/** Decode an Esri general multipatch (shape type 54, zlib body after a 12 byte header). */
export function decodeMultipatch(b64: string): Solid {
  const raw = Buffer.from(b64, 'base64'); const r = inflateSync(raw.subarray(12));
  if ((r.readUInt32LE(0) & 0xff) !== 54) throw new Error('not a multipatch');
  const np = r.readInt32LE(36), n = r.readInt32LE(40); let p = 44 + np * 4;
  const parts = Array.from({ length: np }, (_, i) => ({ at: r.readInt32LE(44 + i * 4), end: i + 1 < np ? r.readInt32LE(48 + i * 4) : n, type: r.readInt32LE(p + i * 4) }));
  p += np * 4; const zp = p + n * 16 + 16; const tris: number[] = []; let zmin = Infinity, zmax = -Infinity;
  const order: number[] = [];
  for (const q of parts) for (let i = q.at; i < q.end - (q.type === 6 ? 0 : 2); i++) {
    if (q.type === 6) order.push(i);
    else if (q.type === 0) order.push(...((i - q.at) % 2 ? [i + 1, i, i + 2] : [i, i + 1, i + 2]));
    else if (q.type === 1) order.push(q.at, i + 1, i + 2);
    else throw new Error('unsupported multipatch part type ' + q.type);
  }
  for (const i of order) {
    const [x, z] = toLocal(r.readDoubleLE(p + i * 16), r.readDoubleLE(p + i * 16 + 8)); const y = r.readDoubleLE(zp + i * 8);
    tris.push(x, y, z); zmin = Math.min(zmin, y); zmax = Math.max(zmax, y);
  }
  return { tris, zmin, zmax };
}
/** Outline of a solid: boundary loops of its projected up-facing (or down-facing) triangles. */
export function outline(s: Solid): { loops: P2[][]; area: number; error: number } {
  let best: P2[][] = [], err = Infinity, area = 0;
  for (const [m, e] of [[0.01, 0.01], [0.05, 0.03], [0.002, 0.005], [0.1, 0.06], [0.02, 0.05]]) for (const up of [false, true]) {
    const r = trace(s, up, m, e); const d = Math.abs(Math.abs(r.loops.reduce((q, l) => q + ringArea(l), 0)) - r.area);
    if (d < err) { err = d; best = r.loops; area = r.area; } if (err < 0.3) return { loops: best, area, error: err };
  }
  return { loops: best, area, error: err };
}
function trace(s: Solid, up: boolean, merge: number, tol: number): { loops: P2[][]; area: number } {
  let area = 0;
  const pts: P2[] = []; const idx = new Map<string, number>();
  const id = (x: number, z: number) => {
    const gx = Math.round(x / merge), gz = Math.round(z / merge);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const v = idx.get(`${gx + a},${gz + b}`); if (v !== undefined && Math.hypot(pts[v][0] - x, pts[v][1] - z) < merge) return v; }
    pts.push([x, z]); idx.set(`${gx},${gz}`, pts.length - 1); return pts.length - 1;
  };
  const T: number[][] = []; const t = s.tris;
  for (let i = 0; i < t.length; i += 9) {
    const ux = t[i + 3] - t[i], uz = t[i + 5] - t[i + 2], vx = t[i + 6] - t[i], vz = t[i + 8] - t[i + 2];
    const ny = uz * vx - ux * vz; if (Math.abs(ny) < 1e-3 || (ny > 0) !== up) continue; area += Math.abs(ny) / 2;
    T.push([id(t[i], t[i + 2]), id(t[i + 3], t[i + 5]), id(t[i + 6], t[i + 8])]);
  }
  const edges = new Map<string, { a: number; b: number; n: number }>();
  for (const q of T) for (let k = 0; k < 3; k++) {
    const a = q[k], b = q[(k + 1) % 3]; if (a === b) continue;
    // Split at vertices lying on the edge so T-junctions cancel.
    const A = pts[a], B = pts[b], L = Math.hypot(B[0] - A[0], B[1] - A[1]); const on: [number, number][] = [[0, a], [1, b]];
    for (let v = 0; v < pts.length; v++) { if (v === a || v === b) continue; const px = pts[v][0] - A[0], pz = pts[v][1] - A[1]; const u = (px * (B[0] - A[0]) + pz * (B[1] - A[1])) / (L * L); if (u <= 0 || u >= 1) continue; if (Math.abs(px * (B[1] - A[1]) - pz * (B[0] - A[0])) / L < tol) on.push([u, v]); }
    on.sort((m, n) => m[0] - n[0]);
    for (let m = 0; m + 1 < on.length; m++) { const c = on[m][1], d = on[m + 1][1]; if (c === d) continue; const k = c < d ? `${c},${d}` : `${d},${c}`; const q = edges.get(k) ?? { a: Math.min(c, d), b: Math.max(c, d), n: 0 }; q.n += c < d ? 1 : -1; edges.set(k, q); }
  }
  const next = new Map<number, number[]>(); for (const { a, b, n } of edges.values()) for (let i = 0; i < Math.abs(n); i++) { const [f, t] = n > 0 ? [a, b] : [b, a]; (next.get(f) ?? next.set(f, []).get(f)!).push(t); }
  const loops: P2[][] = [];
  for (const start of [...next.keys()]) while (next.get(start)?.length) {
    const ring: number[] = []; let c = start, prev = -1, ok = false;
    for (let g = 0; g < 5000; g++) {
      const o = next.get(c); if (!o?.length) break; let bi = 0;
      if (o.length > 1 && prev >= 0) { const d0 = Math.atan2(pts[c][1] - pts[prev][1], pts[c][0] - pts[prev][0]); let best = Infinity; o.forEach((w, i) => { let d = Math.atan2(pts[w][1] - pts[c][1], pts[w][0] - pts[c][0]) - d0; d = ((d + 3 * Math.PI) % (2 * Math.PI)); if (d < best) { best = d; bi = i; } }); }
      const nx = o.splice(bi, 1)[0]; ring.push(c); prev = c; c = nx; if (c === start) { ok = true; break; }
    }
    if (ok && ring.length > 2) { const R = clean(ring.map(i => pts[i])); if (R.length > 2 && Math.abs(ringArea(R)) > 0.3) loops.push(R); }
  }
  return { loops: loops.sort((a, b) => Math.abs(ringArea(b)) - Math.abs(ringArea(a))), area };
}
/** Drop collinear points (2 cm tolerance). */
export function clean(r: P2[]): P2[] {
  let ch = true; while (ch && r.length > 3) { ch = false; for (let i = 0; i < r.length; i++) { const a = r[(i + r.length - 1) % r.length], b = r[i], c = r[(i + 1) % r.length]; const L = Math.hypot(c[0] - a[0], c[1] - a[1]); if (L < 1e-6 || Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / L < 0.02) { r = r.filter((_, k) => k !== i); ch = true; break; } } }
  return r;
}
