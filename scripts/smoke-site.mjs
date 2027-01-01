// Opens the assembled site in Chrome the way visitors get it: the home page, then the full 3D walk in Lite.
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { chromium } from 'playwright';
const root = new URL('../_site', import.meta.url).pathname, packed = ['.glb', '.dds', '.bin'];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary', '.dds': 'image/vnd-ms.dds', '.bin': 'application/octet-stream' };
const server = createServer((q, r) => {
  let p = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (p.endsWith('/')) p += 'index.html';
  const f = join(root, p); if (!existsSync(f) || !statSync(f).isFile()) { r.writeHead(404).end(); return; }
  r.writeHead(200, { 'Content-Type': TYPES[extname(f)] ?? 'text/plain', ...(packed.includes(extname(f)) && { 'Content-Encoding': 'gzip' }) }).end(readFileSync(f));
});
await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const url = `http://127.0.0.1:${server.address().port}`, problems = [];
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', ...(process.getuid?.() === 0 ? ['--no-sandbox'] : [])] });
const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
page.on('pageerror', e => problems.push('Error: ' + e.message));
page.on('response', r => { if (r.status() >= 400 && r.url().startsWith(url) && !r.url().endsWith('/favicon.ico')) problems.push(`${r.status()} ${r.url()}`); });
page.on('requestfailed', r => { if (r.url().startsWith(url) && !r.failure()?.errorText.includes('ABORTED')) problems.push(`Failed ${r.url()}`); });
await page.goto(url + '/');
if (!(await page.locator('h1').first().isVisible())) problems.push('The home page has no visible heading.');
if (await page.locator('#ca a').count() < 1) problems.push('The map shows no square to claim.');
await page.goto(url + '/explore/?q=lite&gl=1');
const done = await page.waitForFunction(() => window.__dc?.completeAt > 0, null, { timeout: 600000, polling: 2000 }).then(() => true, () => false);
if (!done) problems.push('The 3D walk did not finish loading in 10 minutes.');
await browser.close(); server.close();
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log('Passed: the home page works and the 3D walk loads fully.');
