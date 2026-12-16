import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { serve } from '../scripts/serve.mjs';
import { check, finish, fixturesDir, chromiumPath } from './util.mjs';
import { markName } from '../src/site-marks.js';

const files = fs.readdirSync(fixturesDir).filter((f) => f.endsWith('.png')).map((f) => path.join(fixturesDir, f));
const server = await serve(4193);
const browser = await chromium.launch({ executablePath: chromiumPath(), args: ['--no-sandbox'] });
const logs = [];
const open = async (viewport = { width: 1280, height: 900 }, prefs = null) => {
  const ctx = await browser.newContext({ viewport, acceptDownloads: true });
  await ctx.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
  if (prefs) await ctx.addInitScript((p) => localStorage.setItem('hs:prefs', JSON.stringify(p)), prefs);
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && logs.push(m.text()));
  page.on('pageerror', (e) => logs.push('pageerror: ' + e.message));
  await page.goto('http://localhost:4193/');
  await page.waitForSelector('#go');
  return page;
};
const harvestFiles = async (page) => {
  await page.setInputFiles('#pick-files', files);
  await page.waitForSelector('.chip');
  await page.click('#go');
  await page.waitForFunction(() => window.__studio.state.stage === 'work', null, { timeout: 120000 });
  await page.waitForTimeout(400);
};

await check('H1 the home shows the title, four ways in, the shipped sets and the v3 and v4 choice', async () => {
  const page = await open();
  assert.equal(await page.locator('h1').count(), 1);
  assert.deepEqual(await page.locator('.methods button').allInnerTexts(), ['Websites', 'Files & folders', 'JSON', 'Logo maker']);
  for (const id of ['#harvest-catalogue', '#harvest-fihrist', '#harvest-both', '#target-pick', '#pick-files', '#pick-folder']) assert.equal(await page.locator(id).count(), 1, id);
  assert.match(await page.locator('#harvest-both').innerText(), /104/);
  await page.locator('#target-pick').getByRole('radio').first().click();
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('hs:prefs')).target), 'v3');
  await page.context().close();
});

await check('H2 the way in can change, and a pasted JSON is checked before it is reviewed', async () => {
  const page = await open();
  await page.click('[data-mode="files"]');
  assert.equal(await page.locator('.dropzone').count(), 1);
  await page.click('[data-mode="json"]');
  await page.fill('#json-field', '{ nope');
  await page.click('#go');
  assert.match(await page.locator('#counts').innerText(), /JSON/);
  await page.fill('#json-field', '[{"name":"alt","url":"https://example.org"}]');
  assert.equal(await page.locator('#go-label').innerText(), 'Review JSON');
  await page.click('#go');
  await page.waitForSelector('.chip, .scan');
  assert.equal(await page.locator('[data-mode="sites"]').getAttribute('aria-pressed'), 'true');
  await page.context().close();
});

await check('H3 the logo maker harvests the logo it draws', async () => {
  const page = await open();
  await page.click('[data-mode="logo"]');
  await page.fill('.logo-name input[type="text"]', 'Nova');
  await page.locator('.logo-designs button[title="Spark"]').click();
  await page.getByRole('button', { name: 'Open in editor' }).click();
  await page.waitForFunction(() => window.__studio.state.stage === 'work', null, { timeout: 60000 });
  const recs = await page.evaluate(() => [...window.__studio.state.records.values()].map((r) => [r.key, r.hasImage]));
  assert.deepEqual(recs, [['nova', true]]);
  await page.context().close();
});

await check('H4 design for site appears for exactly one address', async () => {
  const page = await open();
  await page.fill('#urls', 'github.com');
  assert.equal(await page.locator('#design-site').isVisible(), true);
  await page.fill('#urls', 'github.com\ngitlab.com');
  assert.equal(await page.locator('#design-site').isVisible(), false);
  await page.fill('#urls', 'github.com');
  await page.click('#design-site');
  await page.getByRole('button', { name: 'Open in editor' }).click();
  await page.waitForFunction(() => window.__studio.state.stage === 'work', null, { timeout: 60000 });
  const item = await page.evaluate(() => [...window.__studio.state.items.values()].map((i) => [i.key, i.url]));
  assert.equal(item.length, 1);
  assert.equal(item[0][0], 'github');
  assert.match(item[0][1], /github\.com/);
  await page.context().close();
});

