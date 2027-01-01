// Reads the manifest's GLBs, swaps in shared materials, and keeps only the full detail near the visitor in memory (contracts/STREAMING.md).
import * as THREE from 'three/webgpu'; import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'; import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'; import { material, pending, setTextures } from './materials.ts'; import { preset } from './settings.ts'; import { arrived, findBlocks, getFile, release } from './dds.ts';
export interface Entry { file: string; role: string; tile?: string; id?: string; /** square of 125 m the file belongs to, see contracts/STREAMING.md */ cell?: string; /** x0, y0, z0, x1, y1, z1 */ box?: number[]; bytes: number }
export interface Manifest { area: string; name: string; bounds: { x0: number; x1: number; z0: number; z1: number }; landmarks: { id: string; name: string }[]; files: Entry[] }
const gltf = new GLTFLoader(); gltf.setMeshoptDecoder(MeshoptDecoder);
export async function getManifest(): Promise<Manifest> { const [m] = await Promise.all([fetch('assets/manifest.json').then(r => r.json()), findBlocks()]); setTextures(m.files.filter((f: Entry) => f.role === 'tex').map((f: Entry) => f.file)); return m; }
export const json = async (f: string) => (await fetch('assets/' + f)).json();
/** One file is unpacked at a time, so the pages of memory used for one are used again for the next. */
let turn: Promise<unknown> = Promise.resolve();
const inTurn = <T>(f: () => Promise<T>) => { const q = turn.then(f, f); turn = q.catch(() => {}); return q; };
const frames = (n = 1) => new Promise<void>(done => { const wait = () => { let go = () => { go = () => {}; clearTimeout(late); f(); }; const late = setTimeout(() => go(), 120); requestAnimationFrame(() => go()); }, f = () => (n-- > 0 ? wait() : done()); f(); }); // the timer keeps loading going in a tab that is not in front
/** Loading while the picture runs is cut into slices: after SLICE ms of work the rest waits until the next picture is drawn. Off until the first picture. */
const SLICE = 3; let from = 0, sliced = false, gap: Promise<void> | null = null;
const slice = (): Promise<void> | void => { if (!sliced) return; if (gap) return gap; if (performance.now() - from < SLICE) return; return (gap = new Promise<void>(go => { let on = true; const done = () => { if (!on) return; on = false; clearTimeout(late); gap = null; from = performance.now(); go(); }, late = setTimeout(done, 120); requestAnimationFrame(() => setTimeout(done, 0)); })); };
const CELL = 130, SMALL = 12000;
/** Gives the parts of a large mesh their own bounds, in squares of CELL metres, so each pass draws only what it can see. All parts share the same vertex and index buffers. */
function splitMesh(o: THREE.Mesh) {
  const g = o.geometry, I = g.index, P = g.getAttribute('position'); if (!I || I.count / 3 < SMALL) return; const n = I.count / 3, M = o.matrixWorld.elements, src = I.array, cells = new Map<number, number>(), of = new Uint16Array(n), sizes: number[] = [];
  const X = new Float32Array(P.count), Y = new Float32Array(P.count), Z = new Float32Array(P.count); for (let i = 0; i < P.count; i++) { X[i] = P.getX(i); Y[i] = P.getY(i); Z[i] = P.getZ(i); }
  for (let t = 0; t < n; t++) { const a = src[t * 3], b = src[t * 3 + 1], c = src[t * 3 + 2], x = (X[a] + X[b] + X[c]) / 3, y = (Y[a] + Y[b] + Y[c]) / 3, z = (Z[a] + Z[b] + Z[c]) / 3; const k = (Math.floor((M[0] * x + M[4] * y + M[8] * z + M[12]) / CELL) + 64) * 128 + Math.floor((M[2] * x + M[6] * y + M[10] * z + M[14]) / CELL) + 64; let q = cells.get(k); if (q === undefined) { cells.set(k, (q = sizes.length)); sizes.push(0); } of[t] = q; sizes[q]++; }
  if (sizes.length < 2) return; const at: number[] = []; let s = 0; for (const q of sizes) { at.push(s); s += q; } const next = at.slice(), out = new (src.constructor as any)(src.length); for (let t = 0; t < n; t++) { const d = next[of[t]]++ * 3; out[d] = src[t * 3]; out[d + 1] = src[t * 3 + 1]; out[d + 2] = src[t * 3 + 2]; } const index = new THREE.BufferAttribute(out, 1);
  sizes.forEach((count, q) => {
    const h = new THREE.BufferGeometry(); for (const k in g.attributes) h.setAttribute(k, g.attributes[k]); h.setIndex(index); h.setDrawRange(at[q] * 3, count * 3); const box = (h.boundingBox = new THREE.Box3()), v = new THREE.Vector3(); for (let i = at[q] * 3, e = i + count * 3; i < e; i++) box.expandByPoint(v.set(X[out[i]], Y[out[i]], Z[out[i]])); box.getBoundingSphere((h.boundingSphere = new THREE.Sphere()));
    if (!q) { o.geometry = h; return; } const c = new THREE.Mesh(h, o.material); c.name = o.name; c.castShadow = o.castShadow; c.receiveShadow = o.receiveShadow; c.matrixAutoUpdate = false; o.add(c); c.matrixWorld.copy(o.matrixWorld);
  });
}
/** Runs `f`, which fills graphics buffers, and sends what it writes in pieces of at most PIECE bytes, a few per frame. A large piece would leave transfer memory of its size in the page and in the graphics process for good. */
const PIECE = 1 << 18, PER_FRAME = 2 << 20; let sent = 0;
async function inPieces(renderer: any, f: () => void) {
  const queue = renderer.backend.device?.queue; if (!queue) { f(); return; } const writes: [GPUBufferLike, number, Uint8Array][] = [];
  queue.writeBuffer = (to: GPUBufferLike, at: number, d: any, from = 0, n?: number) => { const typed = ArrayBuffer.isView(d), each = typed ? ((d as any).BYTES_PER_ELEMENT ?? 1) : 1, start = (typed ? d.byteOffset : 0) + from * each; writes.push([to, at, new Uint8Array(typed ? d.buffer : d, start, n === undefined ? d.byteLength - from * each : n * each)]); }; try { f(); } finally { delete queue.writeBuffer; }
  for (const [to, at, d] of writes) for (let i = 0; i < d.length; i += PIECE) { const part = d.subarray(i, i + PIECE); queue.writeBuffer(to, at + i, part); if ((sent += part.length) >= PER_FRAME) { sent = 0; await frames(); } }
}
type GPUBufferLike = object;
/** Sends a file's buffers to the graphics chip and drops the copy in main memory at once. Buffers are registered under the array they share (d), as the renderer does, or they could not be found again when the part goes. An empty array of the same type stays behind: the renderer still reads the type. Lists that change as the camera moves (see Culler) keep theirs. */
async function upload(g: THREE.Object3D, renderer: any, keep: Set<unknown>) {
  const list: THREE.InstancedMesh[] = []; g.traverse(o => { if ((o as THREE.Mesh).isMesh) list.push(o as THREE.InstancedMesh); }); const done = new Set<ArrayBufferLike>();
  for (const m of list) if (m.isInstancedMesh) { m.computeBoundingSphere(); m.computeBoundingBox(); } // all before the first wait: while one waits, the culler may set a count to 0, and a mesh measured then would never be drawn
  for (const m of list) { for (const a of [...Object.values(m.geometry.attributes), m.geometry.index, m.instanceMatrix, m.instanceColor] as any[]) { if (!a) continue; const d = a.isInterleavedBufferAttribute ? a.data : a; if (!d.array.length || renderer._attributes.has(d)) continue; await slice(); await inPieces(renderer, () => renderer._attributes.update(d, a === m.geometry.index ? 2 : 1)); if (keep.has(a)) continue; done.add(d.array.buffer); d.array = new d.array.constructor(0); } }
  done.forEach(release);
}
/** Sends the textures that have arrived, one per frame, and lets go of the decoded pictures. `more` may hold textures loaded elsewhere. */
export const uploadTextures = (renderer: THREE.WebGPURenderer, more: THREE.Texture[] = []) => inTurn(async () => { for (const t of [...arrived.splice(0), ...more]) { const q = t.image as any; if (!q?.width) continue; await sendPicture(renderer, t); if (q instanceof HTMLImageElement) { t.image = { width: q.width, height: q.height } as any; q.src = ''; } else if (q instanceof ImageBitmap) { const small = (m: ImageBitmap) => { const s = { width: m.width, height: m.height }; m.close?.(); return s; }, all = t.mipmaps as unknown as ImageBitmap[]; t.mipmaps = all.map(small) as any; t.image = (t.mipmaps[0] ?? small(q)) as any; } await frames(); } });
/** Sends a picture and the smaller sizes that came with it in strips, one per frame, then makes any sizes that are missing. A whole picture at once would leave transfer memory of its full size in two processes. */
async function sendPicture(renderer: THREE.WebGPURenderer, t: THREE.Texture) {
  const b = renderer.backend as any, queue = b.device?.queue; if (!queue || !(t.image instanceof HTMLImageElement || t.image instanceof ImageBitmap)) { renderer.initTexture(t); return; } const all: any[][] = []; queue.copyExternalImageToTexture = (f: any, d: any, s: any) => { all.push([{ source: f.source, flipY: f.flipY }, { texture: d.texture, mipLevel: d.mipLevel, premultipliedAlpha: d.premultipliedAlpha }, s.width ?? s[0], s.height ?? s[1]]); }; try { renderer.initTexture(t); } finally { delete queue.copyExternalImageToTexture; }
  for (const [from, to, w, h] of all) for (let y = 0; y < h; y += 256) { const n = Math.min(256, h - y); queue.copyExternalImageToTexture({ ...from, origin: { x: 0, y } }, { ...to, origin: { x: 0, y: from.flipY ? h - y - n : y } }, [w, n]); if (w > 300) await frames(); }
  if (all.length && t.generateMipmaps) b.generateMipmaps(t);
}
/** Sends the tree lists. Their copies stay, because they change as the camera moves. */
export const uploadLists = (g: THREE.Object3D, renderer: any) => inTurn(async () => { const all = new Set<THREE.BufferAttribute>(); g.traverse(o => { const m = o as THREE.InstancedMesh, q = m.geometry; if (!q) return; for (const a of Object.values(q.attributes)) all.add(a as THREE.BufferAttribute); if (m.instanceMatrix) all.add(m.instanceMatrix); }); for (const a of all) await inPieces(renderer, () => renderer._attributes.update(a, 1)); });

