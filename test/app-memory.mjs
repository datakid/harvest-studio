import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { serve } from '../scripts/serve.mjs';
import { check, finish, chromiumPath } from './util.mjs';

const server = await serve(4212);
const browser = await chromium.launch({ executablePath: chromiumPath(), args: ['--no-sandbox'] });
const page = await browser.newPage({ bypassCSP: true });
const tiles = async () => {
  await page.waitForFunction(() => [...document.querySelectorAll('.tile')].slice(0, 8).filter((t) => t.querySelector('img[src]')).length === 8);
  return page.evaluate(async () => Object.fromEntries(await Promise.all([...document.querySelectorAll('.tile')].slice(0, 8).map(async (t) => [t.textContent, await (await fetch(t.querySelector('img[src]').src)).text()]))));
};
const stored = () => page.evaluate(async () => (await Promise.all((await caches.keys()).filter((n) => n.startsWith('art-')).map(async (n) => (await (await caches.open(n)).keys()).length))).reduce((a, b) => a + b, 0));

await check('traced icons are remembered and draw the same on the next visit', async () => {
  await page.goto('http://localhost:4212/');
  const first = await tiles();
  await page.waitForFunction(async () => (await caches.keys()).some((n) => n.startsWith('art-')));
  await page.waitForTimeout(4000);
  const count = await stored();
  assert.ok(count >= 30, String(count));
  await page.reload();
  assert.deepEqual(await tiles(), first);
  assert.equal(await stored(), count);
});

await browser.close();
server.close();
finish();
