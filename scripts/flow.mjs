// Click-through check: drives the main controls and fails on page errors.
import chromium from '@sparticuz/chromium';
import puppeteer from 'puppeteer-core';
const [url, w = '1440', h = '1043'] = process.argv.slice(2);
const browser = await puppeteer.launch({ args: [...chromium.args, '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], executablePath: await chromium.executablePath(), headless: true, defaultViewport: { width: +w, height: +h } });
const page = await browser.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
page.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
await page.goto(url, { waitUntil: 'load' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const txt = (sel) => page.$$eval(sel, (els) => els.map((e) => e.textContent.trim()));
const ok = (c, m) => console.log(c ? '  ok  ' : '  FAIL', m);
await sleep(2500);
ok((await txt('.tile-num')).join() === '12,3', 'tiles show 12 running / 3 failed: ' + (await txt('.tile-num')));
ok((await txt('.success .big'))[0].startsWith('96.4'), 'headline 96.4%: ' + (await txt('.success .big')));
// segmented strip
await page.click('.strip [data-seg="runs"]'); await sleep(100);
ok((await txt('.tile-label')).join() === 'In flight,Failed', 'Runs segment relabels tiles: ' + (await txt('.tile-label')) + ' ' + (await txt('.tile-num')));
await page.click('.strip [data-seg="agents"]');
// research retry via label
await page.click('.anchor.bad .tag'); await sleep(150);
ok((await page.$('.tag-pop')) !== null, 'research label opens actions');
await page.evaluate(() => [...document.querySelectorAll('.tag-pop .btn')].find((b) => b.textContent === 'Retry now').click()); await sleep(300);
ok((await txt('.tile-num'))[1] === '2', 'retry drops failed to 2: ' + (await txt('.tile-num')));
ok((await txt('.anchor .tag-sub')).some((t) => t.includes('healthy')), 'research label now healthy');
// approve via live tasks
await page.evaluate(() => [...document.querySelectorAll('.task .pill')].find((b) => b.textContent === 'Needs approval').click()); await sleep(100);
await page.evaluate(() => [...document.querySelectorAll('.task .pill')].find((b) => b.textContent === 'Approve').click()); await sleep(300);
ok(!(await txt('.task .pill')).includes('Needs approval'), 'approval resolved in tasks: ' + (await txt('.task .pill')));
ok(!(await txt('.anchor .tag-sub')).some((t) => t.includes('Needs approval')), 'billing label updated');
// budget +
const before = (await txt('.gauge-sub'))[0];
await page.click('.gauge-btn[aria-label^="Raise"]'); await sleep(100);
ok((await txt('.gauge-sub'))[0] !== before, 'budget + changes limit: ' + (await txt('.gauge-sub')));
// latency row toggle
const b50 = (await txt('.latency .big'))[0];
await page.evaluate(() => [...document.querySelectorAll('button.cell')].find((b) => b.textContent === 'p95').click()); await sleep(100);
ok((await txt('.latency .big'))[0] !== b50, 'p95 toggle changes latency: ' + b50 + ' -> ' + (await txt('.latency .big')));
// agent dropdown focuses an agent and swaps the agent card
await page.click('.chip-agents'); await sleep(100);
await page.evaluate(() => [...document.querySelectorAll('.agent-menu button')].find((b) => b.textContent.includes('Triage Agent')).click()); await sleep(600);
ok((await txt('.agent h2'))[0] === 'Triage Agent', 'agent card follows selection: ' + (await txt('.agent h2')));
ok((await txt('.chip-agents'))[0].includes('Triage'), 'chip shows selection');
await page.click('.city-zoom [aria-label="Reset view"]'); await sleep(200);
ok((await txt('.agent h2'))[0] === 'Support Agent', 'reset returns to support');
// scrubber keyboard
await page.focus('.scrub'); await page.keyboard.press('Home'); await sleep(50);
ok((await page.$eval('.scrub', (e) => e.getAttribute('aria-valuetext'))) === 'Up to 11AM', 'scrubber moves: ' + (await page.$eval('.scrub', (e) => e.getAttribute('aria-valuetext'))));
// search
await page.click('.nav-right .round[aria-label="Search agents"]'); await sleep(100);
await page.type('.search-field input', 'pric'); await page.keyboard.press('Enter'); await sleep(300);
ok((await txt('.agent h2'))[0] === 'Pricing Agent', 'search picks pricing: ' + (await txt('.agent h2')));
// bell
await page.click('.nav-right .round[aria-label^="Notifications"]'); await sleep(100);
ok((await txt('.bell-pop .notice b')).length >= 1, 'bell lists notices: ' + (await txt('.bell-pop .notice b')));
await page.keyboard.press('Escape');
// live toggle
await page.click('.chip-live'); await sleep(100);
const spend = (await txt('.spend .big'))[0]; await sleep(4500);
ok((await txt('.spend .big'))[0] === spend && (await txt('.live-dot'))[0] === 'Paused', 'pause freezes data');
await page.click('.chip-live'); await sleep(4500);
ok((await txt('.spend .big'))[0] !== spend, 'resume updates spend: ' + spend + ' -> ' + (await txt('.spend .big')));
// tab toast
await page.evaluate(() => [...document.querySelectorAll('.tab')].find((b) => b.textContent === 'Runs').click()); await sleep(100);
ok((await txt('.toast span')).length === 1, 'tab toast: ' + (await txt('.toast span')));
const ov = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
ok(ov === 0, 'no sideways scroll');
ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
await browser.close();
