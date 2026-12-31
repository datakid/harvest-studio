import assert from 'node:assert/strict';
import fs from 'node:fs';
import { unzipSync, strFromU8 } from 'fflate';
import { chromium } from 'playwright-core';
import { serve } from '../scripts/serve.mjs';
import { check, finish, chromiumPath } from './util.mjs';

const server = await serve(4211);
const browser = await chromium.launch({ executablePath: chromiumPath(), args: ['--no-sandbox'] });
const context = await browser.newContext({ acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
const svg = (shape) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${shape}</svg>`;
await context.route('**/api/fetch*', (route) => {
  const url = new URL(new URL(route.request().url()).searchParams.get('url'));
  if (url.pathname.endsWith('gone.svg')) return route.fulfill({ status: 200, headers: { 'x-upstream-status': '404' }, body: '' });
  const icon = url.pathname.endsWith('.svg');
  const shape = url.pathname.endsWith('alt.svg') ? '<rect x="12" y="12" width="40" height="40" fill="#c33"/>' : '<circle cx="32" cy="32" r="22" fill="#2a6"/>';
  return route.fulfill({ status: 200, headers: { 'x-upstream-status': '200' }, contentType: icon ? 'image/svg+xml' : 'text/html', body: icon ? svg(shape) : '<link rel="icon" href="/main.svg"><link rel="icon" href="/alt.svg">' });
});
const page = await context.newPage();
await page.goto('http://localhost:4211/');
await page.click('#export');

const build = async () => {
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 150000 }), page.click('#launcherGo')]);
  return JSON.parse(strFromU8(unzipSync(new Uint8Array(fs.readFileSync(await download.path())))['icons/harvest-report.json']));
};
const source = async () => (await build()).items.find((i) => i.key === 'parser').source;

await check('a site icon can be chosen and the Launcher files use it', async () => {
  await page.fill('#sourceApp', 'parser');
  await page.click('.sources .found button >> nth=0');
  await page.click('.sources .choices button[title$="/alt.svg"]');
  const used = await source();
  assert.equal(used.type, 'pinned');
  assert.match(used.href, /alt\.svg$/);
});

await check('the pins copy in the form the workflow reads, and survive a reload', async () => {
  await page.click('#pinCopy');
  const pins = JSON.parse(await page.evaluate(() => navigator.clipboard.readText()));
  assert.match(pins.parser.href, /alt\.svg$/);
  await page.reload();
  await page.click('#export');
  assert.equal(await page.locator('.sources li[data-key="parser"]').count(), 1);
});

await check('a chosen source that cannot be read is named', async () => {
  await page.fill('#sourceApp', 'parser');
  await page.click('.sources .found button >> nth=0');
  await page.fill('#pinAddress', 'https://example.com/gone.svg');
  await page.click('#pinUse');
  await build();
  assert.match(await page.textContent('.launcher .report'), /Chosen source not read: parser\./);
});

await browser.close();
server.close();
finish();
