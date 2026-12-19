import chromium from '@sparticuz/chromium';
import puppeteer from 'puppeteer-core';
// usage: node shot.mjs url out.png width height [dpr] [waitMs]
const [url, out, w = '1440', h = '1043', dpr = '1', wait = '2500'] = process.argv.slice(2);
const browser = await puppeteer.launch({
  args: [...chromium.args, '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--allow-file-access-from-files'],
  executablePath: await chromium.executablePath(), headless: true,
  defaultViewport: { width: +w, height: +h, deviceScaleFactor: +dpr },
});
const page = await browser.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errs.push(m.type() + ': ' + m.text()); });
await page.goto(url, { waitUntil: 'load' });
await new Promise((r) => setTimeout(r, +wait));
const full = process.env.FULL === '1';
await page.screenshot({ path: out, fullPage: full });
const info = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, sh: document.documentElement.scrollHeight, gl: !!document.createElement('canvas').getContext('webgl2') }));
console.log(JSON.stringify(info), errs.slice(0, 10).join('\n'));
await browser.close();
