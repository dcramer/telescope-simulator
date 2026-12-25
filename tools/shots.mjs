// Drives the page in headless Chrome on the real GPU. Usage: node tools/shots.mjs <url> <script.mjs>
// The script default-exports async ({ page, shot }) => {}.
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
const [url, script] = process.argv.slice(2);
mkdirSync('.shots', { recursive: true });
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--enable-gpu', '--autoplay-policy=no-user-gesture-required'] });
const page = await b.newPage({ viewport: { width: +(process.env.W ?? 1440), height: +(process.env.H ?? 810) } });
page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|ReadPixels/.test(m.text())) console.log('[' + m.type() + ']', m.text().slice(0, 1500)); });
page.on('pageerror', (e) => console.log('[pageerror]', e.stack?.slice(0, 800)));
await page.goto(url);
const shot = (n, type = 'jpeg') => page.screenshot({ path: `.shots/${n}.jpg`, type, quality: 88 });
try { await (await import(resolve(script))).default({ page, shot, b }); } catch (e) { console.log('SCRIPT', e.message.slice(0, 1200)); await shot('failure').catch(() => {}); }
await b.close();
