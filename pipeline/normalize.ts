// Raw public data -> data/derived/area.json (local metres) + terrain.bin. Deterministic.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { config, toLocal, area, inArea, tileOf, ringArea, inRing, ringDist, segDist, type P2 } from './lib/geo.ts';
import { decodeMultipatch, outline } from './lib/multipatch.ts';
import { loadDem } from './lib/terrain.ts';
const rd = (f: string) => JSON.parse(readFileSync(f, 'utf8'));
const r2 = (v: number) => Math.round(v * 1000) / 1000;
const ring = (c: number[][]): P2[] => { const r = c.map(p => toLocal(p[0], p[1]).map(r2) as P2); if (r.length > 1 && r[0][0] === r.at(-1)![0] && r[0][1] === r.at(-1)![1]) r.pop(); return r; };
const polys = (f: string) => rd(f).features.filter((q: any) => q.geometry).flatMap((q: any) => (q.geometry.type === 'Polygon' ? [q.geometry.coordinates] : q.geometry.coordinates).map((c: number[][][], i: number) => ({ id: q.properties.OBJECTID, sub: i, kind: q.properties.DESCRIPTION as string, rings: c.map(ring) })));
const lines = (f: string) => rd(f).features.filter((q: any) => q.geometry).map((q: any) => ({ id: q.properties.OBJECTID, kind: q.properties.DESC_ ?? q.properties.DESCRIPTION ?? null, pts: q.geometry.coordinates.map((p: number[]) => toLocal(p[0], p[1]).map(r2)) }));
const dem = await loadDem(); const y0 = dem(0, 0);

// Terrain grid, 1 m spacing, relative to the origin elevation, covering the area and its surroundings.
const M = config.surroundMeters, gx0 = Math.floor(area.x0 - M), gz0 = Math.floor(area.z0 - M), gw = Math.ceil(area.x1 + M) - gx0 + 1, gh = Math.ceil(area.z1 + M) - gz0 + 1;
const T = new Float32Array(gw * gh); for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) T[j * gw + i] = dem(gx0 + i, gz0 + j) - y0;
mkdirSync('data/derived', { recursive: true }); writeFileSync('data/derived/terrain.bin', Buffer.from(T.buffer));

const osm = rd(config.raw.osm).elements; const N = new Map<number, any>(osm.filter((e: any) => e.type === 'node').map((e: any) => [e.id, e]));
const ways = osm.filter((e: any) => e.type === 'way').map((w: any) => ({ id: w.id, tags: w.tags ?? {}, pts: w.nodes.map((n: number) => N.get(n)).filter(Boolean).map((n: any) => toLocal(n.lon, n.lat).map(r2) as P2) }));
const near = (w: any, m = M) => w.pts.some((p: P2) => inArea(p[0], p[1], m));
const osmB = ways.filter((w: any) => w.tags.building && w.pts.length > 3).map((w: any) => ({ ...w, ring: w.pts.slice(0, -1) }));
const cen = (r: P2[]): P2 => { let a = 0, x = 0, z = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length], c = p[0] * q[1] - q[0] * p[1]; a += c; x += (p[0] + q[0]) * c; z += (p[1] + q[1]) * c; } return [x / (3 * a), z / (3 * a)]; };
function overlap(a: P2[], b: P2[]) { const xs = a.map(p => p[0]), zs = a.map(p => p[1]); const ax = Math.min(...xs), bx = Math.max(...xs), az = Math.min(...zs), bz = Math.max(...zs); const s = Math.max(0.5, Math.sqrt((bx - ax) * (bz - az)) / 24); let n = 0, t = 0; for (let x = ax + s / 2; x < bx; x += s) for (let z = az + s / 2; z < bz; z += s) if (inRing(x, z, a)) { t++; if (inRing(x, z, b)) n++; } return t ? n / t : 0; }