/** Parts that repeat (windows, rails, lamps, cars) in the order: in view and near, in view, out of view but inside the moving shadow maps, the rest. The contact pass then draws only the first group, the main pass the first two, the moving shadow maps the first three, and the maps of the whole area all of them. Without this every copy in the area was drawn in every picture, and the graphics driver held about 400 MB more for the corners of triangles nobody could see. */
interface Listed { mesh: THREE.InstancedMesh; /** centre and radius of every copy in metres */ ball: Float32Array; kind: Uint8Array; data: { a: THREE.BufferAttribute; w: number }[]; near: number; seen: number; cast: number; all: number; /** where the camera stood and looked when the order was made */ at: Float32Array }
const TURN = 0.2, MOVE = 8, WORTH = 1500, NEAR = 165;
export class Culler {
  private lists: Listed[] = []; private next = 0; private f = new THREE.Vector3(); private r = new THREE.Vector3(); private u = new THREE.Vector3(); private lens = 0; /** the two axes of the shadow maps and half their width */ private ax = new Float32Array(6); private half = 300;
  /** Tells which way the sun's shadow maps lie. All orders are made again. */
  light(right: THREE.Vector3, up: THREE.Vector3, half: number) { right.toArray(this.ax, 0); up.toArray(this.ax, 3); this.half = half; this.lens = -1; }
  /** Takes on a mesh before its arrays are sent. Returns the arrays that must stay in main memory. With `later`, the list goes there and counts only from join() on. */
  add(o: THREE.InstancedMesh, later = this.lists): unknown[] {
    const g = o.geometry, each = (g.index?.count ?? g.getAttribute('position').count) / 3, own = Object.values(g.attributes).filter(a => (a as any).isInstancedBufferAttribute) as THREE.BufferAttribute[], col = o.instanceColor; if (each * o.count < WORTH || o.count < 4 || own.length || (col && (col as any).isInterleavedBufferAttribute)) return [];
    if (!g.boundingSphere) g.computeBoundingSphere(); const b = g.boundingSphere!, n = o.count, ball = new Float32Array(n * 4), m = new THREE.Matrix4(), v = new THREE.Vector3(); for (let i = 0; i < n; i++) { o.getMatrixAt(i, m); m.premultiply(o.matrixWorld); v.copy(b.center).applyMatrix4(m).toArray(ball, i * 4); ball[i * 4 + 3] = b.radius * m.getMaxScaleOnAxis(); }
    const data = [{ a: o.instanceMatrix as THREE.BufferAttribute, w: 16 }]; if (col) data.push({ a: col, w: col.itemSize }); for (const d of data) d.a.array = d.a.array.slice(); /* not shared with an array that is given back */ later.push({ mesh: o, ball, kind: new Uint8Array(n), data, near: n, seen: n, cast: n, all: n, at: new Float32Array([1e9, 0, 0, 0, 0, 0]) }); return data.map(d => d.a);
  }
  join(l: Listed[]) { this.lists.push(...l); }
  leave(l: Listed[]) { const out = new Set(l); this.lists = this.lists.filter(q => !out.has(q)); }
  /** Brings the order up to date. Each list allows for some movement, so only a few are due in any one picture; after a jump all of them are. */
  update(cam: THREE.PerspectiveCamera, renderer: any, height: number) {
    const e = cam.matrixWorld.elements, p = cam.position, { f, r, u } = this; r.set(e[0], e[1], e[2]); u.set(e[4], e[5], e[6]); f.set(-e[8], -e[9], -e[10]); const ty = Math.tan((cam.fov * Math.PI) / 360), tx = ty * cam.aspect, lens = ty * 1000 + cam.aspect, fresh = lens !== this.lens; this.lens = lens;
    const ax = Math.atan(tx) + TURN, ay = Math.atan(ty) + TURN, cx = Math.cos(ax), sx = Math.sin(ax), cy = Math.cos(ay), sy = Math.sin(ay), px = height / 2 / ty, n = this.lists.length, turn = Math.ceil(n / 10), W = this.ax, wide = this.half;
    for (let k = 0; k < n; k++) { const L = this.lists[k], A = L.at, moved = Math.hypot(A[0] - p.x, A[1] - p.y, A[2] - p.z), turned = Math.acos(Math.min(1, A[3] * f.x + A[4] * f.y + A[5] * f.z)), due = (k - this.next + n) % n < turn; if (!fresh && moved < (due ? 1.5 : MOVE * 0.9) && turned < (due ? 0.03 : TURN * 0.75)) continue; A[0] = p.x; A[1] = p.y; A[2] = p.z; A[3] = f.x; A[4] = f.y; A[5] = f.z;
      const B = L.ball, K = L.kind; let a = 0, b = 0, c = 0; for (let i = 0, j = 0; i < L.all; i++, j += 4) { const X = B[j] - p.x, Y = B[j + 1] - p.y, Z = B[j + 2] - p.z, R = B[j + 3], m = R + MOVE, z = X * f.x + Y * f.y + Z * f.z; let q = Math.abs(X * W[0] + Y * W[1] + Z * W[2]) < wide + m && Math.abs(X * W[3] + Y * W[4] + Z * W[5]) < wide + m ? 2 : 3; if (z > -m) { const h = Math.abs(X * r.x + Y * r.y + Z * r.z), w = Math.abs(X * u.x + Y * u.y + Z * u.z); if (h * cx - z * sx < m && w * cy - z * sy < m) { const d = Math.max(0.1, Math.sqrt(X * X + Y * Y + Z * Z) - MOVE), size = (R * px) / d; if (size >= 1.5) q = size < 4 || d > NEAR + R ? 1 : 0; } } K[i] = q; if (q === 0) a++; else if (q === 1) b++; else if (q === 2) c++; }
      L.near = a; L.seen = a + b; L.cast = a + b + c; this.order(L, renderer); }
    this.next = (this.next + turn) % Math.max(1, n);
  }
  private moved: number[] = [];
  /** Swaps copies that stand in the wrong group and sends the part of the lists that changed. */
  private order(L: Listed, renderer: any) {
    const { kind: K, ball: B, all: n } = L; const moved = this.moved; moved.length = 0; const swap = (i: number, j: number) => { const k = K[i]; K[i] = K[j]; K[j] = k; for (let e = 0; e < 4; e++) { const t = B[i * 4 + e]; B[i * 4 + e] = B[j * 4 + e]; B[j * 4 + e] = t; } for (const { a: q, w } of L.data) { const V = q.array; for (let e = 0; e < w; e++) { const t = V[i * w + e]; V[i * w + e] = V[j * w + e]; V[j * w + e] = t; } } moved.push(i, j); };
    for (let q = 0, from = 0; q < 3; q++) { const to = [L.near, L.seen, L.cast][q]; for (let i = from, j = to; i < to; i++) if (K[i] !== q) { while (K[j] !== q) j++; swap(i, j); } from = to; } if (!moved.length) return; moved.sort((a, b) => a - b);
    for (const { a: q, w } of L.data) { q.clearUpdateRanges(); let lo = moved[0], hi = lo; for (const i of moved) { if (i > hi + 2) { q.addUpdateRange(lo * w, (hi - lo + 1) * w); lo = i; } hi = i; } q.addUpdateRange(lo * w, (hi - lo + 1) * w); q.needsUpdate = true; renderer._attributes.update(q, 1); q.clearUpdateRanges(); }
  }
  show(what: 'near' | 'seen' | 'cast' | 'all') { for (const L of this.lists) L.mesh.count = L[what]; }
}
export const culler = new Culler();
/** Parses a file and gives its parts their shared materials. */
async function parse(file: string, bytes: ArrayBuffer): Promise<{ g: THREE.Group; all: THREE.Mesh[] }> {
  const g = (await gltf.parseAsync(bytes, '')).scene as THREE.Group; release(bytes); g.name = file; const trees = file.startsWith('trees/'), all: THREE.Mesh[] = []; g.updateMatrixWorld(true); g.traverse(o => { if ((o as THREE.Mesh).isMesh) all.push(o as THREE.Mesh); });
  for (const o of all) {
    const old = o.material as THREE.Material, glass = /glass|water|glow/.test(old.name), shade = !glass && !/asphalt|grass|sidewalk|paint|soil/.test(old.name); o.geometry.deleteAttribute('_bid'); if (!trees) { o.material = material(old.name); old.dispose(); } // trees.ts brings its own materials
    o.castShadow = shade; o.receiveShadow = !glass; o.matrixAutoUpdate = false;
  }
  return { g, all };
}
const isGlass = (o: THREE.Mesh) => /^glass/.test((o.material as THREE.Material).name);
/** Loads a file. With `place`, its buffers go straight to the graphics chip: `place` runs first on every part and may still read and change it. Parts that repeat go to `lists`, if given, and are then drawn whole until culler.join(). */
export const loadGlb = (file: string, renderer?: unknown, place?: (m: THREE.Mesh) => void, lists?: Listed[]): Promise<THREE.Group> => getFile('assets/' + file).then(b => { let bytes: ArrayBuffer | null = b; return inTurn(async () => {
  await slice(); const { g, all } = await parse(file, bytes!); bytes = null; if (!place) return g; const keep = new Set<unknown>(), detail = preset().detail;
  for (const o of all) { await slice(); const m = o as THREE.InstancedMesh; place(o); if (detail && !isGlass(o)) { if (m.isInstancedMesh) for (const a of culler.add(m, lists)) keep.add(a); else if (!lists && !file.startsWith('far/')) splitMesh(o); } }
  await slice(); await upload(g, renderer, keep); return g;
}); });

