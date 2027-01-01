// The small map: one SVG in scene metres, drawn from the same data as the scene. Styled by classes in src/ui.css.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'; import { OUT, type Build } from '../lib/context.ts'; import { config, inRing } from '../lib/geo.ts'; import type { Camera, P2 } from '../../contracts/types.ts';
const U = 2; // drawing units per metre: whole numbers then resolve to half a metre, which keeps the file small
/** Drops points closer than `tol` metres to the line through their neighbours (Douglas-Peucker). */
function thin(p: P2[], tol: number): P2[] {
  if (p.length < 3) return p;
  const [a, b] = [p[0], p[p.length - 1]], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); let far = 0, at = 0;
  for (let i = 1; i < p.length - 1; i++) { const d = l < 1e-6 ? Math.hypot(p[i][0] - a[0], p[i][1] - a[1]) : Math.abs((p[i][0] - a[0]) * dz - (p[i][1] - a[1]) * dx) / l; if (d > far) { far = d; at = i; } }
  return far <= tol ? [a, b] : [...thin(p.slice(0, at + 1), tol).slice(0, -1), ...thin(p.slice(at), tol)];
}
/** SVG path with relative whole-number steps. */
function path(lines: P2[][], close: boolean, tol = 0.5): string {
  let d = '';
  for (const l of lines) {
    const q = thin(l, tol).map(p => [Math.round(p[0] * U), Math.round(p[1] * U)]); if (close && q.length < 4) continue;
    d += `M${q[0][0]} ${q[0][1]}l`; const s: string[] = [];
    for (let i = 1; i < q.length - (close ? 1 : 0); i++) { const x = q[i][0] - q[i - 1][0], z = q[i][1] - q[i - 1][1]; if (x || z) s.push(`${x}${z < 0 ? '' : ' '}${z}`); }
    d += s.join(' ').replace(/ -/g, '-') + (close ? 'z' : '');
  }
  return d;
}
const SHORT: [RegExp, string][] = [[/ Northwest$/, ''], [/Avenue$/, 'Ave'], [/Street$/, 'St'], [/Place$/, 'Pl']];
export async function run(c: Build) {
  const a = c.area, { x0, x1, z0, z1 } = a.config.area; const cams: Camera[] = JSON.parse(readFileSync('contracts/cameras.json', 'utf8'));
  // Landmarks: their building, else their mapped outline, else what their first fixed camera looks at.
  const mid = (r: P2[]): P2 => { const X = r.map(p => p[0]), Z = r.map(p => p[1]); return [(Math.min(...X) + Math.max(...X)) / 2, (Math.min(...Z) + Math.max(...Z)) / 2]; };
  const pins = config.landmarks.map((l: any) => { const b = a.buildings.find((q: any) => q.landmark === l.id), o = a.areas.find((q: any) => q.id === l.osm), v = cams.find(q => q.id === l.id + '-1'); const at: P2 = b ? b.c : o ? mid(o.pts) : v ? [v.look[0], v.look[2]] : [0, 0]; return { id: l.id, name: l.name, at }; });
  const [cx, cz] = (pins[0]?.at ?? [0, 0]).map((v: number) => Math.round(v)); // centred on the first landmark, so the circle sits in the middle of the round map
  const R = Math.ceil(Math.max(...[[x0, z0], [x1, z0], [x0, z1], [x1, z1]].map(([x, z]) => Math.hypot(x - cx, z - cz)))) - 6;
  const seen = (r: P2[]) => r.some(p => Math.hypot(p[0] - cx, p[1] - cz) < R + 4); const rings = (l: any[]) => l.flatMap(q => q.rings as P2[][]).filter(seen);
  const roads = rings(a.roads.filter((r: any) => /^(Road|Intersection)$/.test(r.kind))), alleys = rings(a.roads.filter((r: any) => r.kind === 'Alley')), islands = rings(a.roads.filter((r: any) => /Median|Traffic Island/.test(r.kind) && !/Hidden/.test(r.kind)));
  const parks = a.areas.filter((q: any) => /park|garden/.test(q.tags.leisure ?? '') && seen(q.pts)).map((q: any) => q.pts as P2[]), water = a.areas.filter((q: any) => q.tags.natural === 'water' && seen(q.pts)).map((q: any) => q.pts as P2[]);
  const walks = a.paths.filter((w: any) => /footway|path|pedestrian/.test(w.tags.highway ?? '') && !/crossing|sidewalk/.test(w.tags.footway ?? '') && w.pts.every((p: P2) => parks.some((r: P2[]) => inRing(p[0], p[1], r)))).map((w: any) => w.pts as P2[]);
  const marked = new Set(config.landmarks.map((l: any) => l.id)); const own = a.buildings.filter((b: any) => b.desc === 'Building');
  const near = new Set(own.map((b: any) => b.id)); const beyond = a.surround.filter((b: any) => !near.has(b.id));

  // Street names, each on a straight stretch away from the others.
  const ways = a.paths.filter((w: any) => w.tags.name && /^(primary|secondary|tertiary|residential)$/.test(w.tags.highway) && w.tags.tunnel !== 'yes' && !/Circle/.test(w.tags.name)); const names = [...new Set<string>(ways.map((w: any) => w.tags.name))].sort();
  const placed: { x: number; z: number; l: number }[] = []; let labels = ''; const through = (n: string) => /Avenue|^(P|Q|19th|20th|18th) /.test(n);
  for (const n of names.sort((p, q) => +through(q) - +through(p) || (p < q ? -1 : 1))) {
    const text = SHORT.reduce((s, [r, t]) => s.replace(r, t), n), half = text.length * 3.6; const S: { x: number; z: number; a: number }[] = [];
    for (const w of ways) if (w.tags.name === n) for (let i = 0; i + 1 < w.pts.length; i++) { const [p, q] = [w.pts[i], w.pts[i + 1]], l = Math.hypot(q[0] - p[0], q[1] - p[1]); let g = Math.atan2(q[1] - p[1], q[0] - p[0]); if (g > Math.PI / 2 - 0.01) g -= Math.PI; if (g <= -Math.PI / 2 - 0.01) g += Math.PI; for (let d = 0; d < l; d += 4) S.push({ x: p[0] + ((q[0] - p[0]) * d) / l, z: p[1] + ((q[1] - p[1]) * d) / l, a: g }); }
    const turn = (p: number, q: number) => { const d = Math.abs(p - q) % Math.PI; return Math.min(d, Math.PI - d); }; const got: P2[] = [];
    for (let k = 0; k < (/Avenue/.test(n) ? 2 : 1); k++) {
      let best = null as null | { x: number; z: number; a: number }, bs = 0;
      for (const s of S) {
        const ux = Math.cos(s.a), uz = Math.sin(s.a); if (Math.hypot(s.x - cx, s.z - cz) + half * 0.8 > R - 14 || Math.hypot(s.x - cx, s.z - cz) < 84) continue;
        // Divided avenues: sit in the middle of the two carriageways. Both ends must still be on the street.
        const side = S.filter(q => turn(q.a, s.a) < 0.2 && Math.abs((q.x - s.x) * ux + (q.z - s.z) * uz) < 5 && Math.abs((q.x - s.x) * -uz + (q.z - s.z) * ux) < 24).map(q => (q.x - s.x) * -uz + (q.z - s.z) * ux); const off = (Math.min(...side) + Math.max(...side)) / 2; const x = s.x - uz * off, z = s.z + ux * off;
        if (![-1, 1].every(e => S.some(q => Math.hypot(q.x - (s.x + ux * half * e), q.z - (s.z + uz * half * e)) < 9))) continue;
        const gap = Math.min(200, ...placed.map(q => Math.hypot(q.x - x, q.z - z) - q.l - half), ...pins.map((q: any) => Math.hypot(q.at[0] - x, q.at[1] - z) - half * 0.6 - 12)); if (gap < 3 || got.some(q => Math.hypot(q[0] - x, q[1] - z) < 200)) continue;
        const score = Math.min(gap, 45) + 30 - Math.abs(Math.hypot(x - cx, z - cz) - 200) * 0.2 + 1; if (score > bs) { bs = score; best = { x, z, a: s.a }; }
      }
      if (!best) break; got.push([best.x, best.z]); placed.push({ x: best.x, z: best.z, l: half }); labels += `<text transform="translate(${Math.round(best.x * U)} ${Math.round(best.z * U)}) rotate(${((best.a * 180) / Math.PI).toFixed(1)})">${text}</text>`;
    }
  }
  const P = (cls: string, d: string) => (d ? `<path class="${cls}" d="${d}"/>\n` : '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${(cx - R) * U} ${(cz - R) * U} ${2 * R * U} ${2 * R * U}" data-units="${U}" data-area="${[x0, z0, x1, z1].map(v => v.toFixed(1)).join(' ')}">
${P('m-alley', path(alleys, true, 0.8))}${P('m-road', path(roads, true))}${P('m-island', path(islands.filter((r: P2[]) => !parks.some((q: P2[]) => inRing(r[0][0], r[0][1], q))), true))}${P('m-park', path(parks, true))}${P('m-walk', path(walks, false))}${P('m-far', path(rings(beyond), true, 1.2))}${P('m-building', path(rings(own.filter((b: any) => !marked.has(b.landmark))), true, 0.6))}${P('m-landmark', path(rings(own.filter((b: any) => marked.has(b.landmark))), true))}${P('m-water', path(water, true, 0.2))}<g class="m-names">${labels}</g>
${pins.map((p: any, i: number) => `<g class="m-pin" data-landmark="${p.id}" transform="translate(${Math.round(p.at[0] * U)} ${Math.round(p.at[1] * U)})"><g><circle r="10"/><text y="4.4">${i + 1}</text></g></g>`).join('\n')}
</svg>\n`;
  mkdirSync(OUT + 'map', { recursive: true }); writeFileSync(OUT + 'map/map.svg', svg); console.log('map.svg', (svg.length / 1e3).toFixed(1), 'kB,', names.length, 'streets,', placed.length, 'names'); c.entries.push({ file: 'map/map.svg', role: 'map' });
}
