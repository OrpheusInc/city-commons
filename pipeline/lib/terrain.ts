import { fromFile } from 'geotiff';
import { config, toLonLat } from './geo.ts';
/** Bilinear sampler over the raw elevation file. Returns absolute metres (NAVD88). */
export async function loadDem() {
  const img = await (await fromFile(config.raw.dem)).getImage(); const [d] = (await img.readRasters()) as unknown as Float32Array[];
  const W = img.getWidth(), H = img.getHeight(), [w, s, e, n] = img.getBoundingBox();
  return (x: number, z: number) => {
    const [lon, lat] = toLonLat(x, z); const fx = Math.max(0, Math.min(W - 1.001, ((lon - w) / (e - w)) * W - 0.5)), fy = Math.max(0, Math.min(H - 1.001, ((n - lat) / (n - s)) * H - 0.5));
    const i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
    return (d[j * W + i] * (1 - u) + d[j * W + i + 1] * u) * (1 - v) + (d[(j + 1) * W + i] * (1 - u) + d[(j + 1) * W + i + 1] * u) * v;
  };
}
