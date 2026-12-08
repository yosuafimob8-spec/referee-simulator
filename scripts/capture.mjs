// Screenshot / benchmark the Football Engine viewer in headless Chrome.
// node scripts/capture.mjs <url-query> <outPrefix> [seconds] [width] [height] [cpuThrottle]
import puppeteer from 'puppeteer-core';
import { createServer } from 'node:http';
import { readFileSync, existsSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
const [query = 'seed=1', out = 'qa/out/shot', secs = '20', W = '1280', H = '720', throttle = '1', shots = '4'] = process.argv.slice(2);
const root = process.env.ROOT || 'dist';
const types = { '.html': 'text/html', '.js': 'text/javascript', '.glb': 'model/gltf-binary', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json', '.css': 'text/css' };
const server = createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  const f = join(root, p);
  if (!existsSync(f)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[extname(f)] ?? 'application/octet-stream' });
  res.end(readFileSync(f));
}).listen(0);
const port = server.address().port;
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info', `--window-size=${W},${H}`] });
const page = await browser.newPage();
await page.setViewport({ width: +W, height: +H, deviceScaleFactor: 1 });
const logs = [];
page.on('console', (m) => logs.push(`${m.type()}: ${m.text()}`));
page.on('pageerror', (e) => logs.push(`pageerror: ${e.message}`));
if (+throttle > 1) { const c = await page.createCDPSession(); await c.send('Emulation.setCPUThrottlingRate', { rate: +throttle }); }
await page.goto(`http://localhost:${port}/?${query}`, { waitUntil: 'load' });
if (!process.env.ROOT) await page.waitForFunction('window.__engineQA && window.__engineQA.ready', { timeout: 120000 });
if (process.env.HUMAN_CAPTURE === '1') {
  await page.screenshot({path: out + '-kickoff.png'});
  const started = await page.evaluate(() => {
    const b = [...document.querySelectorAll('button')].find(b => b.textContent === 'Peluit kickoff' && !b.disabled);
    if (!b) return false;
    b.click(); return true;
  });
  if (!started) throw Error('Human kickoff button unavailable');
  await page.waitForFunction(() => window.__engineQA?.phase === 'playing', {timeout: 90000});
  const hud = await page.evaluate(() => {
    const panel = document.querySelector('.ref-game .panel');
    const menu = document.querySelector('.ref-game .dock .primary:not([hidden])');
    return {panelHidden: !!panel && getComputedStyle(panel).display === 'none', menuText:menu?.textContent, width:innerWidth,height:innerHeight};
  });
  if (!hud.panelHidden) throw Error('HUD panel blocks ordinary gameplay: '+JSON.stringify(hud));
  console.log('Compact HUD check: '+JSON.stringify(hud));
  await page.keyboard.down('w');
}
const n = +shots;
for (let i = 0; i < n; i++) {
  await new Promise((r) => setTimeout(r, (+secs * 1000) / n));
  await page.screenshot({ path: `${out}-${i}.png` });
}
if (process.env.HUMAN_CAPTURE === '1') await page.keyboard.up('w');
const qa = (await page.evaluate(() => window.__engineQA)) ?? { frameMs: [], heapMB: [], errors: [] };
const ft = qa.frameMs.slice(30).sort((a, b) => a - b);
const pct = (p) => ft.length ? ft[Math.min(ft.length - 1, Math.floor(ft.length * p))] : 0;
const summary = { query, frames: qa.frames, fpsAvg: ft.length ? 1000 / (ft.reduce((a, b) => a + b, 0) / ft.length) : 0, p50ms: pct(0.5), p95ms: pct(0.95), p99ms: pct(0.99),
  heapFirstMB: qa.heapMB[0], heapLastMB: qa.heapMB[qa.heapMB.length - 1], heapMaxMB: Math.max(...qa.heapMB, 0), draws: qa.drawCalls, tris: qa.triangles, score: qa.score, cam: qa.cam, minute: qa.minute, phase: qa.phase, incidents: qa.incidents, errors: qa.errors, logs: logs.filter((l) => !l.startsWith('log:')).slice(0, 20) };
writeFileSync(`${out}.json`, JSON.stringify(summary, null, 1));
console.log(JSON.stringify(summary));
await browser.close(); server.close();
