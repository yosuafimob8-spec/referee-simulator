// Record real-speed gameplay video from the viewer (deterministic capture mode), plus incident clips.
// node scripts/record.mjs <query> <outPrefix> <fromSec> <seconds> [width height] [focusX focusZ]
import puppeteer from 'puppeteer-core';
import { createServer } from 'node:http';
import { readFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { extname, join, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
// <from> may be a number (seconds) or "find:<type>[:<kind>][:<n>]" to record the n-th such incident
// (searched in this same browser: simulations are only bit-identical within one JS engine version).
let [query, out, from = '0', secs = '10', W = '960', H = '540', fx, fz] = process.argv.slice(2);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.glb': 'model/gltf-binary', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const server = createServer((req, res) => { const p = decodeURIComponent(req.url.split('?')[0]); const f = join('dist', p === '/' ? '/index.html' : p); if (!existsSync(f)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[extname(f)] ?? 'application/octet-stream' }); res.end(readFileSync(f)); }).listen(0);
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage();
await page.setViewport({ width: +W, height: +H });
const url = `http://localhost:${server.address().port}/?${query}&capture=1`;
await page.goto(url);
await page.waitForFunction('window.__engineQA && window.__engineQA.ready && window.__frame', { timeout: 120000 });
let found = null;
if (from.startsWith('find:')) {
  const [, type, kind = '', nth = '1'] = from.split(':');
  for (let t = 20; t <= 660 && !found; t += 20) {
    await page.evaluate((x) => window.__skipTo(x), t);
    const list = (await page.evaluate(() => window.__incidents())).filter((i) => i.type === type && (!kind || i.kind === kind));
    if (list.length >= +nth) found = list[+nth - 1];
  }
  if (!found) { console.log(JSON.stringify({ error: `no ${from}` })); await browser.close(); server.close(); process.exit(0); }
  from = String(Math.max(0, found.time - 3.5));
  fx = String(found.at.x); fz = String(found.at.z);
  await page.goto(url);
  await page.waitForFunction('window.__engineQA && window.__engineQA.ready && window.__frame', { timeout: 120000 });
}
await page.evaluate((t) => window.__skipTo(t), +from);
if (fx !== undefined) await page.evaluate((x, z) => window.__focus(x, z), +fx, +fz);
const dir = `${out}_frames`;
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });
const n = Math.round(+secs * 30);
for (let i = 0; i < n; i++) {
  await page.evaluate(() => window.__frame());
  await page.screenshot({ path: `${dir}/f${String(i).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 80 });
}
const incidents = await page.evaluate(() => window.__incidents());
await browser.close(); server.close();
mkdirSync(dirname(out), { recursive: true });
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '30', '-i', `${dir}/f%05d.jpg`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26', '-pix_fmt', 'yuv420p', `${out}.mp4`]);
console.log(JSON.stringify({ video: `${out}.mp4`, frames: n, target: found, incidents: incidents.filter((i) => i.time >= +from - 1 && i.time <= +from + +secs) }));
