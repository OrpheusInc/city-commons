// Things that lie on the ground or differ along it: brick pavements known from photos, long kerb stones, lanes laid in different years, gum and fallen leaves.
import type { P2, Rgb } from '../../contracts/types.ts'; import { rng } from '../lib/geo.ts'; import type { Edge, Face } from './planar.ts'; import { cutter, type Cutter } from './marks.ts'; import { mottle } from './plaza.ts';
/** Height of thin things laid on the surface. Near files round heights to 2 mm. */
export const ON = 0.006; /** Their material. The far files weld paving of ground materials together, and would tear it along every thin thing; this one is left out of that. */ export const THIN = 'stone-plain' as const;
/**
 * Red brick pavement on P Street, [x0, z0, x1, z1], and how far the photo behind each piece reaches.
 * South side: "the-toronto-washington-d-c.jpg" shows brick from the 20th Street kerb along the Toronto's whole P Street front, and concrete on 20th Street from the building line on.
 * North side: "james-g-blaine-mansion-2.jpg" shows brick in front of the mansion's shops, its corner with 20th Street, and the cafe yard of the glass flats as far as the drive.
 * Beyond these the pavement stays concrete: no photo with a known place shows it.
 */
const BRICK = [[-171, 11, -135, 18.35], [-176.2, -8.75, -135, 0]];
/** The cafe yard sunk into the front of the flats, behind the pavement. */
const YARD = [[-164.5, -19.8, -138.3, -8.05], [-176.1, -11.6, -162, -8]];
const box = (b: number[]): P2[] => [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]], within = (b: number[], x: number, z: number) => x > b[0] && x < b[2] && z > b[1] && z < b[3];
export const onBrick = (x: number, z: number) => BRICK.some(b => within(b, x, z));
/** Old, trodden brick: brown-grey as much as red. */ const BRICKS: Rgb = [0.62, 0.7, 0.72];
/** How clean the brick is: a paler path where people walk, soot and wet dirt at the kerb and at the foot of the walls, and slow drifts from one day's laying to the next. */
const trodden = (b: number[]) => (x: number, z: number) => { const e = Math.min(z - b[1], b[3] - z), m = mottle(x, z, 4.3, 11), f = mottle(x, z, 1.35, 12); return 0.86 + 0.2 * m + 0.2 * (f - 0.5) + 0.07 * Math.min(1, Math.max(0, (e - 1.5) / 1.5)) - 0.2 * Math.max(0, 1 - e / 1.1) * (0.5 + f) - (f > 0.72 ? 0.1 : 0); };
export function brick(add: (c: Cutter | null) => void, lows: { c: P2; t: P2; n: P2; half: number; flare: number; depth: number; ramp: boolean }[]) {
  const walk = (f: Face) => f.cls === 'sidewalk' || f.cls === 'soil' && f.area < 0.5, r = rng(2012);
  // Corners are four metres apart, so the tone drifts slowly along the street; bays laid again at other times stand out a little more.
  for (const b of BRICK) { const S = 1.3, dirt = trodden(b); for (let x = b[0]; x < b[2] - 1e-6; x += S) for (let z = b[1]; z < b[3] - 1e-6; z += S) { const q = cutter(box([x, z, Math.min(b[2], x + S), Math.min(b[3], z + S)]), 'brick-paver', walk, 7, BRICKS); if (q) { q.shade = dirt; add(q); } }
    // Bays taken up for a pipe and laid again, brick by brick, so the edge steps by half a brick. Some came back darker, some newer and redder, and a few holes were filled with mortar or asphalt.
    for (let x = b[0] + 1.5; x < b[2] - 3; x += 2.6 + r() * 4.2) { const w = 0.8 + r() * 2.6, d = 0.5 + r() * 1.7, z = Math.round((b[1] + 0.7 + r() * (b[3] - b[1] - d - 1.4)) * 10) / 10, v = r(), k: Rgb = v < 0.45 ? [0.72, 0.72, 0.75] : v < 0.8 ? [1.24, 1.2, 1.17] : [1.28, 0.98, 0.88]; let z0 = z, z1 = z + Math.round(d * 10) / 10; for (let u = Math.round(x * 10) / 10; u < x + w; u += 0.2) { z0 = Math.max(z - 0.2, Math.min(z + 0.2, z0 + Math.round((r() - 0.5) * 3) * 0.1)); z1 = Math.max(z + d - 0.2, Math.min(z + d + 0.2, z1 + Math.round((r() - 0.5) * 3) * 0.1)); const q = cutter(box([u, z0, u + 0.2, z1]), 'brick-paver', walk, 6.9, [BRICKS[0] * k[0], BRICKS[1] * k[1], BRICKS[2] * k[2]]); if (q) { q.shade = trodden(b); add(q); } } }
    for (let n = 0; n < 9; n++) { const x = Math.round((b[0] + 1 + r() * (b[2] - b[0] - 2)) * 10) / 10, z = Math.round((b[1] + 0.6 + r() * (b[3] - b[1] - 1.2)) * 10) / 10, w = r() < 0.5 ? 0.2 : 0.4, d = r() < 0.5 ? 0.2 : 0.3; add(cutter(box([x, z, x + w, z + d]), r() < 0.6 ? 'precast' : 'asphalt', walk, 6.8, r() < 0.6 ? [0.4, 0.4, 0.4] : [0.9, 0.9, 0.9])); } }
  for (const b of YARD) add(cutter(box(b), 'brick-paver', f => f.cls === 'yard' || walk(f), 7.1, BRICKS));
  // Ramps are concrete set into the brick, with a pale border where the two meet.
  for (const l of lows) if (onBrick(l.c[0] + l.n[0], l.c[1] + l.n[1]) || onBrick(...l.c)) { const P = (s: number, d: number): P2 => [l.c[0] + l.t[0] * s + l.n[0] * d, l.c[1] + l.t[1] * s + l.n[1] * d], w = l.half + l.flare; add(cutter([P(-w, 0.15), P(w, 0.15), P(l.half + 0.1, l.depth), P(-l.half - 0.1, l.depth)], 'precast', walk, 2.4, [0.57, 0.6, 0.65])); }
}
/** Kerbs are long stones. Joints stand 1.9 to 3.1 m apart, measured along the kerb over all its short surveyed pieces. `lay` draws one joint at a point, with the unit vector along the kerb. */
export function kerbJoints(curbs: Edge[], lay: (p: P2, t: P2, e: Edge) => void): number {
  const key = (p: P2) => p[0].toFixed(2) + ',' + p[1].toFixed(2), at = new Map<string, Edge[]>(); for (const e of curbs) for (const p of [e.a, e.b]) (at.get(key(p)) ?? at.set(key(p), []).get(key(p))!).push(e); const done = new Set<Edge>(); let n = 0;
  for (const e0 of curbs) { if (done.has(e0)) continue; /* back to the start of this run */ let e = e0, p = e0.a; for (let i = 0; i < 2000; i++) { const q = at.get(key(p))!; if (q.length !== 2) break; const o = q[0] === e ? q[1] : q[0]; if (o === e0) break; p = key(o.a) === key(p) ? o.b : o.a; e = o; }
    const r = rng(Math.round(p[0] * 10) * 31 + Math.round(p[1] * 10) * 17 + 70001); let next = 0.6 + r() * 2; for (;;) { done.add(e); const b = key(e.a) === key(p) ? e.b : e.a, L = Math.hypot(b[0] - p[0], b[1] - p[1]); while (next < L) { if (next > 0.05 && next < L - 0.05) { lay([p[0] + ((b[0] - p[0]) * next) / L, p[1] + ((b[1] - p[1]) * next) / L], [(b[0] - p[0]) / L, (b[1] - p[1]) / L], e); n++; } next += 1.9 + r() * 1.2; } next -= L; const q = at.get(key(b))!; if (q.length !== 2) break; const o = q[0] === e ? q[1] : q[0]; if (done.has(o)) break; p = b; e = o; } }
  return n;
}
/** A flat leaf: four corners, longer than wide. */
export const leaf = (x: number, z: number, turn: number, size: number): P2[] => { const c = Math.cos(turn) * size, s = Math.sin(turn) * size, k = 0.62; return [[x + c, z + s], [x - s * k, z + c * k], [x - c * 0.9, z - s * 0.9], [x + s * k, z - c * k]]; };
export const LEAF: Rgb[] = [[0.2, 0.12, 0.05], [0.28, 0.19, 0.07], [0.15, 0.1, 0.055], [0.2, 0.2, 0.06], [0.33, 0.24, 0.12]];
