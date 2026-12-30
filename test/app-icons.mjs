import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { serve } from '../scripts/serve.mjs';
import { check, finish, chromiumPath } from './util.mjs';
import { pathArea } from './app-shapes.mjs';

const server = await serve(4207);
const browser = await chromium.launch({ executablePath: chromiumPath(), args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.goto('http://localhost:4207/');

const icons = await page.evaluate(async () => {
  const data = await import('/app/data.js');
  const source = await import('/app/source.js');
  const json = async (name) => (await fetch('/config/' + name)).json();
  const all = [...data.readLauncher(await json('catalogue.json'), () => 160).icons, ...data.readFihrist(await json('fihrist.json')).icons];
  const out = [];
  for (const icon of all) {
    const art = icon.file ? (await source.readFile(icon.file)).art : null;
    out.push({ id: icon.id, url: icon.url, file: icon.file, d: art && art.m, ink: art && art.fill * art.box[2] * art.box[3] });
  }
  return out;
});

await check('every bundled icon traces to a glyph that keeps its area', () => {
  const lost = icons.filter((i) => !i.d || pathArea(i.d) / i.ink < 0.85).map((i) => i.id + ' ' + (i.d ? (pathArea(i.d) / i.ink).toFixed(2) : 'none'));
  assert.deepEqual(lost, []);
});

await check('Perfect Cell and Nadir keep their own logos', () => {
  const file = (host) => icons.find((i) => new URL(i.url).hostname === host).file;
  assert.equal(file('perfect-cell-tau.vercel.app'), 'config/known-icons/solver--main.png');
  assert.equal(file('solver-clone.vercel.app'), 'config/known-icons/solver--alt.png');
});

await browser.close();
server.close();
finish();
