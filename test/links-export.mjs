import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { scanJson } from '../core/sources.js';
import { clip, linkCount, safeHref, urlList } from '../src/links.js';
import { linkFile, linkText } from '../src/links-format.js';
import { serve } from '../scripts/serve.mjs';
import { check, finish, fixturesDir, chromiumPath } from './util.mjs';

const rows = [
  { key: 'alpha', name: 'Alpha, Inc', url: 'https://alpha.example.com/', group: 'core', status: 'found', source: { type: 'png', href: 'https://alpha.example.com/icon.png' } },
  { key: 'beta', name: 'بيتا "quoted"', url: 'https://beta.example.com/app', group: '', status: 'found', source: { type: 'svg', href: 'https://beta.example.com/f.svg' } },
  { key: 'gamma', name: '=SUM(A1)', url: '', group: '', status: 'notfound', source: null },
  { key: 'delta', name: 'Delta', url: 'https://alpha.example.com/', group: '', status: 'found', source: null }
];

await check('L1 only http and https addresses become links', () => {
  assert.equal(safeHref('https://a.example.com/x'), 'https://a.example.com/x');
  assert.equal(safeHref(' http://a.example.com '), 'http://a.example.com/');
  for (const bad of ['javascript:alert(1)', 'data:text/html,hi', 'file:///etc/passwd', 'ftp://a.example.com', '', null, undefined, 'not a url']) assert.equal(safeHref(bad), null, String(bad));
});

await check('L2 the address list keeps order, drops empties and repeats', () => {
  assert.deepEqual(urlList(rows), ['https://alpha.example.com/', 'https://beta.example.com/app']);
  assert.equal(linkCount(rows), 2);
  assert.equal(linkText(rows, 'urls'), 'https://alpha.example.com/\nhttps://beta.example.com/app');
  assert.equal(linkText([], 'urls'), '');
});

await check('L3 the CSV quotes cells, guards formulas and opens in Excel with the right encoding', () => {
  const lines = linkText(rows, 'csv').split('\r\n');
  assert.equal(lines[0], 'key,name,url,group,status,icon_source,icon_url');
  assert.equal(lines[1], 'alpha,"Alpha, Inc",https://alpha.example.com/,core,found,png,https://alpha.example.com/icon.png');
  assert.equal(lines[2], 'beta,"بيتا ""quoted""",https://beta.example.com/app,,found,svg,https://beta.example.com/f.svg');
  assert.equal(lines[3], "gamma,'=SUM(A1),,,notfound,,");
  assert.equal(lines.length, 5);
  const file = linkFile(rows, 'csv');
  assert.equal(file.text.charCodeAt(0), 0xfeff);
  assert.equal(file.ext, 'csv');
  assert.equal(linkFile(rows, 'urls').text.charCodeAt(0) === 0xfeff, false);
  assert.equal(linkFile(rows, 'nope').ext, 'txt');
});

await check('L4 the JSON export opens again as a list of sites with the same keys and addresses', () => {
  const data = JSON.parse(linkText(rows, 'json'));
  assert.equal(data.apps.length, 4);
  assert.deepEqual(data.apps[0], { key: 'alpha', name: 'Alpha, Inc', url: 'https://alpha.example.com/', group: 'core', source: { type: 'png', href: 'https://alpha.example.com/icon.png' } });
  assert.equal(data.apps[2].url, null);
  const scan = scanJson(data);
  assert.equal(scan.kind, 'generic');
  assert.equal(scan.fields.urlField, 'url');
  assert.equal(scan.fields.iconField, null);
  assert.deepEqual(scan.targets.map((x) => [x.key, x.url]), [['alpha', 'https://alpha.example.com/'], ['beta', 'https://beta.example.com/app'], ['delta', 'https://alpha.example.com/']]);
});

await check('L5 long values are clipped for display only', () => {
  assert.equal(clip('short'), 'short');
  assert.equal(clip('x'.repeat(300)).length, 200);
  assert.ok(clip('x'.repeat(300)).endsWith('…'));
  assert.equal(clip(null), '');
});

