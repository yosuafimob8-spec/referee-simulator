// Screenshot / benchmark the Football Engine viewer in headless Chrome.
// node scripts/capture.mjs <url-query> <outPrefix> [seconds] [width] [height] [cpuThrottle]
import puppeteer from 'puppeteer-core';
import { createServer } from 'node:http';
import { readFileSync, existsSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
const [query = 'seed=1', out = 'qa/out/shot', secs = '20', W = '1280', H = '720', throttle = '1', shots = '4'] = process.argv.slice(2);
const root = process.env.ROOT || 'dist';
const types = { '.html': 'text/html', '.js': 'text/javascript', '.glb': 'model/gltf-binary', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json', '.css': 'text/css', '.mp3':'audio/mpeg' };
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
  await page.click('.ref-v3 .careerbtn');await page.waitForSelector('.ref-v3 .careerpanel:not([hidden])');await page.screenshot({path:out+'-career.png'});await page.evaluate(()=>[...document.querySelectorAll('.ref-v3 .careerpanel button')].find(b=>b.textContent==='Ujian kualifikasi').click());await page.screenshot({path:out+'-exam.png'});await page.evaluate(()=>[...document.querySelectorAll('.ref-v3 .careerpanel button')].find(b=>b.textContent==='Batalkan').click());await page.evaluate(()=>[...document.querySelectorAll('.ref-v3 .careerpanel button')].find(b=>b.textContent==='Kembali ke pertandingan').click());
  const started = await page.evaluate(() => {
    const b = [...document.querySelectorAll('button')].find(b => b.textContent === 'Peluit kickoff' && !b.disabled);
    if (!b) return false;
    b.click(); return true;
  });
  if (!started) throw Error('Human kickoff button unavailable');
  await page.waitForFunction(() => window.__engineQA?.phase === 'playing', {timeout: 90000});
  const hud = await page.evaluate(() => {
    const wheel=document.querySelector('.ref-v3 .wheel');
    return {build:document.querySelector('.ref-v3')?.dataset.build,wheelHidden:!!wheel&&getComputedStyle(wheel).display==='none',selects:document.querySelectorAll('.ref-v3 select').length,malePlayers:window.__engineQA?.malePlayers,candidatePlayers:window.__engineQA?.candidatePlayers,width:innerWidth,height:innerHeight};
  });
  if(hud.build!=='V0.3.4-INTEGRATED'||!hud.wheelHidden||hud.selects!==0||hud.malePlayers!==22||(query.includes('model=makehuman')&&hud.candidatePlayers!==20))throw Error('HUD failed: '+JSON.stringify(hud));
  console.log('V0.3 integrated HUD check: '+JSON.stringify(hud));
  await page.screenshot({path:out+'-first-person.png'});
  await page.click('.ref-v3 .assist');await page.waitForFunction(()=>document.querySelector('.ref-v3 .assist')?.getAttribute('aria-pressed')==='false');await page.click('.ref-v3 .assist');await page.waitForFunction(()=>document.querySelector('.ref-v3 .assist')?.getAttribute('aria-pressed')==='true');
  await page.keyboard.press('c');
  await page.waitForFunction(()=>document.querySelector('.ref-v3 .camera')?.textContent==='Kamera 1P');
  await page.screenshot({path:out+'-third-person.png'});
  await page.keyboard.press('c');
  await page.keyboard.press('Space');
  await page.waitForFunction(()=>{const el=document.querySelector('.ref-v3 .wheel');return el&&getComputedStyle(el).display!=='none';});
  await page.waitForFunction(()=>window.__engineQA?.phase==='awaitingDecision');
  await page.screenshot({path:out+'-radial.png'});
  await page.click('.ref-v3 .pickplayer');
  await page.waitForSelector('.ref-v3 .playerpicker:not([hidden])');
  await page.screenshot({path:out+'-player-select.png'});
  await page.click('.ref-v3 .playerlist button');
  await page.waitForFunction(()=>!document.querySelector('.ref-v3 .wheel').hidden && document.querySelector('.ref-v3 .playerpicker').hidden);
  await page.click('.ref-v3 .slice[aria-label="VAR / Replay"]');
  await page.waitForSelector('.ref-v3 .replaybar:not([hidden])');
  await page.screenshot({path:out+'-replay.png'});
  await page.evaluate(()=>[...document.querySelectorAll('.ref-v3 .replaycontrols button')].find(b=>b.textContent==='Garis: OFF').click());await page.waitForFunction(()=>document.querySelector('.ref-v3')?.dataset.replayLine==='true');await page.evaluate(()=>[...document.querySelectorAll('.ref-v3 .replaycontrols button')].find(b=>b.textContent==='Frame ▶').click());await page.screenshot({path:out+'-replay-line.png'});
  await page.evaluate(()=>[...document.querySelectorAll('.ref-v3 .replaybar button')].find(b=>b.textContent==='Kembali').click());
  const choice=await page.evaluate(()=>{const b=[...document.querySelectorAll('.ref-v3 .slice')].find(x=>x.getAttribute('aria-label')==='Peluit keliru');if(!b)return false;b.click();return true;});
  if(!choice)throw Error('Wrong-whistle option missing');
  await page.waitForFunction(()=>{const el=document.querySelector('.ref-v3 .wheel');return el&&getComputedStyle(el).display==='none';});
  // Deliberately issue a caution through the real menu; this is a UI test, not a natural foul.
  await page.waitForFunction(()=>window.__engineQA?.phase==='playing',{timeout:90000});
  await page.keyboard.press('Space');
  await page.waitForFunction(()=>window.__engineQA?.phase==='awaitingDecision');
  await page.click('.ref-v3 .pickplayer');
  await page.click('.ref-v3 .playerlist button');
  await page.click('.ref-v3 .slice[aria-label="Pelanggaran"]');
  await page.click('.ref-v3 .slice[aria-label="Bebas langsung"]');
  await page.click('.ref-v3 .slice');
  await page.click('.ref-v3 .slice[aria-label="Kartu kuning"]');
  await page.waitForFunction(()=>document.querySelector('.ref-v3')?.dataset.cardView==='visible');
  await page.waitForFunction(()=>window.__engineQA?.phase!=='awaitingDecision');
  await new Promise(r=>setTimeout(r,1800));
  await page.screenshot({path:out+'-card-first-person.png'});
  await page.waitForFunction(()=>document.querySelector('.ref-v3')?.dataset.cardView==='hidden',{timeout:90000});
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
const med = (a) => { const b = (a ?? []).slice(30).sort((x, y) => x - y); return b.length ? +b[Math.floor(b.length / 2)].toFixed(2) : 0; };
const p95 = (a) => { const b = (a ?? []).slice(30).sort((x, y) => x - y); return b.length ? +b[Math.floor(b.length * 0.95)].toFixed(2) : 0; };
const summary = { simMsMed: med(qa.simMs), simMsP95: p95(qa.simMs), viewMsMed: med(qa.viewMs), viewMsP95: p95(qa.viewMs), renderMsMed: med(qa.renderMs), query, frames: qa.frames, fpsAvg: ft.length ? 1000 / (ft.reduce((a, b) => a + b, 0) / ft.length) : 0, p50ms: pct(0.5), p95ms: pct(0.95), p99ms: pct(0.99),
  heapFirstMB: qa.heapMB[0], heapLastMB: qa.heapMB[qa.heapMB.length - 1], gpuMem: [qa.gpuMem?.[0], qa.gpuMem?.[qa.gpuMem.length - 1]], heapSeries: qa.heapMB.filter((_, i) => i % 5 === 0).map((v) => +v.toFixed(1)), heapMaxMB: Math.max(...qa.heapMB, 0), draws: qa.drawCalls, tris: qa.triangles, score: qa.score, cam: qa.cam, minute: qa.minute, phase: qa.phase, incidents: qa.incidents, incidentTypes:qa.incidentTypes, malePlayers:qa.malePlayers,candidatePlayers:qa.candidatePlayers, simTime:qa.simTime, errors: qa.errors, logs: logs.filter((l) => !l.startsWith('log:')).slice(0, 20) };
writeFileSync(`${out}.json`, JSON.stringify(summary, null, 1));
console.log(JSON.stringify(summary));
if(process.env.HUMAN_CAPTURE==='1'&&qa.errors?.length)throw Error('Browser errors: '+JSON.stringify(qa.errors));
await browser.close(); server.close();
