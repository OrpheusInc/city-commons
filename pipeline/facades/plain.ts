// Blockout facade: simple regular windows. Stand-in until the six real types are written.
import type { FacadeContext, Opening } from '../../contracts/types.ts';
import { wallFace } from '../lib/walls.ts';
export const modules = {};
export function build({ b, walls, mb }: FacadeContext) {
  for (const w of walls) { const open: Opening[] = []; const H = w.top - w.g; if (w.kind !== 'party' && w.len > 1.8) { const n = Math.floor((w.len - 0.6) / 2.2), s = w.len / Math.max(1, n); for (let f = 0; 1 + f * 3.3 + 1.7 < H - 0.3; f++) for (let i = 0; i < n; i++) open.push({ x: s * (i + 0.5) - 0.5, y: 1 + f * 3.3, w: 1, h: 1.7 }); } wallFace(mb, 'brick-red', w, w.y0 - w.g, H, open, { shell: b.id }); }
}