const files = fs.readdirSync(fixturesDir).filter((f) => f.endsWith('.png')).slice(0, 8).map((f) => path.join(fixturesDir, f));
const server = await serve(4234, null);
const browser = await chromium.launch({ executablePath: chromiumPath(), args: ['--no-sandbox'] });
const logs = [];

const open = async (lang = 'en') => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://localhost:4234' });
  const page = await ctx.newPage();
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && logs.push(m.type() + ': ' + m.text()));
  page.on('pageerror', (e) => logs.push('pageerror: ' + e.message));
  await page.addInitScript((l) => localStorage.setItem('hs:prefs', JSON.stringify({ lang: l })), lang);
  await page.goto('http://localhost:4234/');
  await page.setInputFiles('#pick-files', files);
  await page.waitForSelector('.chip');
  await page.click('#go');
  await page.waitForFunction(() => window.__studio && window.__studio.state.stage === 'work', null, { timeout: 120000 });
  await page.waitForTimeout(600);
  page.addr = await page.evaluate(() => {
    const { state } = window.__studio;
    const out = {};
    [...state.records.keys()].sort().forEach((key, i) => {
      const url = i === 1 ? 'javascript:void(0)' : i === 2 ? null : 'https://site-' + key + '.example.com/';
      out[key] = url;
      const item = state.items.get(key) || {};
      state.items.set(key, { ...item, key, url, source: i === 2 ? null : { type: 'png', href: 'https://site-' + key + '.example.com/icon.png' } });
    });
    return out;
  });
  return page;
};

const selectFirst = async (page, n) => {
  await page.locator('.cell').first().click();
  if (n > 1) await page.locator('.cell').nth(n - 1).click({ modifiers: ['Shift'] });
  await page.waitForFunction((n) => document.querySelectorAll('.cell[aria-selected="true"]').length === n, n);
  return page.locator('.cell[aria-selected="true"]').evaluateAll((cells) => cells.map((c) => c.getAttribute('data-key')).sort());
};
const clipboard = (page) => page.evaluate(() => navigator.clipboard.readText());
const withUrl = (page, keys) => keys.map((k) => page.addr[k]).filter(Boolean);
const httpKey = (page) => Object.keys(page.addr).find((k) => /^https:/.test(page.addr[k]));
const nullKey = (page) => Object.keys(page.addr).find((k) => page.addr[k] === null);
const scriptKey = (page) => Object.keys(page.addr).find((k) => /^javascript:/.test(page.addr[k]));
const cell = (page, key) => page.locator('.cell[data-key="' + key + '"]');

await check('L6 the export menu offers the selection, everything and the links', async () => {
  const page = await open();
  await page.click('#export-menu-btn');
  await page.waitForSelector('.popover.menu');
  assert.equal(await page.locator('#menu-export-selected').count(), 0);
  assert.match(await page.locator('#menu-export-all').innerText(), /Export all · 8/);
  assert.equal(await page.locator('#menu-export-visible').count(), 0);
  await page.keyboard.press('Escape');
  const keys = await selectFirst(page, 3);
  await page.click('#export-menu-btn');
  assert.match(await page.locator('#menu-export-selected').innerText(), /Export selected · 3/);
  await page.click('#menu-export-selected');
  await page.waitForSelector('#export-sheet .gate', { timeout: 120000 });
  assert.equal(await page.locator('#exp-launcher-scope [aria-checked="true"]').getAttribute('data-value'), 'selection');
  assert.ok(keys.length === 3);
  await page.context().close();
});

await check('L7 export visible appears only while a filter narrows the grid, and scopes the sheet', async () => {
  const page = await open();
  await page.fill('#search', 'alt');
  await page.waitForTimeout(400);
  const shown = await page.locator('.cell').evaluateAll((cells) => cells.filter((c) => c.offsetParent !== null).length);
  assert.ok(shown >= 1 && shown < 8, String(shown));
  await page.click('#export-menu-btn');
  assert.match(await page.locator('#menu-export-visible').innerText(), new RegExp('Export visible · ' + shown));
  await page.click('#menu-export-visible');
  await page.waitForSelector('#export-sheet .gate', { timeout: 120000 });
  assert.equal(await page.locator('#exp-launcher-scope [aria-checked="true"]').getAttribute('data-value'), 'visible');
  await page.context().close();
});

