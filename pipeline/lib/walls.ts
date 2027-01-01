// Splits a building outline into facade walls and draws walls with openings, roofs and internal step walls.
import type { Building, Opening, Wall, V3, P2, Rgb } from '../../contracts/types.ts';
import { ringArea, ringDist, segDist } from './geo.ts';
import type { MeshBuilder } from './mesh.ts';
import type { MaterialName } from '../../contracts/materials.ts';
/** Highest roof height (scene y) at x,z, or null outside the solid. */
export function roofAt(b: Building, x: number, z: number): number | null {
  const t = b.solid; let best: number | null = null;
  for (let i = 0; i < t.length; i += 9) { const d = (t[i + 5] - t[i + 8]) * (t[i] - t[i + 6]) + (t[i + 6] - t[i + 3]) * (t[i + 2] - t[i + 8]); if (Math.abs(d) < 1e-6) continue; const u = ((t[i + 5] - t[i + 8]) * (x - t[i + 6]) + (t[i + 6] - t[i + 3]) * (z - t[i + 8])) / d, v = ((t[i + 8] - t[i + 2]) * (x - t[i + 6]) + (t[i] - t[i + 6]) * (z - t[i + 8])) / d; if (u < -1e-4 || v < -1e-4 || u + v > 1.0001) continue; const y = u * t[i + 1] + v * t[i + 4] + (1 - u - v) * t[i + 7]; if (best === null || y > best) best = y; }
  return best === null ? null : best + b.ground;
}
export interface Ctx { near(x: number, z: number, r: number): Building[]; streetAt(x: number, z: number): string | undefined; isPublic(x: number, z: number): boolean; surfaceY(x: number, z: number): number }
export function wallsOf(b: Building, c: Ctx): (Wall & { profile: P2[] })[] {
  const out: (Wall & { profile: P2[] })[] = []; let index = 0;
  b.rings.forEach((r, ri) => { const pos = ringArea(r) > 0; const ccw = (ri === 0) === pos; // after this, walking a->b keeps the inside on the right in x/z (left seen from outside)
    const R = ccw ? [...r].reverse() : r;
    for (let i = 0; i < R.length; i++) { const a = R[i], q = R[(i + 1) % R.length]; const L = Math.hypot(q[0] - a[0], q[1] - a[1]); if (L < 0.02) continue; const u: P2 = [(q[0] - a[0]) / L, (q[1] - a[1]) / L]; const n: P2 = [-u[1], u[0]];
      const N = Math.max(2, Math.ceil(L / 0.4)); const ys: number[] = []; for (let k = 0; k <= N; k++) { const s = Math.min(L - 0.04, Math.max(0.04, (k / N) * L)); let y: number | null = null; for (const d of [0.08, 0.2, 0.4]) { y = roofAt(b, a[0] + u[0] * s - n[0] * d, a[1] + u[1] * s - n[1] * d); if (y !== null) break; } ys.push(y ?? ys.at(-1) ?? b.ground + (b.height ?? 3)); }
      let s0 = 0; for (let k = 1; k <= N + 1; k++) { if (k <= N && Math.abs(ys[k] - ys[k - 1]) < 0.7) continue; const x0 = s0 === 0 ? 0 : ((s0 - 0.5) / N) * L, x1 = k > N ? L : ((k - 0.5) / N) * L; const A: P2 = [a[0] + u[0] * x0, a[1] + u[1] * x0], B: P2 = [a[0] + u[0] * x1, a[1] + u[1] * x1]; const seg = ys.slice(s0, k); const len = x1 - x0; const mid: P2 = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
        const prof: P2[] = seg.map((y, j) => [seg.length > 1 ? (j / (seg.length - 1)) * len : 0, y]); if (prof.length === 1) prof.push([len, prof[0][1]]); const P: P2[] = [prof[0]]; for (let j = 1; j < prof.length - 1; j++) { const p = P.at(-1)!, nx = prof[j + 1]; const e = p[1] + ((nx[1] - p[1]) * (prof[j][0] - p[0])) / (nx[0] - p[0] || 1); if (Math.abs(e - prof[j][1]) > 0.04) P.push(prof[j]); } P.push(prof.at(-1)!);
        let kind: Wall['kind'] = 'rear', street: string | undefined; if (c.near(mid[0] + n[0] * 0.5, mid[1] + n[1] * 0.5, 0.45).some(o => o !== b)) kind = 'party'; else for (let d = 1; d < 16; d += 1) { const x = mid[0] + n[0] * d, z = mid[1] + n[1] * d; if (c.near(x, z, 0).length) { if (d < 4) kind = 'side'; break; } if (c.isPublic(x, z)) { kind = 'street'; street = c.streetAt(x, z); break; } }
        out.push({ a: A, b: B, len, u, n, y0: b.groundMin - 0.6, g: c.surfaceY(mid[0] + n[0] * 0.4, mid[1] + n[1] * 0.4), top: Math.min(...seg), kind, index: index++, street, profile: P }); s0 = k; } } });
  return out;
}
const at = (w: Wall, x: number, y: number, o = 0): V3 => [w.a[0] + w.u[0] * x + w.n[0] * o, y, w.a[1] + w.u[1] * x + w.n[1] * o];
/** Point on a wall: x metres from the left end, y metres above wall.g, o metres out. */
export const wallPoint = (w: Wall, x: number, y: number, o = 0): V3 => at(w, x, w.g + y, o);
/** Wall face from height yA to yB (metres above wall.g; yA may be negative) with rectangular holes, reveals and glass. */
export function wallFace(mb: MeshBuilder, mat: MaterialName, w: Wall, yA: number, yB: number, open: Opening[] = [], o: { shell?: number; reveal?: MaterialName; x0?: number; x1?: number; out?: number } = {}) {
  const X0 = o.x0 ?? 0, X1 = o.x1 ?? w.len, off = o.out ?? 0; const O = open.filter(q => q.w > 0.05 && q.h > 0.05 && q.x >= X0 - 1e-6 && q.x + q.w <= X1 + 1e-6 && q.y >= yA - 1e-6 && q.y + q.h <= yB + 1e-6);
  const draw = () => { const ys = [...new Set([yA, yB, ...O.flatMap(q => [q.y, q.y + q.h])])].sort((a, b) => a - b); for (let j = 0; j + 1 < ys.length; j++) { const a = ys[j], b = ys[j + 1]; if (b - a < 1e-4) continue; const m = (a + b) / 2; const cut = O.filter(q => q.y < m && q.y + q.h > m).sort((p, q) => p.x - q.x); let x = X0; for (const q of [...cut, { x: X1, w: 0 } as Opening]) { if (q.x - x > 1e-4) mb.quad(mat, at(w, x, w.g + a, off), at(w, q.x, w.g + a, off), at(w, q.x, w.g + b, off), at(w, x, w.g + b, off)); x = Math.max(x, q.x + q.w); } } };
  if (o.shell) mb.shell(o.shell, draw); else draw();
  const rm = o.reveal ?? mat; for (const q of O) { if (q.fill === false) continue; const d = -(q.depth ?? 0.18) + off, a = w.g + q.y, b = a + q.h, l = q.x, r = q.x + q.w;
    mb.quad(rm, at(w, l, a, off), at(w, l, a, d), at(w, l, b, d), at(w, l, b, off)); mb.quad(rm, at(w, r, a, d), at(w, r, a, off), at(w, r, b, off), at(w, r, b, d)); mb.quad(rm, at(w, l, b, d), at(w, r, b, d), at(w, r, b, off), at(w, l, b, off)); mb.quad(rm, at(w, l, a, off), at(w, r, a, off), at(w, r, a, d), at(w, l, a, d)); mb.quad((q.glass ?? 'glass') as MaterialName, at(w, l, a, d), at(w, r, a, d), at(w, r, b, d), at(w, l, b, d)); }
}
/** Wall above its lowest top, following the roof profile. */
export function wallCap(mb: MeshBuilder, mat: MaterialName, w: Wall & { profile?: P2[] }, id: number) { if (!w.profile) return; mb.shell(id, () => { for (let i = 0; i + 1 < w.profile!.length; i++) { const [x0, y0] = w.profile![i], [x1, y1] = w.profile![i + 1]; const A = at(w, x0, w.top), B = at(w, x1, w.top); if (y1 - w.top > 0.005) mb.tri(mat, A, B, at(w, x1, y1)); if (y0 - w.top > 0.005) mb.tri(mat, A, at(w, x1, y1), at(w, x0, y0)); } }); }
/** Roof planes and internal step walls from the source solid. roof may choose a material from height and slope (ny). */
/** True when a solid's triangles face outward. Most of the city's solids are wound inside out, so each one is tested by its signed volume. */
const outward = (t: ArrayLike<number>) => { let v = 0; for (let i = 0; i < t.length; i += 9) { const q = (k: number) => [t[i + k] - t[0], t[i + k + 1] - t[1], t[i + k + 2] - t[2]], [a, b, c] = [q(0), q(3), q(6)]; v += a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]); } return v > 0; };
export function roofOf(mb: MeshBuilder, b: Building, roof: MaterialName | ((y: number, ny: number) => MaterialName), step: MaterialName, tint: Rgb = [1, 1, 1], stepTint: Rgb = [1, 1, 1]) {
  const t = b.solid; const edge = (x: number, z: number) => Math.min(...b.rings.map(r => ringDist(x, z, r)));
  const order = outward(t) ? [0, 3, 6] : [0, 6, 3];
  mb.shell(b.id, () => { for (let i = 0; i < t.length; i += 9) { let P: V3[] = order.map(k => [t[i + k], t[i + k + 1] + b.ground, t[i + k + 2]] as V3); const ux = P[1][0] - P[0][0], uy = P[1][1] - P[0][1], uz = P[1][2] - P[0][2], vx = P[2][0] - P[0][0], vy = P[2][1] - P[0][1], vz = P[2][2] - P[0][2]; const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz); if (l < 1e-6) continue; const Y = ny / l;
    if (Y > 0.04) { if (Math.max(...P.map(p => p[1])) - b.ground < 0.3 && b.desc === 'Building') continue; mb.withTint(tint, () => mb.tri(typeof roof === 'function' ? roof((P[0][1] + P[1][1] + P[2][1]) / 3 - b.ground, Y) : roof, P[0], P[1], P[2])); }
    else if (Y > -0.04) { if (P.every(p => edge(p[0], p[2]) < 0.15) && edge((P[0][0] + P[1][0] + P[2][0]) / 3, (P[0][2] + P[1][2] + P[2][2]) / 3) < 0.15) continue; mb.withTint(stepTint, () => mb.tri(step, P[0], P[1], P[2])); } } });
}
export { segDist };
