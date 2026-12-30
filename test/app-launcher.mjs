import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { unzipSync, strFromU8 } from 'fflate';
import { chromium } from 'playwright-core';
import { tintV4 } from '../core/color.js';
import { serve } from '../scripts/serve.mjs';
import { check, finish, chromiumPath, studioDir } from './util.mjs';

const server = await serve(4208);
const browser = await chromium.launch({ executablePath: chromiumPath(), args: ['--no-sandbox'] });
const page = await browser.newPage({ acceptDownloads: true });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto('http://localhost:4208/');
await page.click('#export');

const atlases = (names) => names.filter((n) => /^(glyph-atlas|atlas|glyphs)\./.test(n)).sort();

for (const target of ['v4']) {
  await check('the Launcher files match what the launcher workflow builds', async () => {
    assert.equal(await page.locator('.launcher .seg').count(), 0);
    const [download] = await Promise.all([page.waitForEvent('download', { timeout: 150000 }), page.click('#launcherGo')]);
    const zip = unzipSync(new Uint8Array(fs.readFileSync(await download.path())));
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'set-'));
    execFileSync(process.execPath, ['cli/harvest.mjs', '--set', 'launcher', '--links', 'config/catalogue.json', '--from', 'config/known-icons', '--target', target, '--out', out], { cwd: studioDir });
    const names = Object.keys(zip).map((n) => n.replace('icons/', ''));
    assert.deepEqual(atlases(names), atlases(fs.readdirSync(out)));
    const built = JSON.parse(strFromU8(zip['icons/manifest.v2.json']));
    assert.equal(built.version, 2);
    assert.ok(Object.values(built.icons).every((i) => !i.glyph || 'ink' in i));
    const tints = (text) => Object.fromEntries(Object.entries(JSON.parse(text).icons).map(([k, v]) => [k, v.tint]));
    assert.deepEqual(tints(strFromU8(zip['icons/manifest.v2.json'])), tints(fs.readFileSync(path.join(out, 'manifest.v2.json'), 'utf8')));
    assert.match(await page.textContent('.launcher .report'), /Saved launcher-icons\.zip/);
  });
}

let saved;
const run = (out, target) => execFileSync(process.execPath, ['-r', './test/fixtures/no-network.cjs', 'cli/harvest.mjs', '--set', 'launcher', '--links', 'config/catalogue.json', '--target', target, '--out', out], { cwd: studioDir, stdio: 'ignore' });
const manifest = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'manifest.v2.json'), 'utf8'));

await check('an earlier set keeps its hand-set colour, as on the command line', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kept-'));
  run(dir, 'v4');
  const edited = manifest(dir);
  const tint = ['#2f6f4f', '#3f8f6f', '#1f4f3f'];
  Object.assign(edited.icons.parser, { tint, locked: true });
  fs.writeFileSync(path.join(dir, 'manifest.v2.json'), JSON.stringify(edited));
  await page.setInputFiles('#launcherFiles', fs.readdirSync(dir).map((n) => path.join(dir, n)));
  await page.waitForSelector('.launcher .current :text("Colours kept by hand: 1.")');
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 150000 }), page.click('#launcherGo')]);
  const zip = unzipSync(new Uint8Array(fs.readFileSync(await download.path())));
  run(dir, 'v4');
  const made = JSON.parse(strFromU8(zip['icons/manifest.v2.json']));
  assert.deepEqual(made.icons.parser.tint, tint);
  assert.equal(made.hash, manifest(dir).hash);
  assert.deepEqual(atlases(Object.keys(zip).map((n) => n.replace('icons/', ''))), atlases(fs.readdirSync(dir)));
  const archive = path.join(dir, 'set.zip');
  fs.writeFileSync(archive, fs.readFileSync(await download.path()));
  saved = archive;
  await page.click('#launcherSet');
  await page.setInputFiles('#launcherFiles', archive);
  await page.waitForSelector('.launcher .current :text("Colours kept by hand: 1.")');
});

await check('a symbol carried over from the current set never refuses the download', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'big-'));
  run(dir, 'v4');
  const file = path.join(dir, path.basename(manifest(dir).glyphSprite.file));
  const sprite = fs.readFileSync(file, 'utf8').replace(/(<symbol id="g-parser".*?<path[^>]* d=")/s, '$1' + 'M0 0Z'.repeat(600));
  fs.writeFileSync(file, sprite);
  run(dir, 'v4');
  assert.equal(manifest(dir).icons.parser.glyph.symbol, 'g-parser');
  assert.match(fs.readFileSync(path.join(dir, path.basename(manifest(dir).glyphSprite.file)), 'utf8'), /(M0 0Z){600}/);
});

await check('a set with missing images is refused with their names', async () => {
  await page.click('#launcherSet');
  await page.setInputFiles('#launcherFiles', { name: 'manifest.v2.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ icons: {}, atlas: { file: 'icons/atlas.00000000.webp' } })) });
  await page.waitForSelector('.launcher .report :text("missing atlas.00000000.webp")');
});

await check('a colour set by hand is kept, and a kept one can go back to automatic', async () => {
  await page.setInputFiles('#launcherFiles', saved);
  await page.waitForSelector('.colours li[data-key="parser"]');
  await page.fill('#colourApp', 'tally');
  await page.click('.colours .found button');
  await page.fill('#colourHex', '7655BD');
  await page.click('#colourKeep');
  await page.click('.colours li[data-key="parser"] button');
  assert.equal(await page.locator('.colours li').count(), 1);
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 150000 }), page.click('#launcherGo')]);
  const icons = JSON.parse(strFromU8(unzipSync(new Uint8Array(fs.readFileSync(await download.path())))['icons/manifest.v2.json'])).icons;
  assert.equal(icons['ledger-form--tally'].locked, true);
  assert.deepEqual(icons['ledger-form--tally'].tint, tintV4('#7655bd'));
  assert.equal(icons.parser.locked, false);
  assert.notDeepEqual(icons.parser.tint, ['#2f6f4f', '#3f8f6f', '#1f4f3f']);
  await page.click('#exportBox .x');
  await page.click('#export');
  assert.equal(await page.locator('.colours li[data-key="ledger-form--tally"] code').textContent(), '#7655bd');
});

await check('closing the sheet while building stops it cleanly', async () => {
  await page.click('#launcherGo');
  await page.click('#exportBox .x');
  await page.click('#export');
  assert.equal(await page.textContent('#launcherGo'), 'Download launcher files');
  assert.deepEqual(errors, []);
});

await browser.close();
server.close();
finish();
