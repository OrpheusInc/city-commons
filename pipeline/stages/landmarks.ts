// One GLB per landmark, each written by its own file in pipeline/landmarks.
import { existsSync } from 'node:fs'; import { MeshBuilder, writeGlb } from '../lib/mesh.ts'; import { OUT, type Build } from '../lib/context.ts'; import { wallsOf, wallCap, roofOf } from '../lib/walls.ts'; import { rng, config } from '../lib/geo.ts'; import * as plain from '../facades/plain.ts'; import type { Building, LandmarkModule } from '../../contracts/types.ts';
export async function run(c: Build, only?: string[]) {
  for (const [i, l] of config.landmarks.entries()) { if (only?.length && !only.includes(l.id)) continue; const b = (c.area.buildings as Building[]).find(q => q.landmark === l.id); const mb = new MeshBuilder(), walls = b ? wallsOf(b, c) : []; const path = `pipeline/landmarks/${l.id}.ts`; let modules = {};
    if (existsSync(path)) { const m = (await import(`../landmarks/${l.id}.ts`)) as LandmarkModule; modules = m.modules ?? {}; m.build({ id: l.id, b, walls, mb, rand: rng(i + 1), surfaceY: c.surfaceY, area: c.area, emitRoof: () => b && roofOf(mb, b, 'roof-flat', 'brick-red') }); }
    else if (b) { plain.build({ b, walls, mb, rand: rng(1), top: 0, floors: 1, surfaceY: c.surfaceY, override: {} }); for (const w of walls) wallCap(mb, 'brick-red', w, b.id); roofOf(mb, b, 'roof-flat', 'brick-red'); }
    if (!mb.bufs.size) { console.log('landmark', l.id, 'not built yet'); continue; } const file = `landmarks/${l.id}.glb`; console.log(file, await writeGlb(OUT + file, mb, modules)); c.entries.push({ file, role: 'landmark', id: l.id }); }
}