await check('L8 the links sheet lists addresses as safe links and keeps its controls while the scope changes', async () => {
  const page = await open();
  const keys = await selectFirst(page, 3);
  await page.click('#export-menu-btn');
  await page.click('#menu-links');
  await page.waitForSelector('#links-sheet #links-list .link-row');
  assert.equal(await page.locator('#links-scope [aria-checked="true"]').getAttribute('data-value'), 'selection');
  assert.equal(await page.locator('#links-list .link-row').count(), 3);
  const anchors = await page.locator('#links-list a').evaluateAll((list) => list.map((a) => ({ href: a.getAttribute('href'), target: a.target, rel: a.rel })));
  assert.equal(anchors.length, keys.filter((k) => /^https:/.test(page.addr[k])).length);
  for (const a of anchors) {
    assert.equal(a.target, '_blank');
    assert.match(a.rel, /noopener/);
    assert.match(a.href, /^https:\/\//);
  }
  assert.equal(await page.locator('#links-list .link-row .href.none').count(), keys.filter((k) => page.addr[k] === null).length);
  assert.equal(await page.locator('#links-list a[href^="javascript"]').count(), 0);
  assert.match(await page.locator('#links-count').innerText(), new RegExp(withUrl(page, keys).length + ' of 3'));
  await page.evaluate(() => {
    window.__scope = document.getElementById('links-scope');
    window.__format = document.getElementById('links-format');
    window.__scopeButtons = [...window.__scope.children];
    window.__copy = document.getElementById('links-copy');
  });
  await page.click('#links-scope [data-value="all"]');
  await page.waitForFunction(() => document.querySelectorAll('#links-list .link-row').length === 8);
  await page.click('#links-format [data-value="csv"]');
  await page.waitForFunction(() => document.getElementById('links-preview').textContent.startsWith('key,name,url'));
  const same = await page.evaluate(() => document.getElementById('links-scope') === window.__scope && document.getElementById('links-format') === window.__format && [...window.__scope.children].every((b, i) => b === window.__scopeButtons[i]) && document.getElementById('links-copy') === window.__copy);
  assert.equal(same, true);
  assert.ok(keys.length === 3);
  await page.context().close();
});

await check('L9 copy and download follow the chosen format and scope', async () => {
  const page = await open();
  const keys = await selectFirst(page, 4);
  await page.click('#sel-links');
  await page.waitForSelector('#links-list .link-row');
  await page.click('#links-copy');
  const expected = [...new Set(withUrl(page, keys))].sort();
  assert.deepEqual((await clipboard(page)).split('\n').sort(), expected);
  await page.click('#links-format [data-value="csv"]');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#links-download')]);
  assert.equal(dl.suggestedFilename(), 'harvest-links-selection.csv');
  const bytes = fs.readFileSync(await dl.path());
  assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
  const lines = bytes.toString('utf8').slice(1).split('\r\n');
  assert.equal(lines.length, 5);
  assert.equal(lines[0], 'key,name,url,group,status,icon_source,icon_url');
  await page.click('#links-format [data-value="json"]');
  const [dj] = await Promise.all([page.waitForEvent('download'), page.click('#links-download')]);
  assert.equal(dj.suggestedFilename(), 'harvest-links-selection.json');
  const data = JSON.parse(fs.readFileSync(await dj.path(), 'utf8'));
  assert.deepEqual(data.apps.map((a) => a.key).sort(), keys);
  await page.context().close();
});

await check('L10 the selection bar opens the links for the selection and keeps its buttons in place', async () => {
  const page = await open();
  const keys = await selectFirst(page, 3);
  await page.evaluate(() => {
    window.__bar = document.getElementById('selection-bar');
    window.__buttons = [...window.__bar.querySelectorAll('button')];
  });
  await page.click('#sel-links');
  await page.waitForSelector('#links-list .link-row');
  assert.equal(await page.locator('#links-scope [aria-checked="true"]').getAttribute('data-value'), 'selection');
  assert.equal(await page.locator('#links-list .link-row').count(), 3);
  const n = new Set(withUrl(page, keys)).size;
  await page.click('#links-copy');
  await page.waitForSelector('.toast');
  assert.match(await page.locator('.toast').innerText(), new RegExp('Copied · ' + n));
  assert.equal((await clipboard(page)).split('\n').length, n);
  await page.keyboard.press('Escape');
  await page.waitForSelector('#links-sheet', { state: 'detached' });
  const same = await page.evaluate(() => document.getElementById('selection-bar') === window.__bar && [...window.__bar.querySelectorAll('button')].every((b, i) => b === window.__buttons[i]));
  assert.equal(same, true);
  await page.context().close();
});

await check('L11 right-clicking a tile selects it and opens a menu that exports, copies and opens', async () => {
  const page = await open();
  const key = httpKey(page);
  const first = cell(page, key);
  await first.click({ button: 'right' });
  await page.waitForSelector('.popover.menu');
  assert.equal(await page.locator('.cell[aria-selected="true"]').count(), 1);
  assert.equal(await first.getAttribute('aria-selected'), 'true');
  assert.match(await page.locator('#ctx-export').innerText(), /Export selected · 1/);
  assert.equal(await page.locator('#ctx-open').isEnabled(), true);
  await page.click('#ctx-copy');
  assert.equal(await clipboard(page), page.addr[key]);
  await first.click({ button: 'right' });
  await page.click('#ctx-packs');
  await page.waitForSelector('#export-sheet #download-packs');
  assert.equal(await page.locator('#exp-scope [aria-checked="true"]').getAttribute('data-value'), 'selection');
  await page.keyboard.press('Escape');
  await cell(page, nullKey(page)).click({ button: 'right' });
  await page.waitForSelector('.popover.menu');
  assert.equal(await page.locator('#ctx-open').isDisabled(), true);
  assert.equal(await page.locator('#ctx-copy').isDisabled(), true);
  await page.keyboard.press('Escape');
  await cell(page, scriptKey(page)).click({ button: 'right' });
  await page.waitForSelector('.popover.menu');
  assert.equal(await page.locator('#ctx-open').isDisabled(), true);
  assert.equal(await page.locator('#ctx-copy').isEnabled(), true);
  await page.keyboard.press('Escape');
  await page.context().close();
});

await check('L12 right-clicking inside a selection keeps the selection and counts it', async () => {
  const page = await open();
  const keys = await selectFirst(page, 4);
  await cell(page, keys[2]).click({ button: 'right' });
  await page.waitForSelector('.popover.menu');
  assert.deepEqual(await page.locator('.cell[aria-selected="true"]').evaluateAll((cells) => cells.map((c) => c.getAttribute('data-key')).sort()), keys);
  assert.match(await page.locator('#ctx-export').innerText(), /Export selected · 4/);
  assert.equal(await page.locator('#ctx-open').count(), 0);
  assert.match(await page.locator('#ctx-copy').innerText(), new RegExp('Copy addresses · ' + new Set(withUrl(page, keys)).size));
  await page.click('#ctx-links');
  await page.waitForSelector('#links-list .link-row');
  assert.equal(await page.locator('#links-list .link-row').count(), 4);
  await page.context().close();
});

await check('L13 the Source tab shows the address with a link, copy buttons and a capped site list', async () => {
  const page = await open();
  const key = httpKey(page);
  await cell(page, key).click();
  await page.click('#tabbtn-source');
  const link = page.locator('#tab-source .facts a');
  assert.equal(await link.count(), 1);
  assert.equal(await link.getAttribute('href'), page.addr[key]);
  assert.equal(await link.getAttribute('target'), '_blank');
  await page.locator('#tab-source [data-act="copy-url"]').first().click();
  assert.equal(await clipboard(page), page.addr[key]);
  assert.match(await page.locator('#tab-source .facts dd').last().innerText(), /^png https:\/\/site-/);
  await selectFirst(page, 7);
  assert.equal(await page.locator('#site-list .link-row').count(), 5);
  assert.match(await page.locator('[data-act="more-sites"]').innerText(), /\+2$/);
  await page.click('[data-act="more-sites"]');
  await page.waitForSelector('#links-list .link-row');
  assert.equal(await page.locator('#links-list .link-row').count(), 7);
  await page.context().close();
});

await check('L14 the Arabic interface carries the new labels', async () => {
  const page = await open('ar');
  await selectFirst(page, 2);
  await page.click('#export-menu-btn');
  assert.equal((await page.locator('#menu-links').innerText()).trim(), 'روابط المصدر');
  assert.match(await page.locator('#menu-export-selected').innerText(), /صدّر المحدد/);
  await page.click('#menu-links');
  await page.waitForSelector('#links-list .link-row');
  assert.match(await page.locator('#links-count').innerText(), /من/);
  await page.context().close();
});

await check('L15 a menu closed before its outside listener is armed leaves nothing behind', async () => {
  const page = await open();
  const live = await page.evaluate(async () => {
    const armed = new Set();
    const addReal = document.addEventListener;
    const removeReal = document.removeEventListener;
    document.addEventListener = function (type, fn, opts) {
      if (type === 'pointerdown') armed.add(fn);
      return addReal.call(this, type, fn, opts);
    };
    document.removeEventListener = function (type, fn, opts) {
      if (type === 'pointerdown') armed.delete(fn);
      return removeReal.call(this, type, fn, opts);
    };
    const seen = new Promise((resolve) => {
      new MutationObserver((list, observer) => {
        const el = document.querySelector('.popover.menu');
        if (!el) return;
        observer.disconnect();
        el.dispatchEvent(new Event('dismiss'));
        resolve();
      }).observe(document.body, { childList: true });
    });
    document.getElementById('export-menu-btn').click();
    await seen;
    await new Promise((r) => setTimeout(r, 60));
    document.addEventListener = addReal;
    document.removeEventListener = removeReal;
    return armed.size;
  });
  assert.equal(live, 0);
  await page.context().close();
});

await check('L16 the canvas toolbar keeps its buttons and focus when a toggle changes', async () => {
  const page = await open();
  await page.focus('#faithful-btn');
  await page.evaluate(() => {
    window.__toolbar = document.querySelector('.canvas-toolbar');
    window.__buttons = [...document.querySelectorAll('.canvas-toolbar button')];
  });
  const before = await page.getAttribute('#faithful-btn', 'aria-pressed');
  await page.keyboard.press('Enter');
  await page.waitForFunction((v) => document.getElementById('faithful-btn').getAttribute('aria-pressed') !== v, before);
  const kept = await page.evaluate(() => document.querySelector('.canvas-toolbar') === window.__toolbar && [...document.querySelectorAll('.canvas-toolbar button')].every((b, i) => b === window.__buttons[i]) && document.activeElement.id === 'faithful-btn');
  assert.equal(kept, true);
  await page.click('#compare-btn');
  await page.waitForFunction(() => document.getElementById('compare-btn').getAttribute('aria-pressed') === 'true');
  assert.equal(await page.evaluate(() => document.querySelector('.canvas-toolbar') === window.__toolbar), true);
  await page.context().close();
});

await check('L17 a cancelled marquee drag removes its box and its listeners', async () => {
  const page = await open();
  const result = await page.evaluate(() => {
    const stage = document.querySelector('.stage');
    const fire = (target, type, x, y) => target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y, pointerId: 1 }));
    fire(stage, 'pointerdown', 4, 860);
    fire(document, 'pointermove', 220, 700);
    const during = document.querySelectorAll('.marquee').length;
    fire(document, 'pointercancel', 220, 700);
    const after = document.querySelectorAll('.marquee').length;
    fire(document, 'pointermove', 300, 650);
    return { during, after, again: document.querySelectorAll('.marquee').length };
  });
  assert.deepEqual(result, { during: 1, after: 0, again: 0 });
  await page.context().close();
});

await check('L18 the L key opens the source links, and typing an l in the search does not', async () => {
  const page = await open();
  await page.focus('#search');
  await page.keyboard.type('l');
  assert.equal(await page.locator('#links-sheet').count(), 0);
  await page.fill('#search', '');
  await page.locator('.cell').first().click();
  await page.keyboard.press('l');
  await page.waitForSelector('#links-sheet #links-list .link-row');
  assert.equal(await page.locator('#links-scope [aria-checked="true"]').getAttribute('data-value'), 'selection');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#links-sheet', { state: 'detached' });
  await page.context().close();
});

await check('L19 no console errors', () => assert.deepEqual(logs, []));

await browser.close();
server.close && server.close();
finish();
