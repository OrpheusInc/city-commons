// Chooses a facade type and floor count. data/overrides.json wins: { "<building id>": { "type": "...", "floors": n, ...facade options } }
import { readFileSync } from 'node:fs'; import type { Building, FacadeType } from '../../contracts/types.ts'; import { rng } from './geo.ts';
export const overrides: Record<string, any> = JSON.parse(readFileSync('data/overrides.json', 'utf8'));
export function classify(b: Building): FacadeType {
  const o = overrides[b.id]?.type; if (o) return o; const t = b.tags ?? {}, h = b.height ?? 10, r = rng(b.id)();
  if (t.building === 'apartments') return h > 17 ? 'apartment' : 'rowhouse-brick'; if (t.building === 'office' || t.building === 'commercial') return h > 17 ? (r < 0.5 ? 'office-mid' : 'office-modern') : 'rowhouse-stone';
  if (h > 24 && b.area > 500) return r < 0.5 ? 'office-mid' : 'office-modern'; if (h > 19 && b.area > 300) return 'apartment'; if (b.area > 380 && h < 20) return 'mansion'; return r < 0.68 ? 'rowhouse-brick' : 'rowhouse-stone';
}
export function floorsOf(b: Building, H: number, type: FacadeType) { const o = overrides[b.id]?.floors ?? Number(b.tags?.['building:levels']); const per = type.startsWith('office') ? 3.7 : type === 'apartment' ? 3.2 : type === 'mansion' ? 4.1 : 3.6; return o && H / o > 2.5 && H / o < 6 ? Math.round(o) : Math.max(1, Math.round((H - 0.6) / per)); }
