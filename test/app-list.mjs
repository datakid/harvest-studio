import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { serve } from '../scripts/serve.mjs';
import { check, finish, chromiumPath } from './util.mjs';

const server = await serve(4210);
const browser = await chromium.launch({ executablePath: chromiumPath(), args: ['--no-sandbox'] });
const page = await browser.newPage();
const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="22" fill="#2a6"/></svg>';
await page.route('**/api/fetch*', (route) => {
  const url = new URL(new URL(route.request().url()).searchParams.get('url'));
  if (url.hostname === 'gone.example.com') return route.fulfill({ status: 200, headers: { 'x-upstream-status': '404' }, body: '' });
  const icon = url.pathname.endsWith('.svg');
  return route.fulfill({ status: 200, headers: { 'x-upstream-status': '200' }, contentType: icon ? 'image/svg+xml' : 'text/html', body: icon ? svg : '<link rel="icon" href="/i.svg">' });
});
await page.route(/example\.com/, (route) => (route.request().url().includes('/api/') ? route.fallback() : route.abort()));
await page.goto('http://localhost:4210/');

const list = (body) => ({ name: 'links.json', mimeType: 'application/json', buffer: Buffer.from(body) });
const note = () => page.locator('#addBox [role="status"]');
const mine = () => page.evaluate(() => document.querySelectorAll('.tile').length);
const wanted = JSON.stringify({ sites: [{ name: 'One', url: 'https://one.example.com' }, { name: 'Gone', url: 'https://gone.example.com' }], more: ['https://two.example.com', 'https://one.example.com'] });

await check('a list adds each site once and names the ones it could not read', async () => {
  await page.setInputFiles('#files', list(wanted));
  await page.waitForSelector('#addBox [role="status"]:has-text("Not read")');
  assert.equal(await note().textContent(), 'Added 2. Not read: Gone.');
  assert.equal(await mine(), 2);
});

await check('the same list again adds nothing twice', async () => {
  await page.click('#addBox .x');
  await page.setInputFiles('#files', list(JSON.stringify(['https://one.example.com', 'https://two.example.com'])));
  await page.waitForSelector('#addBox [role="status"]:has-text("already")');
  assert.equal(await mine(), 2);
});

await check('a file with no addresses is refused', async () => {
  await page.click('#addBox .x');
  await page.setInputFiles('#files', list('{"a":1}'));
  await page.waitForSelector('#addBox [role="status"]:has-text("no site addresses")');
});

await check('the Launcher and Fihrist files are read as lists', async () => {
  const [launcher, fihrist] = await page.evaluate(async () => {
    const { readList } = await import('/app/list.js');
    return Promise.all(['catalogue.json', 'fihrist.json'].map(async (name) => readList([await (await fetch('/config/' + name)).text()]).length));
  });
  assert.equal(launcher, 55);
  assert.ok(fihrist > 60);
});

await browser.close();
server.close();
finish();
