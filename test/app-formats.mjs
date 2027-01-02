import assert from 'node:assert/strict';
import fs from 'node:fs';
import { unzipSync } from 'fflate';
import { chromium } from 'playwright-core';
import { serve } from '../scripts/serve.mjs';
import { decodeJxl } from '../core/codecs.js';
import { check, finish, chromiumPath } from './util.mjs';

const server = await serve(4209);
const browser = await chromium.launch({ executablePath: chromiumPath(), args: ['--no-sandbox'] });
const page = await browser.newPage({ acceptDownloads: true });
await page.goto('http://localhost:4209/');
await page.click('#export');
const go = page.locator('#exportBox footer .primary');

await check('export waits for every icon before it counts', async () => {
  await page.waitForFunction(() => !document.querySelector('#exportBox footer .primary').disabled);
  assert.equal(await go.textContent(), 'Export 110 files');
});

await check('the original artwork switch is not a browser checkbox', async () => {
  const toggle = page.locator('#exportBox [role="switch"]');
  await toggle.click();
  assert.equal(await toggle.getAttribute('aria-checked'), 'true');
  await toggle.click();
  assert.equal(await page.locator('#exportBox input[type="checkbox"]').count(), 0);
});

await check('AVIF and JPEG XL export as real images of the chosen size', async () => {
  for (const name of ['AVIF', 'JXL', 'SVG', 'PNG', '64', '512']) await page.click(`#exportBox .chip:text-is("${name}")`);
  assert.equal(await go.textContent(), 'Export 110 files');
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 200000 }), go.click()]);
  const zip = unzipSync(new Uint8Array(fs.readFileSync(await download.path())));
  const names = Object.keys(zip);
  assert.equal(names.filter((n) => n.endsWith('.avif')).length, 55);
  assert.equal(names.filter((n) => n.endsWith('.jxl')).length, 55);
  const avif = Buffer.from(zip[names.find((n) => n.endsWith('.avif'))]);
  const width = await page.evaluate(async (data) => (await createImageBitmap(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type: 'image/avif' }))).width, avif.toString('base64'));
  assert.equal(width, 64);
  const jxl = await decodeJxl(zip[names.find((n) => n.endsWith('.jxl'))]);
  assert.equal(jxl.width, 64);
});

await browser.close();
server.close();
finish();
