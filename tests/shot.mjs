// Usage: node tests/shot.mjs <view> <machineId>[,<id>...]  -> shots/<id>-<view>.png
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
mkdirSync('shots', { recursive: true }); const [view = 'Typist', ids = 'hermit3000'] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 1440, height: 900 } });
p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log(m.type(), m.text().slice(0, 600)); }); p.on('pageerror', (e) => console.log('PAGEERR', e.stack));
await p.goto('file://' + process.cwd() + '/dist/typewriter.html'); await p.waitForFunction(() => window.typewriter?.engine.loaded && !typewriter.engine.anim, null, { timeout: 25000 });
await p.keyboard.type('It was a dark and stormy night;', { delay: 70 }); await p.keyboard.press('Enter'); await p.keyboard.type('the rain fell in Torrents.', { delay: 70 });
for (const id of ids.split(',')) { await p.evaluate(([i, v]) => { typewriter.setMachine(i); typewriter.view(v, true); }, [id, view]); await p.waitForTimeout(500); await p.screenshot({ path: `shots/${id}-${view.replace(' ', '')}.png` }); }
await b.close();
