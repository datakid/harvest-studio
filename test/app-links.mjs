import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { serve } from '../scripts/serve.mjs';
import { check, finish, chromiumPath } from './util.mjs';
import { readLinks } from '../app/list.js';

globalThis.document ||= { documentElement: { lang: 'en' } };
const pairs = (text) => readLinks(text).rows.map((r) => [r.name, r.url]);

await check('pasted text is read as links, with the names beside them', () => {
  assert.deepEqual(pairs('example.com'), [['example', 'https://example.com/']]);
  assert.deepEqual(pairs('My app https://one.example.com\n- [Two](https://two.example.com)\n3. Three: three.example.com'), [['My app', 'https://one.example.com/'], ['Two', 'https://two.example.com/'], ['Three', 'https://three.example.com/']]);
  assert.deepEqual(pairs('a.com,b.com; a.com').map((r) => r[1]), ['https://a.com/', 'https://b.com/']);
  assert.deepEqual(pairs('["https://one.example.com"]').map((r) => r[1]), ['https://one.example.com/']);
  assert.deepEqual(readLinks('just words\nme@example.com'), { rows: [], bad: ['just words', 'me@example.com'] });
});

const server = await serve(4213);
const browser = await chromium.launch({ executablePath: chromiumPath(), args: ['--no-sandbox'] });
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="22" fill="#2a6"/></svg>';
await page.route('**/api/fetch*', (route) => {
  const url = new URL(new URL(route.request().url()).searchParams.get('url'));
  if (url.hostname === 'gone.example.com') return route.fulfill({ status: 200, headers: { 'x-upstream-status': '404' }, body: '' });
  const icon = url.pathname.endsWith('.svg');
  return route.fulfill({ status: 200, headers: { 'x-upstream-status': '200' }, contentType: icon ? 'image/svg+xml' : 'text/html', body: icon ? svg : '<link rel="icon" href="/i.svg">' });
});
await page.route(/example\.com/, (route) => (route.request().url().includes('/api/') ? route.fallback() : route.abort()));
await page.goto('http://localhost:4213/');
await page.waitForSelector('.tile');
const item = (text) => page.locator('.menu button', { hasText: text });

await check('right-click picks the icon and acts on it', async () => {
  const tile = page.locator('.tile').first();
  await tile.click({ button: 'right' });
  assert.equal(await tile.getAttribute('aria-pressed'), 'true');
  await item('Keep look').click();
  assert.equal(await page.locator('.menu').count(), 0);
  assert.ok((await tile.getAttribute('class')).includes('kept'));
});

await check('right-click inside a selection keeps the selection, and Escape only closes the menu', async () => {
  await page.locator('.tile').nth(1).click({ modifiers: ['Control'] });
  await page.locator('.tile').first().click({ button: 'right' });
  assert.equal(await page.locator('.menu p').textContent(), '2 icons selected');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.menu').count(), 0);
  assert.equal(await page.locator('.tile[aria-pressed="true"]').count(), 2);
});

await check('several links are added at once and the failed one stays to retry', async () => {
  await page.click('#add');
  await page.fill('#addBox textarea', 'One one.example.com\ntwo.example.com\nGone gone.example.com');
  assert.equal(await page.textContent('#addBox .primary'), 'Get 3 icons');
  await page.press('#addBox textarea', 'Enter');
  await page.waitForSelector('#addBox [role="status"]:has-text("Not read")');
  assert.equal(await page.inputValue('#addBox textarea'), 'Gone https://gone.example.com/');
  await page.click('#addBox .x');
  assert.equal(await page.locator('.tile').count(), 2);
});

await check('removed icons come back with undo and survive a reload', async () => {
  await page.locator('.tile').first().click({ button: 'right' });
  await item('Remove 2 icons').click();
  await page.click('#toast button');
  await page.waitForFunction(() => document.querySelectorAll('.tile').length === 2);
  await page.waitForTimeout(300);
  await page.reload();
  await page.waitForFunction(() => document.querySelectorAll('.tile').length === 2);
  assert.deepEqual(errors, []);
});

await browser.close();
server.close();
finish();
