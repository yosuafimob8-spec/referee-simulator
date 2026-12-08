// Contact sheets of animation clips: node scripts/anim-capture.mjs out_dir clipA[:view] clipB ...
import puppeteer from 'puppeteer-core';
import { createServer } from 'node:http';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { extname, join } from 'node:path';
const [outDir, ...clips] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.glb': 'model/gltf-binary', '.webp': 'image/webp' };
const server = createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); const f = join('dist', p); if (!existsSync(f)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[extname(f)] ?? 'application/octet-stream' }); res.end(readFileSync(f)); }).listen(0);
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage();
await page.setViewport({ width: 1600, height: 560 });
for (const c of clips) {
  const [clip, view = 'side', n = '7'] = c.split(':');
  await page.goto(`http://localhost:${server.address().port}/anim.html?clip=${clip}&view=${view}&n=${n}`);
  await page.waitForFunction('window.__ready', { timeout: 60000 }).catch(() => {});
  await page.screenshot({ path: `${outDir}/${clip}-${view}.png` });
}
await browser.close(); server.close();
