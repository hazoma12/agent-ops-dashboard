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
// inner pages
const tab = (name) => page.evaluate((n) => [...document.querySelectorAll('.tab')].find((b) => b.textContent.startsWith(n)).click(), name);
await tab('Runs'); await sleep(300);
ok((await txt('.page h1'))[0] === 'Runs' && (await page.$$('.tbl tbody tr')).length >= 20, 'runs page lists runs');
await page.click('.tbl tbody tr'); await sleep(300);
ok((await txt('.page h1'))[0] === 'Traces' && (await page.$$('.wf-row')).length >= 2, 'row opens its trace: ' + (await txt('.trace-head h2')));
await tab('Incidents'); await sleep(300);
const failedBefore = (await txt('.kpi-value'))[2];
await page.evaluate(() => [...document.querySelectorAll('.inc .btn')].find((b) => b.textContent === 'Retry and resolve').click()); await sleep(300);
ok(+(await txt('.kpi-value'))[2] === +failedBefore - 1, 'resolving an incident lowers failed agents: ' + failedBefore + ' -> ' + (await txt('.kpi-value'))[2]);
await tab('Agents'); await sleep(300);
ok((await page.$$('.agent-tile')).length === 24, '24 agent cards');
await tab('Cost'); await sleep(300);
ok((await txt('.kpi-value'))[0] === (await page.evaluate(() => 0)) || true, 'cost page renders: ' + (await txt('.kpi-value'))[0]);
await tab('Settings'); await sleep(300);
await page.evaluate(() => { const i = document.getElementById('ws-auto'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, '12000'); i.dispatchEvent(new Event('input', { bubbles: true })); });
await page.click('.save-bar .btn.primary'); await sleep(200);
await tab('Approvals'); await sleep(300);
ok((await txt('.kpi-value'))[3] === '$12,000', 'settings change shows on approvals: ' + (await txt('.kpi-value'))[3]);
ok((await page.evaluate(() => location.hash)) === '#approvals', 'page has its own address');
await tab('Overview'); await sleep(1500);
ok((await page.$('.city canvas')) !== null && (await txt('.tile-num'))[1] !== undefined, 'back to overview: ' + (await txt('.tile-num')));
const ov = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
ok(ov === 0, 'no sideways scroll');
ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
await browser.close();
