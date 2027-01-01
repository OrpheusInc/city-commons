// A lighter copy of a module for places no fixed view comes close to.
import { MeshoptSimplifier } from 'meshoptimizer'; import { MeshBuilder } from '../lib/mesh.ts';
await MeshoptSimplifier.ready;
/** The same module with about `ratio` of its triangles, never moved by more than `error` metres. Small loose parts go first. `lift` moves faces out along their normals, so trim that lies on a simplified body is not swallowed by it. */
export const lighter = (f: (m: MeshBuilder) => void, ratio: number, error = 0.02, lift = 0) => (m: MeshBuilder) => {
  f(m); for (const b of m.bufs.values()) {
    const n = b.pos.length / 3; if (n < 300) continue; const key = new Map<string, number>(), from: number[] = [], idx = new Uint32Array(n); for (let i = 0; i < n; i++) { const r = (a: number[], w: number, q: number) => Array.from({ length: w }, (_, k) => Math.round(a[i * w + k] * q)).join(); const k = [r(b.pos, 3, 2e4), r(b.nor, 3, 200), r(b.col, 3, 255), r(b.uv, 2, 8192)].join('|'); let v = key.get(k); if (v === undefined) { key.set(k, v = from.length); from.push(i); } idx[i] = v; }
    const P = new Float32Array(from.length * 3), A = new Float32Array(from.length * 8); from.forEach((i, v) => { for (let k = 0; k < 3; k++) { P[v * 3 + k] = b.pos[i * 3 + k]; A[v * 8 + k] = b.nor[i * 3 + k]; A[v * 8 + 3 + k] = b.col[i * 3 + k]; } A[v * 8 + 6] = b.uv[i * 2]; A[v * 8 + 7] = b.uv[i * 2 + 1]; });
    const [out] = MeshoptSimplifier.simplifyWithAttributes(idx, P, 3, A, 8, [0.05, 0.05, 0.05, 0.1, 0.1, 0.1, 2, 2], null, Math.floor((n * ratio) / 3) * 3, error, ['ErrorAbsolute', 'Prune']);
    const take = (a: number[], w: number) => { const o: number[] = []; for (const v of out) for (let k = 0; k < w; k++) o.push(a[from[v] * w + k]); return o; }; const pos = take(b.pos, 3), nor = take(b.nor, 3), col = take(b.col, 3), uv = take(b.uv, 2); b.pos = pos.map((v, i) => v + nor[i] * lift); b.nor = nor; b.col = col; b.uv = uv; b.bid = new Array(out.length).fill(0);
  }
};
