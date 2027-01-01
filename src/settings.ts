// URL options: ?q=high|lite  ?light=midday|golden  ?cap=60  ?gl=1 (force WebGL 2)  ?ui=0  ?cam=<id>  ?near=90,115 (metres at which full detail loads and goes, for trying out)
const p = new URLSearchParams(location.search);
export type Quality = 'high' | 'lite'; export type Light = 'midday' | 'golden';
export const settings = { quality: (p.get('q') === 'lite' ? 'lite' : 'high') as Quality, light: (p.get('light') === 'golden' ? 'golden' : 'midday') as Light, cap: Number(p.get('cap') ?? 0), forceGL: p.get('gl') === '1', ui: p.get('ui') !== '0', cam: p.get('cam') };
/** One shadow cascade: map size in texels, half width in metres, and how far the camera may move before it is redrawn (0: whole area, drawn once). */
export interface Cascade { size: number; range: number; step: number }
/** `near`: metres from a cell's box at which its full detail is loaded and released again. */
export const presets = {
  high: { pixelRatio: 1.5, cascades: [{ size: 2048, range: 42, step: 9 }, { size: 3072, range: 150, step: 32 }, { size: 1536, range: 560, step: 0 }] as Cascade[], textures: true, normals: true, detail: true, skyMap: [3072, 768], heights: 1024, far: 1400, near: { load: 90, drop: 115 } },
  lite: { pixelRatio: 1, cascades: [{ size: 2048, range: 100, step: 25 }] as Cascade[], textures: true, normals: false, detail: false, skyMap: [2048, 512], heights: 512, far: 700, near: { load: 60, drop: 80 } },
};
const near = p.get('near')?.split(',').map(Number); if (near?.length === 2) presets.high.near = presets.lite.near = { load: near[0], drop: near[1] };
export const preset = () => presets[settings.quality];
