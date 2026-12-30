import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { unzipSync, strFromU8 } from 'fflate';
import { chromium } from 'playwright-core';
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

for (const target of ['v3', 'v4']) {
  await check('the Launcher files from the screen match the command line, ' + target, async () => {
    await page.click(`.launcher .seg button:text-is("${target}")`);
    const [download] = await Promise.all([page.waitForEvent('download', { timeout: 150000 }), page.click('#launcherGo')]);
    const zip = unzipSync(new Uint8Array(fs.readFileSync(await download.path())));
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'set-'));
    execFileSync(process.execPath, ['cli/harvest.mjs', '--set', 'launcher', '--links', 'config/catalogue.json', '--from', 'config/known-icons', '--target', target, '--out', out], { cwd: studioDir });
    const names = Object.keys(zip).map((n) => n.replace('icons/', ''));
    assert.deepEqual(atlases(names), atlases(fs.readdirSync(out)));
    const tints = (text) => Object.fromEntries(Object.entries(JSON.parse(text).icons).map(([k, v]) => [k, v.tint]));
    assert.deepEqual(tints(strFromU8(zip['icons/manifest.v2.json'])), tints(fs.readFileSync(path.join(out, 'manifest.v2.json'), 'utf8')));
    assert.match(await page.textContent('.launcher .report'), /Saved launcher-icons\.zip/);
  });
}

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