await check('H5 a selected icon offers a logo redraw and an export of just that selection', async () => {
  const page = await open();
  await harvestFiles(page);
  assert.equal(await page.locator('#design-logo-open').count(), 0);
  await page.locator('.gallery .cell').first().click();
  await page.waitForSelector('#design-logo-open');
  const before = await page.evaluate(() => window.__studio.state.records.size);
  await page.click('#design-logo-open');
  await page.getByRole('button', { name: 'Replace icon' }).click();
  await page.waitForFunction(() => !document.getElementById('design-logo'), null, { timeout: 30000 });
  assert.equal(await page.evaluate(() => window.__studio.state.records.size), before);
  await page.click('#export-selection-open');
  await page.waitForSelector('#cu-sizes');
  assert.match(await page.locator('.exp-scope').innerText(), /Selection · 1/);
  await page.context().close();
});

await check('H6 the export size presets fill the field and let go when it is edited by hand', async () => {
  const page = await open();
  await harvestFiles(page);
  await page.getByRole('button', { name: /^Export/ }).first().click();
  await page.getByRole('radio', { name: 'Custom' }).click();
  await page.waitForSelector('#size-presets');
  await page.getByRole('button', { name: 'Favicon' }).click();
  assert.equal(await page.inputValue('#cu-sizes'), '16, 32, 48, 180');
  assert.equal(await page.getByRole('button', { name: 'Favicon' }).getAttribute('aria-pressed'), 'true');
  await page.fill('#cu-sizes', '16, 48');
  assert.equal(await page.getByRole('button', { name: 'Favicon' }).getAttribute('aria-pressed'), 'false');
  await page.context().close();
});

await check('H7 without a proxy a well known site falls back to its bundled mark and says so', async () => {
  const page = await open();
  await page.fill('#urls', 'github.com');
  await page.click('#go');
  await page.waitForFunction(() => window.__studio.state.stage === 'work', null, { timeout: 60000 });
  const item = await page.evaluate(() => {
    const i = [...window.__studio.state.items.values()][0];
    return { status: i.status, source: i.source, flags: i.flags || [] };
  });
  assert.equal(item.status, 'found');
  assert.deepEqual(item.source, { type: 'bundled', href: 'marks/github.svg' });
  assert.ok(item.flags.includes('stale-source'));
  await page.context().close();
});

await check('H8 an unknown site gets no stand-in mark', async () => {
  const page = await open();
  await page.fill('#urls', 'example.org');
  await page.click('#go');
  await page.waitForFunction(() => window.__studio.state.stage === 'work' || window.__studio.state.error, null, { timeout: 60000 });
  const item = await page.evaluate(() => [...window.__studio.state.items.values()].map((i) => i.status));
  assert.ok(!item.includes('found'));
  await page.context().close();
});

await check('H9 mark names are read from the host, never from a look-alike', () => {
  assert.equal(markName('https://github.com/'), 'github');
  assert.equal(markName('https://www.google.com/'), 'google');
  assert.equal(markName('https://docs.github.com/en'), 'github');
  assert.equal(markName('https://twitter.com/'), 'x');
  assert.equal(markName('https://x.com/'), 'x');
  assert.equal(markName('https://notion.so/'), 'notion');
  assert.equal(markName('https://evil-github.com/'), null);
  assert.equal(markName('https://github.com.evil.org/'), null);
  assert.equal(markName('https://example.org/'), null);
  assert.equal(markName('not a url'), null);
});

await check('H10 Arabic names the sets, the groups and the logo tools in Arabic and mirrors the arrows', async () => {
  const page = await open({ width: 1280, height: 900 }, { lang: 'ar' });
  assert.equal(await page.evaluate(() => document.documentElement.dir), 'rtl');
  assert.match(await page.locator('#harvest-both').innerText(), /المجموعتان/);
  await page.click('#all-presets');
  await page.waitForSelector('#presets-sheet .preset-list .preset');
  assert.match(await page.locator('#presets-sheet').innerText(), /أدوات التصميم/);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.context().close();
});

await check('H11 the home has no horizontal scroll on a phone', async () => {
  const page = await open({ width: 390, height: 844 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  for (const b of await page.locator('.methods button').all()) assert.ok((await b.boundingBox()).height >= 44);
  await page.context().close();
});

await check('H12 no console errors', () => {
  assert.deepEqual(logs.filter((l) => !/Failed to load resource|net::ERR_FAILED/.test(l)), []);
});

await browser.close();
server.close();
finish();
