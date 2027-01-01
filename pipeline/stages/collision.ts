// Walking surface plus flat obstacles: building outlines as segments, tree trunks and poles as circles.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'; import { OUT, type Build } from '../lib/context.ts';
/** Heights without loss, a quarter of the size. Each is predicted by the plane through its three neighbours to the west and north. One byte then holds the miss
 * (0 to 126: 1, -1, 2, -2 ...), a run of up to 128 exact hits (128 to 255), or 127 for a jump, whose height follows the bytes, two bytes each. Read by unpackHeights in src/controller.ts. */
export function packHeights(d: Int16Array, w: number, h: number): Buffer {
  const out: number[] = [], far: number[] = []; let run = 0; const flush = () => { for (; run > 0; run -= 128) out.push(127 + Math.min(run, 128)); run = 0; };
  for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) { const p = (i ? d[k - 1] : 0) + (j ? d[k - w] : 0) - (i && j ? d[k - w - 1] : 0), r = d[k] - p; if (!r) { run++; continue; } flush(); const s = r < 0 ? -r * 2 : r * 2 - 1; if (s < 127) out.push(s); else { out.push(127); far.push(d[k] & 255, (d[k] >> 8) & 255); } } flush(); const head = Buffer.alloc(4); head.writeUInt32LE(out.length); return Buffer.concat([head, Buffer.from(out), Buffer.from(far)]);
}
export async function run(c: Build) { const m = JSON.parse(readFileSync('data/derived/surface.json', 'utf8')), q = readFileSync('data/derived/surface.bin'), d = new Int16Array(q.buffer.slice(q.byteOffset, q.byteOffset + q.length)); const bin = packHeights(d, m.w, m.h);
  writeFileSync(OUT + 'collision.bin', bin); const trees = JSON.parse(readFileSync(OUT + 'trees/trees.json', 'utf8')), props = JSON.parse(readFileSync(OUT + 'props/props.json', 'utf8'));
  const segs: number[][] = []; for (const b of c.area.buildings) if (b.desc === 'Building') for (const r of b.rings) r.forEach((p: number[], i: number) => { const n = r[(i + 1) % r.length]; segs.push([p[0], p[1], n[0], n[1]]); });
  // Railings and low walls come from the ground stage and from landmarks; the fifth number marks them as not part of an outline.
  const more = ['data/derived/ground-segs.json', ...c.area.config ? ['fountain', 'patterson', 'dupont-building', 'whittemore', 'metro-q', 'gardens'].map(i => `data/derived/landmark-${i}-segs.json`) : []].filter(f => existsSync(f)).flatMap(f => JSON.parse(readFileSync(f, 'utf8'))).map((q: number[]) => [q[0], q[1], q[2], q[3], 1]);
  writeFileSync(OUT + 'collision.json', JSON.stringify({ surface: m, segs: [...segs, ...(props.segs ?? []), ...more], circles: [...trees.map((t: any) => [t.x, t.z, Math.min(0.42, t.r ?? 0.12 + t.scale * 0.1)]), ...props.obstacles] })); c.entries.push({ file: 'collision.bin', role: 'collision' }, { file: 'collision.json', role: 'collision' }); }