/** One square of 125 m: its full-detail files, and the simplified version that is always there. */
interface Cell { name: string; files: Entry[]; box: THREE.Box3; far: THREE.Object3D | null; near: THREE.Group | null; meshes: THREE.Mesh[]; lists: Listed[]; /** true numbers of copies and corners while the parts are drawn empty */ size: number[]; warmed: number; state: 'far' | 'loading' | 'warming' | 'ready' | 'near' | 'leaving'; want: boolean; away: number; failed: number; again: number }
export interface Hooks { /** sets up one part before it is sent */ prepare(m: THREE.Mesh): void; /** parts that are about to be drawn for the first time, and parts that go */ arrive(l: THREE.Mesh[]): void; leave(l: THREE.Mesh[]): void; /** what is drawn inside the box has changed */ changed(b: THREE.Box3): void }
/** Meshes drawn empty for the first time in one picture. Each costs the renderer about a tenth of a millisecond per pass. */
const WARM = 12, AHEAD = 0.7, JUMP = 25;
/**
 * Loads and releases the full detail by distance. A cell is either wholly far or wholly near: both changes happen between two pictures. Before a cell appears, its parts are
 * drawn empty for a few pictures, so that the renderer's own records for them are made a few at a time and not all in one picture.
 */
export class Stream {
  cells: Cell[] = []; /** files of full detail that did not load */ failed: string[] = []; private at = new THREE.Vector3(1e9, 0, 0); private v = new THREE.Vector3(); private next = new THREE.Vector3(); private last = 0; private lean = true; private running = 0; private leaving = 0; private pinned = new WeakSet<object>();
  constructor(private renderer: THREE.WebGPURenderer, private scene: THREE.Scene, private camera: THREE.PerspectiveCamera, files: Entry[], private hooks: Hooks) {
    const by = new Map<string, Cell>(); for (const f of files) { if (!f.cell || !f.file.endsWith('.glb')) continue; let c = by.get(f.cell); if (!c) by.set(f.cell, (c = { name: f.cell, files: [], box: new THREE.Box3(), far: null, near: null, meshes: [], lists: [], size: [], warmed: 0, state: 'far', want: false, away: 1e9, failed: 0, again: 0 })); if (f.role !== 'far') c.files.push(f); if (f.box) { const [a, b, d, e, g, h] = f.box; c.box.expandByPoint(new THREE.Vector3(a, b, d)).expandByPoint(new THREE.Vector3(e, g, h)); } } this.cells = [...by.values()];
  }
  /** Loads the simplified version of one cell. */
  async addFar(f: Entry) { const g = await loadGlb(f.file, this.renderer, this.hooks.prepare), c = this.cells.find(q => q.name === f.cell)!; c.far = g; g.visible = c.state !== 'near'; this.scene.add(g); return g; }
  /** After a jump nothing is kept for the way back, so the same place always shows the same. */
  jump() { this.lean = true; this.v.set(0, 0, 0); }
  /** From here on loading gives way to the picture. */
  calm() { sliced = true; }
  /** Decides what is needed. Runs before every picture. */
  update() {
    const p = this.camera.position, now = performance.now(), dt = (now - this.last) / 1000, { load, drop } = preset().near; if (dt > 0.004) { this.next.subVectors(p, this.at); if (this.next.length() > JUMP) this.jump(); else if (dt < 0.5) this.v.lerp(this.next.divideScalar(dt), Math.min(1, dt * 6)); else this.v.set(0, 0, 0); this.at.copy(p); this.last = now; } this.next.copy(p).addScaledVector(this.v, AHEAD);
    let swapped = false; for (const c of this.cells) {
      c.away = Math.min(c.box.distanceToPoint(p), c.box.distanceToPoint(this.next)); c.want = c.away <= load || (!this.lean && c.away <= drop && c.state !== 'far' && c.state !== 'leaving');
      if (c.state === 'warming' && !swapped) this.warm(c); if (c.state === 'ready' && c.want && !swapped) { this.show(c); swapped = true; } else if (!c.want && /ready|near|warming/.test(c.state)) void this.drop(c);
    }
    this.lean = false; while (this.running < 2 && this.pick()) void this.run();
  }
  private pick() { let best: Cell | null = null; const now = performance.now(); for (const c of this.cells) if (c.state === 'far' && c.want && c.failed < 3 && now >= c.again && (!best || c.away < best.away)) best = c; return best; }
  private async run() { this.running++; try { for (let c = this.pick(); c; c = this.pick()) { c.state = 'loading'; try { await this.bring(c); } catch (e) { c.failed++; c.again = performance.now() + 3000; if (c.failed === 3) { this.failed.push(...c.files.map(f => f.file)); console.error('failed to load', c.name, e); } await this.drop(c); } } } finally { this.running--; } }
  private async bring(c: Cell) {
    const g = (c.near = new THREE.Group()); g.name = 'near/' + c.name; g.visible = false; g.matrixAutoUpdate = false; const parts = await Promise.allSettled(c.files.map(async f => { const q = await loadGlb(f.file, this.renderer, this.hooks.prepare, c.lists); g.add(q); })); g.traverse(o => { if ((o as THREE.Mesh).isMesh) c.meshes.push(o as THREE.Mesh); });
    for (const q of parts) if (q.status === 'rejected') throw q.reason; if (!c.want) { await this.drop(c); return; }
    await Promise.all(pending); await uploadTextures(this.renderer); await slice(); this.scene.add(g); await this.compile(c); if (!c.want) { await this.drop(c); return; }
    c.size = c.meshes.map(o => { const m = o as THREE.InstancedMesh, r = m.geometry.drawRange, n = m.isInstancedMesh ? m.count : r.count; if (m.isInstancedMesh) m.count = 0; else m.geometry.setDrawRange(r.start, 0); m.userData.cull = m.frustumCulled; m.frustumCulled = false; m.visible = false; return n; }); c.warmed = 0; this.hooks.arrive(c.meshes); c.state = 'warming';
  }
  /** Builds the shaders of the main picture in the background. */
  private async compile(c: Cell) { const g = c.near!; g.visible = true; for (const m of c.meshes) { m.userData.cull = m.frustumCulled; m.frustumCulled = false; } const done = this.renderer.compileAsync(g, this.camera, this.scene); g.visible = false; for (const m of c.meshes) m.frustumCulled = m.userData.cull; await done; }
  private warm(c: Cell) { c.near!.visible = true; const to = sliced ? Math.min(c.meshes.length, c.warmed + WARM) : c.meshes.length; if (c.warmed >= c.meshes.length) { c.state = 'ready'; return; } for (; c.warmed < to; c.warmed++) c.meshes[c.warmed].visible = true; }
  private show(c: Cell) { c.meshes.forEach((o, i) => { const m = o as THREE.InstancedMesh; if (m.isInstancedMesh) m.count = c.size[i]; else m.geometry.setDrawRange(m.geometry.drawRange.start, c.size[i]); m.visible = true; m.frustumCulled = m.userData.cull; }); culler.join(c.lists); c.near!.visible = true; if (c.far) c.far.visible = false; c.state = 'near'; this.note(c, 'SHOW'); this.hooks.changed(c.box); }
  /** Takes a cell's full detail away in one picture, then frees it on the graphics chip and in the page, a few parts at a time. */
  private async drop(c: Cell) {
    this.note(c, 'DROP'); const shown = c.state === 'near', g = c.near; c.state = 'leaving'; this.leaving++; if (c.far) c.far.visible = true; if (g) { g.visible = false; this.scene.remove(g); } culler.leave(c.lists); this.hooks.leave(c.meshes); if (shown) this.hooks.changed(c.box);
    const r = this.renderer as any, own = new Set<unknown>(c.meshes); for (const q of r._objects._renderObjects) if (own.has(q.object)) this.pin(q);
    for (const o of c.meshes) { await slice(); const m = o as THREE.InstancedMesh, G = m.geometry; (m as any).dispatchEvent({ type: 'dispose' }); G.dispose(); for (const a of [...Object.values(G.attributes), G.index, m.instanceMatrix, m.instanceColor] as any[]) { if (!a) continue; const d = a.isInterleavedBufferAttribute ? a.data : a; if (r._attributes.has(d)) r._attributes.delete(d); } m.removeFromParent(); }
    c.near = null; c.meshes = []; c.lists = []; c.size = []; c.state = 'far'; this.leaving--;
  }
  /** The renderer throws a shader away with the last part that uses it, and making it again stops the picture. There are few kinds, so each is held for good. */
  private pin(q: any) { const r = this.renderer as any, s = r._nodes.get(q).nodeBuilderState, p = r._pipelines.get(q).pipeline; if (s && !this.pinned.has(s)) { this.pinned.add(s); s.usedTimes++; } if (p && !this.pinned.has(p)) { this.pinned.add(p); p.usedTimes++; p.vertexProgram.usedTimes++; p.fragmentProgram.usedTimes++; } }
  /** Draws the simplified version of every cell farther away than `beyond` metres while f runs. The maps of the whole area are made once from it and do not change as the visitor moves. */
  simple(f: () => void, beyond = -1) { const p = this.camera.position, l = this.cells.filter(c => c.near && c.far && c.box.distanceToPoint(p) > beyond), was = l.map(c => [c.near!.visible, c.far!.visible]); for (const c of l) { c.near!.visible = false; c.far!.visible = true; } try { f(); } finally { l.forEach((c, i) => { c.near!.visible = was[i][0]; c.far!.visible = was[i][1]; }); } }
  /** True while something is loading, waiting or being released. */
  get busy() { return this.running > 0 || this.leaving > 0 || this.cells.some(c => (c.want ? c.state !== 'near' && c.failed < 3 : c.state !== 'far')); }
  /** True when every cell within `reach` metres shows its full detail. */
  ready(reach: number) { return this.cells.every(c => c.away > reach || c.state === 'near' || c.failed >= 3); }
  state() { return this.cells.filter(c => c.state !== 'far').map(c => c.name + ':' + c.state).join(' '); }
  /** What came and went since the last call, for measuring: cell, change, seconds. */
  log() { return this.notes.splice(0); }
  private notes: [string, string, number][] = []; private note(c: Cell, what: string) { this.notes.push([c.name, what, performance.now() / 1000]); if (this.notes.length > 400) this.notes.splice(0, 200); }
}
