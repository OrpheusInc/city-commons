// Block-compressed textures (.dds written by pipeline/stages/compress.ts). They stay compressed in graphics memory, which takes a
// quarter to an eighth of the space of a decoded WebP, and the browser never holds a decoded picture.
import * as THREE from 'three/webgpu'; import { settings } from './settings.ts';
let blocks = false;
/** True once findBlocks() has found that the graphics chip reads BC1, BC5 and BC7. */
export const canUseBlocks = () => blocks;
/** Asks the same interface that the renderer will use. ?bc=0 turns compressed textures off, for comparing. */
export async function findBlocks(): Promise<void> {
  if (new URLSearchParams(location.search).get('bc') === '0') return;
  try { const gpu = (navigator as any).gpu; if (gpu && !settings.forceGL) { const a = await gpu.requestAdapter({ featureLevel: 'compatibility' }); if (a) { blocks = a.features.has('texture-compression-bc'); return; } } } catch { /* no WebGPU: the renderer falls back to WebGL 2 */ }
  const gl = document.createElement('canvas').getContext('webgl2'); if (!gl) return; blocks = ['WEBGL_compressed_texture_s3tc', 'WEBGL_compressed_texture_s3tc_srgb', 'EXT_texture_compression_rgtc', 'EXT_texture_compression_bptc'].every(e => gl.getExtension(e)); gl.getExtension('WEBGL_lose_context')?.loseContext();
}
type Mip = { data: Uint8Array; width: number; height: number };
/** Reads BC1 (DXT1), BC5 (ATI2) and BC7 (DX10 header) files with their mip levels. */
export function parseDds(buf: ArrayBuffer): { mipmaps: Mip[]; width: number; height: number; format: THREE.CompressedPixelFormat } {
  const d = new DataView(buf), code = d.byteLength > 128 && d.getUint32(0, true) === 0x20534444 ? String.fromCharCode(d.getUint8(84), d.getUint8(85), d.getUint8(86), d.getUint8(87)) : ''; const dxgi = code === 'DX10' ? d.getUint32(128, true) : 0;
  const format = code === 'DXT1' ? THREE.RGB_S3TC_DXT1_Format : code === 'ATI2' ? THREE.RED_GREEN_RGTC2_Format : dxgi === 98 ? THREE.RGBA_BPTC_Format : null; if (format === null) throw new Error('unsupported DDS ' + code); const height = d.getUint32(12, true), width = d.getUint32(16, true), levels = Math.max(1, d.getUint32(28, true)), bytes = code === 'DXT1' ? 8 : 16; let at = code === 'DX10' ? 148 : 128; const mipmaps: Mip[] = [];
  for (let i = 0; i < levels; i++) { const w = Math.max(1, width >> i), h = Math.max(1, height >> i), n = Math.ceil(w / 4) * Math.ceil(h / 4) * bytes; if (at + n > d.byteLength) throw new Error('DDS file is cut short'); mipmaps.push({ data: new Uint8Array(buf, at, n), width: w, height: h }); at += n; } return { mipmaps, width, height, format: format as THREE.CompressedPixelFormat };
}
/** Files waiting for a free place. Few at a time, so neither the page nor the network process has to hold many. */
let free = 4; const queue: (() => void)[] = [];
export async function getFile(url: string): Promise<ArrayBuffer> { if (free > 0) free--; else await new Promise<void>(go => queue.push(go)); try { const r = await fetch(url); if (!r.ok) throw new Error(`${r.status} for ${url}`); return await r.arrayBuffer(); } finally { const next = queue.shift(); if (next) next(); else free++; } }
/** Gives a buffer's memory back at once. Waiting for the collector lets about 100 MB pile up while the area loads. */
export const release = (b: ArrayBufferLike) => { try { (b as any).transfer?.(0); } catch { /* shared or already given back */ } };
/** Textures that have arrived and can be sent to the graphics chip. main.ts sends one per frame. */
export const arrived: THREE.Texture[] = [];
const EMPTY = new Uint8Array(0);
/** Starts loading a DDS file. The texture can be used in a material at once and shows when it arrives. Its copy in main memory is dropped after upload. */
export function loadDds(url: string, done: (error?: unknown) => void): THREE.CompressedTexture {
  const t = new THREE.CompressedTexture([], 1, 1, THREE.RGB_S3TC_DXT1_Format); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  void getFile(url).then(b => { const q = parseDds(b); t.image = { width: q.width, height: q.height } as any; t.mipmaps = q.mipmaps as any; t.format = q.format; t.needsUpdate = true; t.onUpdate = () => { t.mipmaps = q.mipmaps.map(m => ({ width: m.width, height: m.height, data: EMPTY })) as any; q.mipmaps.length = 0; release(b); t.onUpdate = null; }; arrived.push(t); done(); }).catch(done); return t;
}
