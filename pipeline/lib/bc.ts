// Block compression for GPU textures, with full mip chains, in a DDS container: BC1 for colour, BC7 for normals that keep x, y
// and z, and BC5 for normals stored as x and y only (sharper, but the shader must rebuild z).
import sharp from 'sharp';
function bc1Block(p: Float32Array, out: DataView, o: number) {
  let mr = 0, mg = 0, mb = 0; for (let i = 0; i < 48; i += 3) { mr += p[i]; mg += p[i + 1]; mb += p[i + 2]; } mr /= 16; mg /= 16; mb /= 16;
  let xx = 0, xy = 0, xz = 0, yy = 0, yz = 0, zz = 0; for (let i = 0; i < 48; i += 3) { const r = p[i] - mr, g = p[i + 1] - mg, b = p[i + 2] - mb; xx += r * r; xy += r * g; xz += r * b; yy += g * g; yz += g * b; zz += b * b; }
  let ax = 1, ay = 1, az = 1; for (let k = 0; k < 6; k++) { const x = ax * xx + ay * xy + az * xz, y = ax * xy + ay * yy + az * yz, z = ax * xz + ay * yz + az * zz; const l = Math.hypot(x, y, z); if (l < 1e-6) break; ax = x / l; ay = y / l; az = z / l; }
  let lo = Infinity, hi = -Infinity; for (let i = 0; i < 48; i += 3) { const d = (p[i] - mr) * ax + (p[i + 1] - mg) * ay + (p[i + 2] - mb) * az; if (d < lo) lo = d; if (d > hi) hi = d; } const inset = (hi - lo) / 32; lo += inset; hi -= inset;
  const cl = (v: number, m: number) => Math.max(0, Math.min(m, Math.round((v * m) / 255))); const q = (r: number, g: number, b: number) => (cl(r, 31) << 11) | (cl(g, 63) << 5) | cl(b, 31);
  let A = [mr + ax * hi, mg + ay * hi, mb + az * hi], B = [mr + ax * lo, mg + ay * lo, mb + az * lo]; let best = Infinity, b0 = 0, b1 = 0, bi = 0;
  for (let it = 0; it < 3; it++) {
    let c0 = q(A[0], A[1], A[2]), c1 = q(B[0], B[1], B[2]); if (c0 < c1) { [c0, c1] = [c1, c0]; } const e = (c: number) => { const r = c >> 11, g = (c >> 5) & 63, b = c & 31; return [(r << 3) | (r >> 2), (g << 2) | (g >> 4), (b << 3) | (b >> 2)]; }; const C0 = e(c0), C1 = e(c1); const P = c0 === c1 ? [C0, C0, C0, C0] : [C0, C1, C0.map((v, i) => (2 * v + C1[i]) / 3), C0.map((v, i) => (v + 2 * C1[i]) / 3)];
    let err = 0, idx = 0; const sel = new Uint8Array(16); for (let i = 0; i < 16; i++) { let bd = Infinity, bk = 0; for (let k = 0; k < 4; k++) { const r = p[i * 3] - P[k][0], g = p[i * 3 + 1] - P[k][1], b = p[i * 3 + 2] - P[k][2], d = r * r + g * g + b * b; if (d < bd) { bd = d; bk = k; } } err += bd; sel[i] = bk; idx |= bk << (i * 2); } if (err < best) { best = err; b0 = c0; b1 = c1; bi = idx; } if (c0 === c1) break;
    // Least-squares endpoints for the chosen indices.
    const W = [1, 0, 2 / 3, 1 / 3]; let aa = 0, ab = 0, bb = 0; const ap = [0, 0, 0], bp = [0, 0, 0]; for (let i = 0; i < 16; i++) { const w = W[sel[i]], v = 1 - w; aa += w * w; ab += w * v; bb += v * v; for (let k = 0; k < 3; k++) { ap[k] += w * p[i * 3 + k]; bp[k] += v * p[i * 3 + k]; } } const det = aa * bb - ab * ab; if (Math.abs(det) < 1e-4) break; A = ap.map((v, k) => (v * bb - bp[k] * ab) / det); B = bp.map((v, k) => (v * aa - ap[k] * ab) / det);
  }
  out.setUint16(o, b0, true); out.setUint16(o + 2, b1, true); out.setUint32(o + 4, b0 === b1 ? 0 : bi >>> 0, true);
}
function bc4Block(p: Float32Array, out: Uint8Array, o: number) { let lo = 255, hi = 0; for (const v of p) { if (v < lo) lo = v; if (v > hi) hi = v; } const a = Math.round(hi), b = Math.round(lo); out[o] = a; out[o + 1] = b; if (a === b) { out.fill(0, o + 2, o + 8); return; } let bits = 0n; for (let i = 0; i < 16; i++) { const t = Math.round(((a - p[i]) / (a - b)) * 7); const k = t <= 0 ? 0 : t >= 7 ? 1 : t + 1; bits |= BigInt(k) << BigInt(i * 3); } for (let i = 0; i < 6; i++) out[o + 2 + i] = Number((bits >> BigInt(i * 8)) & 255n); }
// ---- BC7 -----------------------------------------------------------------------------------------------------------------
const W4 = [0, 4, 9, 13, 17, 21, 26, 30, 34, 38, 43, 47, 51, 55, 60, 64], W2 = [0, 21, 43, 64];
/** Best line through the 16 points: returns the two ends. `ch` lists the channels used. */
function ends(p: Float32Array, ch: number[]): [number[], number[]] {
  const n = ch.length, m = ch.map(c => { let s = 0; for (let i = 0; i < 16; i++) s += p[i * 3 + c]; return s / 16; }); const C = Array.from({ length: n }, () => new Float64Array(n)); for (let i = 0; i < 16; i++) for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) C[a][b] += (p[i * 3 + ch[a]] - m[a]) * (p[i * 3 + ch[b]] - m[b]);
  let v = C.map((r, i) => r[i] + 1e-3), l = 0; for (let k = 0; k < 8; k++) { const q = C.map(r => r.reduce((s, x, i) => s + x * v[i], 0)); l = Math.hypot(...q); if (l < 1e-6) { v = m.map((_, i) => (i ? 0 : 1)); break; } v = q.map(x => x / l); } let lo = Infinity, hi = -Infinity; for (let i = 0; i < 16; i++) { let d = 0; for (let a = 0; a < n; a++) d += (p[i * 3 + ch[a]] - m[a]) * v[a]; if (d < lo) lo = d; if (d > hi) hi = d; } return [m.map((x, a) => x + v[a] * lo), m.map((x, a) => x + v[a] * hi)];
}
interface Fit { a: number[]; b: number[]; ix: Uint8Array; err: number }
/** Chooses an index for each point, then refits the ends by least squares, a few times. q turns an end into what the format can store. */
function fit(p: Float32Array, ch: number[], W: number[], q: (e: number[]) => number[], rounds: number): Fit {
  let [A, B] = ends(p, ch); let best: Fit = { a: [], b: [], ix: new Uint8Array(16), err: Infinity }; const n = ch.length;
  for (let it = 0; it < rounds; it++) { const a = q(A), b = q(B), ix = new Uint8Array(16); let err = 0; const P = W.map(w => a.map((x, k) => ((64 - w) * x + w * b[k] + 32) >> 6)); const dd = a.reduce((s, x, k) => s + (b[k] - x) ** 2, 0) || 1;
    for (let i = 0; i < 16; i++) { let t = 0; for (let k = 0; k < n; k++) t += (p[i * 3 + ch[k]] - a[k]) * (b[k] - a[k]); const g = Math.round((t / dd) * (W.length - 1)); let bd = Infinity, bk = 0; for (let k = Math.max(0, Math.min(W.length - 1, g) - 1); k <= Math.min(W.length - 1, Math.max(0, g) + 1); k++) { let d = 0; for (let c = 0; c < n; c++) d += (p[i * 3 + ch[c]] - P[k][c]) ** 2; if (d < bd) { bd = d; bk = k; } } ix[i] = bk; err += bd; }
    if (err < best.err) best = { a, b, ix, err }; else break; let aa = 0, ab = 0, bb = 0; const ap = new Float64Array(n), bp = new Float64Array(n); for (let i = 0; i < 16; i++) { const w = W[ix[i]] / 64, u = 1 - w; aa += u * u; ab += u * w; bb += w * w; for (let k = 0; k < n; k++) { ap[k] += u * p[i * 3 + ch[k]]; bp[k] += w * p[i * 3 + ch[k]]; } } const det = aa * bb - ab * ab; if (Math.abs(det) < 1e-6) break; A = Array.from(ap, (x, k) => (x * bb - bp[k] * ab) / det); B = Array.from(bp, (x, k) => (x * aa - ap[k] * ab) / det); }
  return best;
}
const clamp = (v: number, m: number) => Math.max(0, Math.min(m, Math.round(v)));
// Mode 6 ends: 7 bits per channel plus one shared low bit. Alpha is not used by the shader.
const q6 = (e: number[]) => { let r: number[] = [], be = Infinity; for (const p of [1, 0]) { const c = e.map(v => clamp((v - p) / 2, 127) * 2 + p); let d = 0; for (let k = 0; k < c.length; k++) d += (c[k] - e[k]) ** 2; if (d < be) { be = d; r = c; } } return r; };
const q7 = (e: number[]) => e.map(v => { const c = clamp((v * 127) / 255, 127); return (c << 1) | (c >> 6); }), q8 = (e: number[]) => e.map(v => clamp(v, 255));
class Bits { v = 0n; n = 0n; put(x: number, k: number) { this.v |= BigInt(x) << this.n; this.n += BigInt(k); } to(o: Uint8Array, at: number) { let v = this.v; for (let i = 0; i < 16; i++) { o[at + i] = Number(v & 255n); v >>= 8n; } } }
/** The first index of each set is stored with one bit less, so its top bit must be 0. */
const anchor = (f: Fit, top: number) => { if (f.ix[0] > top >> 1) { [f.a, f.b] = [f.b, f.a]; f.ix = f.ix.map(v => top - v); } return f; };
/** Opaque BC7 block for normals: one line with 16 steps, or x or y on its own line. Returns the mode used. */
export function bc7Block(p: Float32Array, out: Uint8Array, o: number): number {
  const six = anchor(fit(p, [0, 1, 2], W4, q6, 4), 15); let five: { c: Fit; s: Fit; r: number } | null = null, be = six.err;
  if (six.err > 60) for (const r of [0, 1]) { const s = fit(p, [r], W2, q8, 3); if (s.err >= be) continue; const c = fit(p, r ? [0, 2] : [1, 2], W2, q7, 3); if (c.err + s.err < be) { be = c.err + s.err; five = { c, s, r }; } }
  const b = new Bits(); if (!five) { b.put(64, 7); for (let k = 0; k < 3; k++) { b.put(six.a[k] >> 1, 7); b.put(six.b[k] >> 1, 7); } b.put(127, 7); b.put(127, 7); b.put(six.a[0] & 1, 1); b.put(six.b[0] & 1, 1); for (let i = 0; i < 16; i++) b.put(six.ix[i], i ? 4 : 3); b.to(out, o); return 6; }
  // Rotation puts x or y in the alpha slot; the slot it leaves holds alpha (255).
  const { c, s, r } = five; anchor(c, 3); anchor(s, 3); b.put(32, 6); b.put(r + 1, 2); const ca = r ? [c.a[0], 255, c.a[1]] : [255, c.a[0], c.a[1]], cb = r ? [c.b[0], 255, c.b[1]] : [255, c.b[0], c.b[1]]; for (let k = 0; k < 3; k++) { b.put(ca[k] >> 1, 7); b.put(cb[k] >> 1, 7); } b.put(s.a[0], 8); b.put(s.b[0], 8); for (let i = 0; i < 16; i++) b.put(c.ix[i], i ? 2 : 1); for (let i = 0; i < 16; i++) b.put(s.ix[i], i ? 2 : 1); b.to(out, o); return 5;
}
/** Decodes the two modes that bc7Block writes, for checking. */
export function decodeBc7(d: Uint8Array): Uint8Array {
  let v = 0n; for (let i = 15; i >= 0; i--) v = (v << 8n) | BigInt(d[i]); const g = (k: number) => { const x = Number(v & ((1n << BigInt(k)) - 1n)); v >>= BigInt(k); return x; }; const o = new Uint8Array(64), L = (a: number, b: number, w: number) => ((64 - w) * a + w * b + 32) >> 6;
  if (d[0] & 64 && !(d[0] & 63)) { g(7); const e = Array.from({ length: 8 }, () => g(7)), p = [g(1), g(1)]; for (let i = 0; i < 16; i++) { const w = W4[g(i ? 4 : 3)]; for (let c = 0; c < 4; c++) o[i * 4 + c] = L(e[c * 2] * 2 + p[0], e[c * 2 + 1] * 2 + p[1], w); } return o; }
  g(6); const r = g(2), x = (c: number) => (c << 1) | (c >> 6), e = Array.from({ length: 6 }, () => x(g(7))), a = [g(8), g(8)], ci = Array.from({ length: 16 }, (_, i) => g(i ? 2 : 1)), ai = Array.from({ length: 16 }, (_, i) => g(i ? 2 : 1)); for (let i = 0; i < 16; i++) { for (let c = 0; c < 3; c++) o[i * 4 + c] = L(e[c * 2], e[c * 2 + 1], W2[ci[i]]); o[i * 4 + 3] = L(a[0], a[1], W2[ai[i]]); if (r) { const t = o[i * 4 + 3]; o[i * 4 + 3] = o[i * 4 + r - 1]; o[i * 4 + r - 1] = t; } } return o;
}
export type DdsKind = 'color' | 'normal' | 'normal-xy';
/** Compress an image to DDS. kind 'color' gives BC1, 'normal' gives BC7, 'normal-xy' gives BC5. Rows are stored bottom first, as WebGL and three expect, because compressed textures cannot be flipped while loading. */
export async function toDds(file: string, kind: DdsKind, size?: number): Promise<{ data: Buffer; psnr: number }> {
  const s = sharp(file).removeAlpha().flip(); const m = await s.metadata(); const S = size ?? m.width!; const { data } = await s.resize(S, S).raw().toBuffer({ resolveWithObject: true }); let px = Float32Array.from(data), w = S; const levels: Buffer[] = []; const bytes = kind === 'color' ? 8 : 16;
  const lin = (v: number) => Math.pow(v / 255, 2.2), srgb = (v: number) => 255 * Math.pow(v, 1 / 2.2);
  for (;;) { const n = Math.max(1, Math.ceil(w / 4)), out = Buffer.alloc(n * n * bytes), dv = new DataView(out.buffer, out.byteOffset, out.length), blk = new Float32Array(48), cx = new Float32Array(16), cy = new Float32Array(16); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const s0 = (Math.min(w - 1, j * 4 + y) * w + Math.min(w - 1, i * 4 + x)) * 3, k = y * 4 + x; blk[k * 3] = px[s0]; blk[k * 3 + 1] = px[s0 + 1]; blk[k * 3 + 2] = px[s0 + 2]; cx[k] = px[s0]; cy[k] = px[s0 + 1]; } const o = (j * n + i) * bytes; if (kind === 'color') bc1Block(blk, dv, o); else if (kind === 'normal') bc7Block(blk, out, o); else { bc4Block(cx, out, o); bc4Block(cy, out, o + 8); } } levels.push(out); if (w === 1) break;
    const h = w >> 1, nx = new Float32Array(h * h * 3); for (let j = 0; j < h; j++) for (let i = 0; i < h; i++) { const a = (j * 2 * w + i * 2) * 3, b = a + 3, c = a + w * 3, d = c + 3, o = (j * h + i) * 3; if (kind === 'color') for (let k = 0; k < 3; k++) nx[o + k] = srgb((lin(px[a + k]) + lin(px[b + k]) + lin(px[c + k]) + lin(px[d + k])) / 4); else { const v = [0, 1, 2].map(k => (px[a + k] + px[b + k] + px[c + k] + px[d + k]) / 4 - 127.5), l = Math.hypot(...v) || 1; for (let k = 0; k < 3; k++) nx[o + k] = (v[k] / l) * 127.5 + 127.5; } } px = nx; w = h; }
  const head = Buffer.alloc(128); head.write('DDS '); const u = (i: number, v: number) => head.writeUInt32LE(v, 4 + i * 4); u(0, 124); u(1, 0xa1007); u(2, S); u(3, S); u(4, levels[0].length); u(6, levels.length); u(18, 32); u(19, 4); head.write(kind === 'color' ? 'DXT1' : kind === 'normal' ? 'DX10' : 'ATI2', 84); u(26, 0x401008);
  const dx10 = Buffer.alloc(20); [98, 3, 0, 1, 0].forEach((v, i) => dx10.writeUInt32LE(v, i * 4)); // BC7_UNORM, 2D, one layer
  let psnr = 0; if (kind === 'color') { const L = levels[0]; let e = 0; const n = S / 4; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const o = (j * n + i) * 8, c0 = L.readUInt16LE(o), c1 = L.readUInt16LE(o + 2), ix = L.readUInt32LE(o + 4); const ex = (c: number) => [((c >> 11) * 255) / 31, (((c >> 5) & 63) * 255) / 63, ((c & 31) * 255) / 31]; const a = ex(c0), b = ex(c1), P = [a, b, a.map((v, k) => (2 * v + b[k]) / 3), a.map((v, k) => (v + 2 * b[k]) / 3)]; for (let k = 0; k < 16; k++) { const q = P[(ix >>> (k * 2)) & 3], s0 = ((j * 4 + (k >> 2)) * S + i * 4 + (k & 3)) * 3; for (let z = 0; z < 3; z++) e += (q[z] - data[s0 + z]) ** 2; } } psnr = 10 * Math.log10((255 * 255) / (e / (S * S * 3))); }
  return { data: Buffer.concat([head, ...(kind === 'normal' ? [dx10] : []), ...levels]), psnr };
}
