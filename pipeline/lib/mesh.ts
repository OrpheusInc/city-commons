// Collects geometry by material and writes compressed GLB files.
import { Document, NodeIO } from '@gltf-transform/core';
import { EXTMeshGPUInstancing, EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import earcut from 'earcut';
import { writeFileSync } from 'node:fs';
import { materials, type MaterialName } from '../../contracts/materials.ts';
import type { V3, P2, Rgb } from '../../contracts/types.ts';
interface Buf { pos: number[]; nor: number[]; col: number[]; uv: number[]; bid: number[] }
interface Inst { t: number[]; r: number[]; s: number[]; c: number[] }
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v: V3): V3 => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
export class MeshBuilder {
  bufs = new Map<string, Buf>(); insts = new Map<string, Inst>(); /** Source id written on shell geometry; 0 means decoration. */ bid = 0; tint: Rgb = [1, 1, 1];
  private stack: number[][] = []; private m: number[] | null = null; // row-major 3x4
  buf(mat: MaterialName): Buf { if (!(mat in materials)) throw new Error('unknown material ' + mat); let b = this.bufs.get(mat); if (!b) this.bufs.set(mat, b = { pos: [], nor: [], col: [], uv: [], bid: [] }); return b; }
  /** Run fn with geometry marked as the building's measured shell (outside walls and roofs). */
  shell(id: number, fn: () => void) { const p = this.bid; this.bid = id; fn(); this.bid = p; }
  withTint(t: Rgb, fn: () => void) { const p = this.tint; this.tint = t; fn(); this.tint = p; }
  /** Run fn in a local frame: origin o, x axis ux, y up, z axis uz (horizontal unit vectors). */
  frame(o: V3, ux: P2, uz: P2, fn: () => void) { this.stack.push(this.m as any); const L = [ux[0], 0, uz[0], o[0], 0, 1, 0, o[1], ux[1], 0, uz[1], o[2]]; this.m = this.m ? mul(this.m, L) : L; fn(); this.m = this.stack.pop() as any; }
  private xf(p: V3): V3 { const m = this.m; return m ? [m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3], m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7], m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11]] : p; }
  private xn(p: V3): V3 { const m = this.m; return m ? [m[0] * p[0] + m[1] * p[1] + m[2] * p[2], m[4] * p[0] + m[5] * p[1] + m[6] * p[2], m[8] * p[0] + m[9] * p[1] + m[10] * p[2]] : p; }
  /** Counter-clockwise from the front. Optional normals (smooth shading) and uvs (only for uv materials). */
  tri(mat: MaterialName, a: V3, b: V3, c: V3, n?: V3[], uv?: P2[]) {
    const B = this.buf(mat); const f = n ? null : unit(cross(sub(b, a), sub(c, a))); if (f && !(Math.abs(f[0]) + Math.abs(f[1]) + Math.abs(f[2]) > 0.1)) return;
    [a, b, c].forEach((p, i) => { B.pos.push(...this.xf(p)); B.nor.push(...this.xn(n ? n[i] : f!)); B.col.push(...this.tint); B.bid.push(this.bid); if (uv) B.uv.push(...uv[i]); else B.uv.push(0, 0); });
  }
  quad(mat: MaterialName, a: V3, b: V3, c: V3, d: V3, n?: V3[], uv?: P2[]) { this.tri(mat, a, b, c, n && [n[0], n[1], n[2]], uv && [uv[0], uv[1], uv[2]]); this.tri(mat, a, c, d, n && [n[0], n[2], n[3]], uv && [uv[0], uv[2], uv[3]]); }
  /** Axis-aligned box in the current frame. skip: any of 'x-','x+','y-','y+','z-','z+' */
  box(mat: MaterialName, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, skip: string[] = []) {
    const s = new Set(skip);
    if (!s.has('z+')) this.quad(mat, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
    if (!s.has('z-')) this.quad(mat, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]);
    if (!s.has('x-')) this.quad(mat, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
    if (!s.has('x+')) this.quad(mat, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]);
    if (!s.has('y+')) this.quad(mat, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]);
    if (!s.has('y-')) this.quad(mat, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
  }
  /** Horizontal polygon with holes at height y (number or function), facing up. */
  flat(mat: MaterialName, rings: P2[][], y: number | ((x: number, z: number) => number), down = false) {
    const v: number[] = [], h: number[] = []; rings.forEach((r, i) => { if (i) h.push(v.length / 2); for (const p of r) v.push(p[0], p[1]); }); const t = earcut(v, h);
    const P = (i: number): V3 => [v[i * 2], typeof y === 'number' ? y : y(v[i * 2], v[i * 2 + 1]), v[i * 2 + 1]];
    for (let i = 0; i < t.length; i += 3) { let [a, b, c] = [P(t[i]), P(t[i + 1]), P(t[i + 2])]; const up = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]) > 0; if (up === down) [b, c] = [c, b]; this.tri(mat, a, b, c); }
  }
  /** Surface of revolution about the local y axis. profile: [radius, y] from bottom to top, seen from outside. */
  lathe(mat: MaterialName, profile: P2[], seg = 16, a0 = 0, a1 = Math.PI * 2) {
    const pn = profile.slice(1).map((p, i) => { const dr = p[0] - profile[i][0], dy = p[1] - profile[i][1], l = Math.hypot(dr, dy) || 1; return [dy / l, -dr / l]; });
    for (let j = 0; j < seg; j++) { const t0 = a0 + ((a1 - a0) * j) / seg, t1 = a0 + ((a1 - a0) * (j + 1)) / seg; const c0 = Math.cos(t0), s0 = Math.sin(t0), c1 = Math.cos(t1), s1 = Math.sin(t1);
      for (let i = 0; i + 1 < profile.length; i++) { const [r0, y0] = profile[i], [r1, y1] = profile[i + 1], [nr, ny] = pn[i]; const N = (c: number, s: number): V3 => [c * nr, ny, -s * nr];
        this.quad(mat, [r0 * c0, y0, -r0 * s0], [r0 * c1, y0, -r0 * s1], [r1 * c1, y1, -r1 * s1], [r1 * c0, y1, -r1 * s0], [N(c0, s0), N(c1, s1), N(c1, s1), N(c0, s0)]); } }
  }
  /** Extrude a 2D profile [out, up] along x from x0 to x1: cornices, sills, mouldings. Profile runs bottom to top, seen with the wall on the left. */
  moulding(mat: MaterialName, profile: P2[], x0: number, x1: number, caps = true) {
    for (let i = 0; i + 1 < profile.length; i++) { const [z0, y0] = profile[i], [z1, y1] = profile[i + 1]; this.quad(mat, [x0, y0, z0], [x1, y0, z0], [x1, y1, z1], [x0, y1, z1]); }
    if (caps) { const t = earcut(profile.flat()); for (let i = 0; i < t.length; i += 3) { const P = (k: number, x: number): V3 => [x, profile[t[i + k]][1], profile[t[i + k]][0]]; const q = profile, a = q[t[i]], b = q[t[i + 1]], c = q[t[i + 2]]; const s = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0; if (s) { this.tri(mat, P(0, x0), P(1, x0), P(2, x0)); this.tri(mat, P(0, x1), P(2, x1), P(1, x1)); } else { this.tri(mat, P(0, x0), P(2, x0), P(1, x0)); this.tri(mat, P(0, x1), P(1, x1), P(2, x1)); } } }
  }
  /** Place a shared module. ux is its x axis and uz its outward axis, both horizontal unit vectors in scene space. */
  place(module: string, p: V3, ux: P2, scale: V3 = [1, 1, 1], tint: Rgb = [1, 1, 1]) {
    let I = this.insts.get(module); if (!I) this.insts.set(module, I = { t: [], r: [], s: [], c: [] });
    const yaw = Math.atan2(-ux[1], ux[0]); I.t.push(...p); I.r.push(0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)); I.s.push(...scale); I.c.push(...tint);
  }
  get triangles() { let n = 0; for (const b of this.bufs.values()) n += b.pos.length / 9; return n; }
}
function mul(a: number[], b: number[]) { const o: number[] = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) o.push(a[i * 4] * b[j] + a[i * 4 + 1] * b[4 + j] + a[i * 4 + 2] * b[8 + j] + (j === 3 ? a[i * 4 + 3] : 0)); return o; }
/** Where copy i of a part puts point p. Cars also lean with the slope of the road, so the whole rotation counts. */
function placed(I: Inst, i: number, p: V3): V3 { const [x, y, z, w] = I.r.slice(i * 4, i * 4 + 4), v = p.map((q, k) => q * I.s[i * 3 + k]), t = cross([x, y, z], v as V3).map(q => q * 2) as V3, u = cross([x, y, z], t); return [0, 1, 2].map(k => v[k] + w * t[k] + u[k] + I.t[i * 3 + k]) as V3; }
/** One part of a mesh as it is stored: 16-bit positions in whole steps from `mid`, 8-bit normals and colours. Equal corners are joined after rounding. */
interface Piece { pos: Int16Array; nor: Int8Array; col: Uint8Array; uv: Uint16Array | Float32Array | null; bid: Uint16Array | null; index: Uint16Array; mid: V3; scale: number }
const MOST = 65535, SQUARE = 130; // corners that 16-bit numbers can count; side of the squares into which the loader divides large meshes (CELL in src/loader.ts)
type Box = { lo: number[]; hi: number[]; /** keep all 16 bits: src/trees.ts turns each leaf card by a number made from its exact middle */ fine?: boolean };
function boxOf(list: Buf[]): Box { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const b of list) for (let i = 0; i < b.pos.length; i++) { const k = i % 3, v = Math.fround(b.pos[i]); if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; } return { lo, hi }; }
/** `shared`: the box of a repeated part. Its materials hang on one node, so they use one middle and one scale, and fill the whole range of numbers (preparePanes in src/materials.ts measures glass in these units). */
function pack(b: Buf, name: string, shared?: Box): Piece[] {
  const n = b.pos.length / 3, { lo, hi } = shared ?? boxOf([b]); const size = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2], 1e-3);
  // Steps of 1 mm or finer where the part is small enough; across a whole tile about 4 mm. Smaller steps would only add bytes.
  const most = shared ? (shared.fine || size > 16 ? 32767 : 8191) : 0, wide = shared ? Math.floor(32767 / most) : 1, step = shared ? size / 2 / most : Math.max(size / 65000, Math.min(0.001, size / 16384)), mid0 = lo.map((v, k) => (v + hi[k]) / 2), P = new Int32Array(n * 3); for (let i = 0; i < n * 3; i++) P[i] = Math.round((Math.fround(b.pos[i]) - mid0[i % 3]) / step);
  const N = new Int8Array(n * 3), C = new Uint8Array(n * 3); for (let i = 0; i < n * 3; i++) { N[i] = Math.max(-127, Math.min(127, Math.round(b.nor[i] * 127))); C[i] = Math.max(0, Math.min(255, Math.round(b.col[i] * 127.5))); }
  let uv: Uint16Array | Float32Array | null = null; if ((materials as any)[name].uv) { let a = 1e9, z = -1e9; for (const v of b.uv) { if (v < a) a = v; if (v > z) z = v; } uv = a >= 0 && z <= 1 ? Uint16Array.from(b.uv, v => Math.round(v * 65535)) : Float32Array.from(b.uv); }
  // Join equal corners. Window glass joins only corners that were equal before rounding: its rooms are numbered by corner, and a new order would give every window another curtain.
  const glass = name.startsWith('glass'), bits = glass ? [b.pos, b.nor, b.col].map(a => new Uint32Array(Float32Array.from(a).buffer)) : [], exact = (p: number, o: number) => bits.every(a => a[p] === a[o] && a[p + 1] === a[o + 1] && a[p + 2] === a[o + 2]);
  const H = new Int32Array(1 << Math.ceil(Math.log2(n * 2 + 2))).fill(-1), mask = H.length - 1, of = new Uint32Array(n), first: number[] = []; for (let i = 0; i < n; i++) { const o = i * 3; let h = Math.imul(P[o], 73856093) ^ Math.imul(P[o + 1], 19349663) ^ Math.imul(P[o + 2], 83492791) ^ Math.imul(N[o] + N[o + 1] * 256 + N[o + 2] * 65536, 2654435761) ^ Math.imul(C[o] + C[o + 1] * 256 + C[o + 2] * 65536, 1597334677); h ^= h >>> 15; for (h &= mask; ; h = (h + 1) & mask) { const q = H[h]; if (q < 0) { H[h] = i; of[i] = first.length; first.push(i); break; } const p = q * 3; if ((!glass || exact(p, o)) && P[p] === P[o] && P[p + 1] === P[o + 1] && P[p + 2] === P[o + 2] && N[p] === N[o] && N[p + 1] === N[o + 1] && N[p + 2] === N[o + 2] && C[p] === C[o] && C[p + 1] === C[o + 1] && C[p + 2] === C[o + 2] && b.bid[q] === b.bid[i] && (!uv || (uv[q * 2] === uv[i * 2] && uv[q * 2 + 1] === uv[i * 2 + 1]))) { of[i] = of[q]; break; } } }
  // Faces that rounding has closed are gone, and so are second copies of a face.
  const faces: number[] = [], had = new Set<string>(); for (let t = 0; t < n; t += 3) { const [i, j, k] = [of[t], of[t + 1], of[t + 2]]; if (i === j || j === k || k === i) continue; const s = i < j && i < k ? `${i},${j},${k}` : j < k ? `${j},${k},${i}` : `${k},${i},${j}`; if (had.has(s) && !glass) continue; had.add(s); faces.push(t); } const groups: number[][] = [];
  const split = (list: number[], x: number, z: number, w: number) => { const used = new Set<number>(); let fits = true; for (const t of list) { used.add(of[t]); used.add(of[t + 1]); used.add(of[t + 2]); if (used.size > MOST) { fits = false; break; } } if (fits) { groups.push(list); return; }
    const cells = new Map<number, number[]>(); for (const t of list) { const cx = (b.pos[t * 3] + b.pos[t * 3 + 3] + b.pos[t * 3 + 6]) / 3, cz = (b.pos[t * 3 + 2] + b.pos[t * 3 + 5] + b.pos[t * 3 + 8]) / 3, k = (Math.floor((cx - x) / w) + 512) * 4096 + Math.floor((cz - z) / w) + 512; (cells.get(k) ?? cells.set(k, []).get(k)!).push(t); } if (cells.size === 1 && w < 0.5) { const half = list.length >> 1; split(list.slice(0, half), x, z, w); split(list.slice(half), x, z, w); return; }
    for (const k of [...cells.keys()].sort((p, q) => p - q)) split(cells.get(k)!, x, z, w / 2); };
  if (faces.length) split(faces, 0, 0, SQUARE);
  return groups.map(list => {
    const map = new Map<number, number>(), index = new Uint16Array(list.length * 3); let c = 0; for (const t of list) for (let k = 0; k < 3; k++) { const q = of[t + k]; let r = map.get(q); if (r === undefined) map.set(q, (r = map.size)); index[c++] = r; } const m = map.size, l = [1e9, 1e9, 1e9], g = [-1e9, -1e9, -1e9]; for (const q of map.keys()) for (let k = 0; k < 3; k++) { const v = P[first[q] * 3 + k]; if (v < l[k]) l[k] = v; if (v > g[k]) g[k] = v; } const o = l.map((v, k) => (shared ? 0 : Math.round((v + g[k]) / 2)));
    const out: Piece = { pos: new Int16Array(m * 3), nor: new Int8Array(m * 3), col: new Uint8Array(m * 4), uv: uv && new (uv.constructor as any)(m * 2), bid: b.bid.some(v => v > 0) ? new Uint16Array(m) : null, index, mid: o.map((v, k) => v * step + mid0[k]) as V3, scale: (step * 32767) / wide };
    for (const [q, r] of map) { const i = first[q]; for (let k = 0; k < 3; k++) { out.pos[r * 3 + k] = (P[i * 3 + k] - o[k]) * wide; out.nor[r * 3 + k] = N[i * 3 + k]; out.col[r * 4 + k] = C[i * 3 + k]; } out.col[r * 4 + 3] = 255; if (uv) { out.uv![r * 2] = uv[i * 2]; out.uv![r * 2 + 1] = uv[i * 2 + 1]; } if (out.bid) out.bid[r] = b.bid[i]; } return out;
  });
}
/** Write a GLB. Modules used by mb.place() are looked up in `modules` and stored once, with per-instance transforms. */
export async function writeGlb(file: string, mb: MeshBuilder, modules: Record<string, (m: MeshBuilder) => void> = {}): Promise<{ bytes: number; triangles: number; drawn: number; draws: number }> {
  await MeshoptEncoder.ready; await MeshoptDecoder.ready; const doc = new Document(); const buffer = doc.createBuffer(); const scene = doc.createScene(), parts = new Map<string, MeshBuilder>();
  for (const name of mb.insts.keys()) { const fn = modules[name]; if (!fn) throw new Error('no module ' + name); const m = new MeshBuilder(); fn(m); parts.set(name, m); }
  const mats = new Map<string, any>(); const mat = (n: string) => mats.get(n) ?? mats.set(n, doc.createMaterial(n)).get(n); let draws = 0; const acc = (t: any, a: any, norm = false) => doc.createAccessor().setType(t).setArray(a).setBuffer(buffer).setNormalized(norm);
  const prim = (name: string, q: Piece) => { draws++; const p = doc.createPrimitive().setMaterial(mat(name)).setIndices(acc('SCALAR', q.index)).setAttribute('POSITION', acc('VEC3', q.pos, true)).setAttribute('NORMAL', acc('VEC3', q.nor, true)).setAttribute('COLOR_0', acc('VEC4', q.col, true)); if (q.uv) p.setAttribute('TEXCOORD_0', acc('VEC2', q.uv, q.uv instanceof Uint16Array)); if (q.bid) p.setAttribute('_BID', acc('SCALAR', q.bid)); return p; };
  const later: (() => void)[] = []; // further pieces of a large mesh come last: src/env.ts numbers the windows by a mesh's place in the file
  for (const [name, b] of mb.bufs) if (b.pos.length) pack(b, name).forEach((q, i) => { const add = () => void scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim(name, q))).setTranslation(q.mid).setScale([q.scale, q.scale, q.scale])); if (i) later.push(add); else add(); });
  let drawn = mb.triangles; const inst = doc.createExtension(EXTMeshGPUInstancing).setRequired(true);
  for (const [name, I] of mb.insts) { const m = parts.get(name)!, count = I.t.length / 3; drawn += m.triangles * count; const A = (t: any, a: number[]) => acc(t, new Float32Array(a));
    const kept = [...m.bufs].filter(([, b]) => b.pos.length), box: Box = { ...boxOf(kept.map(q => q[1])), fine: m.bufs.has('leaves') }, list = kept.flatMap(([k, b]) => pack(b, k, box).map(q => [k, q] as const)); if (!list.length) continue; const mesh = doc.createMesh(name); for (const [k, q] of list) mesh.addPrimitive(prim(k, q)); const { mid, scale } = list[0][1], T: number[] = [], S: number[] = []; for (let i = 0; i < count; i++) { T.push(...placed(I, i, mid)); for (let k = 0; k < 3; k++) S.push(I.s[i * 3 + k] * scale); }
    const g = inst.createInstancedMesh().setAttribute('TRANSLATION', A('VEC3', T)).setAttribute('ROTATION', A('VEC4', I.r)).setAttribute('SCALE', A('VEC3', S)); if (I.c.some(v => v !== 1)) g.setAttribute('_COLOR_0', A('VEC3', I.c)); scene.addChild(doc.createNode('module:' + name).setMesh(mesh).setExtension('EXT_mesh_gpu_instancing', g)); }
  for (const add of later) add();
  return { bytes: await encode(doc, file), triangles: mb.triangles, drawn, draws };
}
/** Reads and writes this project's compressed GLB files. */
export async function glbIo(): Promise<NodeIO> { await MeshoptEncoder.ready; await MeshoptDecoder.ready; return new NodeIO().registerExtensions([EXTMeshGPUInstancing, EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder }); }
/** Compresses a finished document and writes it. Returns its size in bytes. */
export async function encode(doc: Document, file: string): Promise<number> {
  const io = await glbIo(); await doc.transform(reorder({ encoder: MeshoptEncoder }));
  doc.createExtension(KHRMeshQuantization).setRequired(true); doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  const out = await io.writeBinary(doc); writeFileSync(file, out); return out.byteLength;
}
