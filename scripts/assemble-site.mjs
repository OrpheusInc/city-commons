// Puts the website and the built 3D viewer together in _site/, ready to publish.
// Model, texture and collision files are stored gzipped because CloudFront doesn't compress them itself.
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { gzipSync } from 'node:zlib';
const root = new URL('..', import.meta.url).pathname, out = join(root, '_site');
if (!existsSync(join(root, 'dist/index.html'))) { console.error('Run "npm run build" first.'); process.exit(1); }
rmSync(out, { recursive: true, force: true });
cpSync(join(root, 'website'), out, { recursive: true });
cpSync(join(root, 'dist'), join(out, 'explore'), { recursive: true });
let before = 0, after = 0, packed = 0, files = 0;
for (const e of readdirSync(out, { recursive: true, withFileTypes: true })) {
  if (!e.isFile()) continue;
  files++;
  if (!['.glb', '.dds', '.bin'].includes(extname(e.name))) continue;
  const f = join(e.parentPath, e.name), raw = readFileSync(f), gz = gzipSync(raw, { level: 9 });
  before += raw.length; after += gz.length; packed++; writeFileSync(f, gz);
}
console.log(`${files} files in _site. Compressed ${packed}: ${(before / 1e6).toFixed(1)} MB to ${(after / 1e6).toFixed(1)} MB.`);
