import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { check, finish, studioDir } from './util.mjs';
import { analyse, hexLch, N } from '../app/engine.js';
import { DEFAULT_LOOK, STYLES, TILES, MARKS, FINISHES, SHAPES, TONES, styleLook, cleanLook, render } from '../app/styles.js';
import { readLauncher, readFihrist } from '../app/data.js';
import { zip, ico, crc32, countFiles } from '../app/export.js';

const json = (file) => JSON.parse(fs.readFileSync(path.join(studioDir, file), 'utf8'));
const pixels = new Uint8ClampedArray(N * N * 4);
for (let y = 0; y < N; y++)
  for (let x = 0; x < N; x++) {
    const inside = Math.hypot(x - 128, y - 128) < 60;
    pixels.set(inside ? [240, 236, 226, 255] : [40, 90, 70, 255], (y * N + x) * 4);
  }
const icon = { id: 'test:one', key: 'one', hue: 160, data: 'data:image/png;base64,AA==', art: analyse(pixels) };

await check('both presets load and every icon has a shipped file', () => {
  const sets = [readLauncher(json('config/catalogue.json'), (hex) => hexLch(hex)[2]), readFihrist(json('config/fihrist.json'))];
  for (const set of sets) {
    assert.ok(set.icons.length > 30);
    assert.equal(new Set(set.icons.map((i) => i.id)).size, set.icons.length);
    for (const i of set.icons) assert.ok(i.file && fs.existsSync(path.join(studioDir, i.file)), i.id + ' has no icon file');
  }
});

await check('a tile with a mark is traced as a tile with a mark', () => {
  assert.ok(icon.art.tile);
  assert.ok(icon.art.m.startsWith('M'));
  assert.ok(Math.abs(icon.art.box[2] - 120) < 6);
});

await check('every style, part, shape and tone draws clean svg', () => {
  const cases = [...STYLES.map((s) => styleLook(s[0])), ...TILES.map((q) => ({ tile: q[0] })), ...MARKS.map((q) => ({ mark: q[0] })), ...FINISHES.map((q) => ({ fin: q[0] })), ...SHAPES.map((q) => ({ shape: q[0] })), ...TONES.map((q) => ({ tone: q[0] }))];
  for (const c of cases) {
    const svg = render(icon, { ...DEFAULT_LOOK, ...c });
    assert.ok(svg.startsWith('<svg') && svg.endsWith('</svg>'), JSON.stringify(c));
    assert.ok(!/NaN|undefined|Infinity/.test(svg), JSON.stringify(c));
  }
});

await check('faithful returns the source image and nothing else', () => {
  const svg = render(icon, { ...DEFAULT_LOOK, ...styleLook('faithful') });
  assert.ok(svg.includes(icon.data));
  assert.ok(!svg.includes('<path'));
});

await check('a damaged saved look falls back to safe values', () => {
  const look = cleanLook({ mark: '<script>', size: 'x', chroma: 99 });
  assert.equal(look.mark, DEFAULT_LOOK.mark);
  assert.equal(look.size, DEFAULT_LOOK.size);
  assert.equal(look.chroma, 0.16);
});

await check('the zip, ico and file count are right', async () => {
  const bytes = new TextEncoder().encode('123456789');
  assert.equal(crc32(bytes), 0xcbf43926);
  const out = new Uint8Array(await zip([{ name: 'a.txt', bytes }]).arrayBuffer());
  assert.equal(out.length, 30 + 5 + 9 + 46 + 5 + 22);
  assert.equal(new DataView(out.buffer).getUint32(out.length - 22, true), 0x06054b50);
  const icon3 = ico([{ size: 16, bytes }, { size: 32, bytes }]);
  assert.equal(icon3.length, 6 + 32 + 18);
  assert.equal(countFiles({ kind: 'files', icons: [icon, icon], formats: new Set(['svg', 'png']), sizes: [64, 512] }), 6);
});

finish();