function building(f: any, full: boolean) {
  const a = f.attributes, s = decodeMultipatch(f.geometry.binaryPatches), o = outline(s); if (!o.loops.length) return null;
  const R = o.loops.map(l => l.map(p => p.map(r2) as P2)); const g = R[0].map(p => dem(p[0], p[1]) - y0); const ground = g.reduce((x, y) => x + y) / g.length; const gmin = Math.min(...g);
  const H = a[config.heightField]; const c = cen(R[0]);
  const out: any = { id: a.OBJECTID, desc: a.DESCRIPTION, height: H === null ? null : r2(H), median: r2(a.MEDIAN_Z), ground: r2(ground), groundMin: r2(gmin), rings: R, area: r2(Math.abs(ringArea(R[0]))), c: c.map(r2), tile: tileOf(c[0], c[1]) };
  // Source solid in local metres; y is height above `ground`, scaled so its top equals the height field.
  const top = s.zmax - y0 - ground; const k = H && H > 1 && top > 1 ? H / top : 1;
  out.solid = s.tris.map((v, i) => r2(i % 3 === 1 ? (v - y0 - ground > 0 ? (v - y0 - ground) * k : v - y0 - ground) : v));
  if (!full) return out;
  let best: any = null, bo = 0.35; for (const w of osmB) { if (Math.hypot(w.ring[0][0] - c[0], w.ring[0][1] - c[1]) > 120) continue; const v = overlap(R[0], w.ring) * (0.5 + 0.5 * overlap(w.ring, R[0])); if (v > bo) { bo = v; best = w; } }
  if (best) { out.osm = best.id; out.tags = best.tags; }
  return out;
}
const buildings = config.raw.buildings.flatMap((f: string) => rd(f).features).map((f: any) => building(f, true)).filter(Boolean);
const ids = new Set(buildings.map((b: any) => b.id));
const surround = rd('data/raw/city/solids-surround.json').features.filter((f: any) => !ids.has(f.attributes.OBJECTID)).map((f: any) => building(f, false)).filter((b: any) => b && b.desc === 'Building');
for (const l of config.landmarks) if (l.osm) { const w = osmB.find((q: any) => q.id === l.osm); if (w) { const m = buildings.map((b: any) => [overlap(w.ring, b.rings[0]), b] as const).sort((p: any, q: any) => q[0] - p[0])[0]; m[1].landmark = l.id; console.log('landmark', l.id, 'building', m[1].id, 'overlap', m[0].toFixed(2), 'height', m[1].height); } }

