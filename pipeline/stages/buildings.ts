// One GLB per tile holding every generated building in it. Landmarks are skipped here.
import { existsSync } from 'node:fs'; import { MeshBuilder, writeGlb } from '../lib/mesh.ts'; import { OUT, type Build } from '../lib/context.ts'; import { wallsOf, wallCap, roofOf } from '../lib/walls.ts'; import { classify, floorsOf, overrides } from '../lib/classify.ts'; import { rng } from '../lib/geo.ts'; import type { Building, FacadeModule } from '../../contracts/types.ts';
const TYPES = ['rowhouse-brick', 'rowhouse-stone', 'mansion', 'apartment', 'office-mid', 'office-modern', 'custom'];
export async function loadFacades() { const F: Record<string, FacadeModule & { finish?: (b: Building, rand: () => number, o: any) => any }> = {}; for (const t of TYPES) F[t] = await import(existsSync(`pipeline/facades/${t}.ts`) ? `../facades/${t}.ts` : '../facades/plain.ts'); return F; }
export async function run(c: Build, only?: string[]) {
  const F = await loadFacades(); const tiles = new Map<string, Building[]>(); for (const b of c.area.buildings as Building[]) if (!b.landmark && b.desc === 'Building' && (!only?.length || only.includes(b.tile) || only.includes(String(b.id)))) (tiles.get(b.tile) ?? tiles.set(b.tile, []).get(b.tile)!).push(b);
  const modules: Record<string, any> = {}; for (const [t, f] of Object.entries(F)) for (const [k, v] of Object.entries(f.modules)) modules[`${t}/${k}`] = v;
  for (const [tile, list] of [...tiles].sort()) { const mb = new MeshBuilder(); const count: Record<string, number> = {};
    for (const b of list) { const type = classify(b), f = F[type], rand = rng(b.id), walls = wallsOf(b, c); count[type] = (count[type] ?? 0) + 1; const top = Math.max(...walls.map(w => w.top)); const main = walls.filter(w => w.kind === 'street').sort((p, q) => q.len * (q.top - q.g) - p.len * (p.top - p.g))[0]; const H = main ? main.top - main.g : b.height ?? 8; const o = overrides[b.id] ?? {};
      const local = Object.assign(Object.create(mb), { place: (m: string, ...r: any[]) => (mb as any).place(m.includes('/') ? m : `${type}/${m}`, ...r) }); // module names are namespaced by facade type
      f.build({ b, walls, mb: local, rand, top, floors: floorsOf(b, H, type), surfaceY: c.surfaceY, override: o });
      const fin = { wall: 'brick-red', roof: 'roof-flat', tint: [1, 1, 1], roofTint: [1, 1, 1], ...(f.finish?.(b, rng(b.id), o) ?? {}) }; mb.withTint(fin.tint, () => { for (const w of walls) wallCap(mb, fin.wall, w, b.id); }); roofOf(mb, b, fin.roof, fin.wall, fin.roofTint, fin.tint); }
    const file = `tiles/buildings-${tile}.glb`; const r = await writeGlb(OUT + file, mb, Object.fromEntries(Object.entries(modules).filter(([k]) => mb.insts.has(k)))); console.log(file, list.length, count, r); c.entries.push({ file, role: 'tile', tile }); }
}
