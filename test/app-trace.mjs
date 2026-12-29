import assert from 'node:assert/strict';
import { check, finish } from './util.mjs';
import { analyse, N } from '../app/engine.js';
import { SHAPES, draw, pathArea } from './app-shapes.mjs';

for (const [name, inside] of Object.entries(SHAPES))
  await check('the traced outline keeps the area of the shape: ' + name, () => {
    const { px, area } = draw(N, inside);
    const art = analyse(px, N);
    assert.ok(art, 'nothing was traced');
    const ratio = pathArea(art.m) / area;
    assert.ok(ratio > 0.93 && ratio < 1.07, 'area ratio ' + ratio.toFixed(3));
  });

finish();