const trees = rd(config.raw.trees).features.map((f: any) => { const p = f.properties, [x, z] = toLocal(f.geometry.coordinates[0], f.geometry.coordinates[1]); return { id: p.OBJECTID, x: r2(x), z: r2(z), genus: p.GENUS_NAME, species: p.SCI_NM, dbhIn: p.DBH, crownH: p.MAX_CROWN_HEIGHT ? r2(p.MAX_CROWN_HEIGHT * 0.3048) : null, crownBase: p.MIN_CROWN_BASE ? r2(p.MIN_CROWN_BASE * 0.3048) : null, crownArea: p.CROWN_AREA ? r2(p.CROWN_AREA * 0.0929) : null, condition: p.CONDITION, box: p.TBOX_STAT }; });
const pt = (f: string, k: (p: any) => any) => rd(f).features.map((q: any) => { const [x, z] = toLocal(q.geometry.coordinates[0], q.geometry.coordinates[1]); return { id: q.properties.OBJECTID, x: r2(x), z: r2(z), ...k(q.properties) }; });
// OpenStreetMap sidewalk lines sometimes clip the corner of a surveyed building. The survey is more exact, so those stretches move to 0.6 m outside the wall. Anything deeper than 3 m is left alone, because it could be a real passage.
let moved = 0; function offWalls(w: any) {
  if (w.tags.footway !== 'sidewalk') return w; const near = buildings.filter((b: any) => b.desc === 'Building' && w.pts.some((p: P2) => Math.hypot(p[0] - b.c[0], p[1] - b.c[1]) < 150)); const hit = (x: number, z: number) => near.find((b: any) => inRing(x, z, b.rings[0]) || ringDist(x, z, b.rings[0]) < 0.45);
  const pts: P2[] = []; for (let i = 0; i < w.pts.length; i++) { pts.push(w.pts[i]); const a = w.pts[i], b = w.pts[i + 1]; if (!b) break; const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.floor(L / 0.5); for (let k = 1; k < n; k++) { const x = a[0] + ((b[0] - a[0]) * k) / n, z = a[1] + ((b[1] - a[1]) * k) / n; if (hit(x, z)) pts.push([x, z]); } }
  const fixed = pts.map(([x, z]): P2 => { let q: P2 = [x, z]; for (let t = 0; t < 4; t++) { const b: any = hit(q[0], q[1]); if (!b) break; const r: P2[] = b.rings[0]; let best = Infinity, at: P2 = q; for (let i = 0; i < r.length; i++) { const u = r[i], v = r[(i + 1) % r.length], dx = v[0] - u[0], dz = v[1] - u[1], f = Math.max(0, Math.min(1, ((q[0] - u[0]) * dx + (q[1] - u[1]) * dz) / (dx * dx + dz * dz || 1))), c: P2 = [u[0] + f * dx, u[1] + f * dz], d = Math.hypot(q[0] - c[0], q[1] - c[1]); if (d < best) { best = d; at = c; } } const inside = inRing(q[0], q[1], r); if (inside && best > 3) return [x, z]; const l = best || 1, s = (inside ? 1 : -1); q = [at[0] + ((at[0] - q[0]) / l) * 0.6 * s, at[1] + ((at[1] - q[1]) / l) * 0.6 * s]; } if (q[0] !== x || q[1] !== z) moved++; return [+q[0].toFixed(3), +q[1].toFixed(3)]; });
  // Where two moved points sit on different walls, walk around the corner between them.
  const round: P2[] = []; for (const p of fixed) { const o = round.at(-1); if (o && Math.hypot(o[0] - p[0], o[1] - p[1]) < 0.02) continue; if (o) { const b: any = near.find((b: any) => [0.15, 0.3, 0.5, 0.7, 0.85].some(f => inRing(o[0] + (p[0] - o[0]) * f, o[1] + (p[1] - o[1]) * f, b.rings[0]))); if (b && !inRing(o[0], o[1], b.rings[0]) && !inRing(p[0], p[1], b.rings[0])) { const r: P2[] = b.rings[0], n = r.length, edge = (q: P2) => { let k = 0, d = Infinity; for (let i = 0; i < n; i++) { const e = segDist(q[0], q[1], r[i], r[(i + 1) % n]); if (e < d) { d = e; k = i; } } return k; }, e0 = edge(o), e1 = edge(p); const fwd: number[] = [], back: number[] = []; for (let i = e0; i !== e1; i = (i + 1) % n) fwd.push((i + 1) % n); for (let i = e0; i !== e1; i = (i + n - 1) % n) back.push(i); const long = (v: number[]) => v.reduce((t, i, k) => t + (k ? Math.hypot(r[i][0] - r[v[k - 1]][0], r[i][1] - r[v[k - 1]][1]) : 0), 0); for (const i of long(fwd) <= long(back) ? fwd : back) { const u = r[(i + n - 1) % n], v = r[i], t = r[(i + 1) % n], l0 = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1, l1 = Math.hypot(t[0] - v[0], t[1] - v[1]) || 1; let nx = (v[1] - u[1]) / l0 + (t[1] - v[1]) / l1, nz = -(v[0] - u[0]) / l0 - (t[0] - v[0]) / l1; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l; const g = inRing(v[0] + nx * 0.1, v[1] + nz * 0.1, r) ? -0.7 : 0.7; round.push([+(v[0] + nx * g).toFixed(3), +(v[1] + nz * g).toFixed(3)]); } } } round.push(p); }
  return { ...w, pts: round };
}
const out = {
  config: { id: config.id, name: config.name, area, tileGrid: config.tileGrid, y0: r2(y0) }, terrain: { x0: gx0, z0: gz0, w: gw, h: gh, step: 1 },
  buildings, surround, trees,
  parkTrees: osm.filter((e: any) => e.type === 'node' && e.tags?.natural === 'tree').map((e: any) => { const [x, z] = toLocal(e.lon, e.lat); return { id: e.id, x: r2(x), z: r2(z), ...e.tags }; }).filter((t: any) => inArea(t.x, t.z)),
  roads: polys('data/raw/city/roads.geojson'), sidewalks: polys('data/raw/city/sidewalks.geojson'), stairs: polys('data/raw/city/stairs.geojson'), tunnels: polys('data/raw/city/tunnels.geojson'),
  curbs: lines('data/raw/city/curbs.geojson'), walls: lines('data/raw/city/walls-1999.geojson'),
  lights: pt('data/raw/city/streetlights.geojson', p => ({ status: p.ASSETSTATUS, height: Number(p.POLEHEIGHT) * 0.3048, style: p.FIXTURESTYLE, pole: p.POLETYPE, arms: p.NUMBERARMS, arm: (p.ARMLENGTH1 ?? 0) * 0.3048, material: p.POLECOMPOSITION, n: p.NUMBERLIGHTS })).filter((l: any) => l.status === 'Active'),
  ramps: pt('data/raw/city/curbramps.geojson', () => ({})), signals: pt('data/raw/city/signals.geojson', p => ({ name: p.INTERSECTIONNAME })),
  paths: ways.filter((w: any) => w.tags.highway && near(w, 20)).map(offWalls), areas: ways.filter((w: any) => (w.tags.leisure || w.tags.natural || w.tags.landuse || w.tags.amenity === 'parking') && near(w, 20)),
  poi: osm.filter((e: any) => e.type === 'node' && e.tags && (e.tags.amenity || e.tags.shop || e.tags.highway || e.tags.railway || e.tags.entrance || e.tags.tourism)).map((e: any) => { const [x, z] = toLocal(e.lon, e.lat); return { id: e.id, x: r2(x), z: r2(z), tags: e.tags }; }).filter((t: any) => inArea(t.x, t.z)),
};
writeFileSync('data/derived/area.json', JSON.stringify(out));
const q = (a: any[], f = (v: any) => v) => a.filter(f).length;
console.log({ y0, buildings: buildings.length, tagged: q(buildings, b => b.tags), levels: q(buildings, b => b.tags?.['building:levels']), surround: surround.length, trees: trees.length, parkTrees: out.parkTrees.length, lights: out.lights.length, paths: out.paths.length });
console.log('trees inside buildings', trees.filter((t: any) => buildings.some((b: any) => b.rings[0].length && inRing(t.x, t.z, b.rings[0]))).length, 'trees in area', trees.filter((t: any) => inArea(t.x, t.z)).length);
console.log('sidewalk points moved off walls', moved);
