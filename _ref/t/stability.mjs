import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { serve } from '../scripts/serve.mjs';
import { check, finish, fixturesDir, chromiumPath } from './util.mjs';

const files = fs.readdirSync(fixturesDir).filter((f) => f.endsWith('.png')).slice(0, 4).map((f) => path.join(fixturesDir, f));
const server = await serve(4235, null);
const browser = await chromium.launch({ executablePath: chromiumPath(), args: ['--no-sandbox'] });
const logs = [];

const open = async () => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && logs.push(m.type() + ': ' + m.text()));
  page.on('pageerror', (e) => logs.push('pageerror: ' + e.message));
  await page.goto('http://localhost:4235/');
  await page.setInputFiles('#pick-files', files);
  await page.waitForSelector('.chip');
  await page.click('#go');
  await page.waitForFunction(() => window.__studio && window.__studio.state.stage === 'work', null, { timeout: 120000 });
  await page.waitForTimeout(600);
  return page;
};

await check('S1 changing the theme or language in Settings updates the open sheet in place', async () => {
  const page = await open();
  await page.click('#more-btn');
  await page.getByRole('menuitem', { name: 'Settings' }).click();
  await page.waitForSelector('#settings-sheet[open]');
  await page.fill('#px-url', 'https://proxy.example.com/api/fetch');
  await page.evaluate(() => {
    window.__sheet = document.getElementById('settings-sheet');
    window.__theme = document.getElementById('set-theme');
    window.__opened = 0;
    new MutationObserver((list) => { for (const m of list) for (const n of m.addedNodes) if (n.id === 'settings-sheet') window.__opened++; }).observe(document.body, { childList: true });
  });
  await page.locator('#set-theme').getByRole('radio', { name: 'Dark' }).click();
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
  assert.equal(await page.evaluate(() => document.getElementById('set-theme') === window.__theme), true);
  await page.locator('#set-lang').getByRole('radio', { name: 'العربية' }).click();
  await page.waitForFunction(() => document.documentElement.dir === 'rtl' && document.querySelector('#settings-sheet h2').textContent === 'الإعدادات');
  const state = await page.evaluate(() => ({ same: document.getElementById('settings-sheet') === window.__sheet, open: document.getElementById('settings-sheet').open, reopened: window.__opened, focus: document.activeElement.dataset.value, url: document.getElementById('px-url').value }));
  assert.deepEqual(state, { same: true, open: true, reopened: 0, focus: 'ar', url: 'https://proxy.example.com/api/fetch' });
  await page.click('#set-save');
  await page.waitForSelector('#settings-sheet', { state: 'detached' });
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('hs:prefs')).proxyUrl), 'https://proxy.example.com/api/fetch');
  await page.context().close();
});

await check('S2 a file dropped while the app is busy is swallowed instead of opening in the tab', async () => {
  const page = await open();
  const result = await page.evaluate(() => {
    const { state } = window.__studio;
    const stage = state.stage;
    state.stage = 'busy';
    const dt = new DataTransfer();
    dt.items.add(new File([new Uint8Array([1, 2, 3])], 'icon.png', { type: 'image/png' }));
    const out = {};
    for (const type of ['dragenter', 'dragover', 'drop']) {
      const e = new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt });
      document.body.dispatchEvent(e);
      out[type] = e.defaultPrevented;
    }
    out.overlay = !!document.getElementById('drop-overlay');
    out.stage = state.stage;
    state.stage = stage;
    return out;
  });
  assert.deepEqual(result, { dragenter: true, dragover: true, drop: true, overlay: false, stage: 'busy' });
  await page.context().close();
});

await check('S3 no console errors', () => assert.deepEqual(logs, []));

await browser.close();
server.close && server.close();
finish();
