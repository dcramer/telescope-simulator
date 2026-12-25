// Traces the yard's light and writes public/data/yard-light.bin. Run it after moving anything big in the yard or any lamp.
// Usage: node tools/bake-light.mjs <dev server url> [rays per point]
import { chromium } from 'playwright-core';
import { writeFileSync } from 'node:fs';
const [url, rays = '128'] = process.argv.slice(2), b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--enable-gpu'] }), page = await b.newPage();
page.on('console', (m) => { if (m.text().startsWith('bake')) console.log(m.text()); }); page.on('pageerror', (e) => console.log(e.message));
await page.goto(url); await page.waitForFunction('window.ready', null, { timeout: 60000 });
const s = await page.evaluate(async (n) => { game.paused = true; const { bake } = await import('/src/world/bake.ts'); const o = await bake(game.yard, n, (t) => console.log('bake ' + t)); let s = ''; for (let i = 0; i < o.length; i += 32768) s += String.fromCharCode(...o.subarray(i, i + 32768)); return btoa(s); }, +rays);
writeFileSync('public/data/yard-light.bin', Buffer.from(s, 'base64')); console.log('written'); await b.close();
