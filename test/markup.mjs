import assert from 'node:assert/strict';
import { check, finish } from './util.mjs';
import { runHarvest, readLinks, readMetas, readBaseHref, scanTags, decodeDataUri, rasterSvg } from '../core/index.js';

const LITE_HREF = "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><style>.b{fill:%23262b4d}.l{stroke:%23f5f2ea}@media(prefers-color-scheme:dark){.b{fill:%23efebe2}.l{stroke:%23262b4d}}</style><rect class='b' width='64' height='64' rx='18'/><path class='l' d='M16 41V22c0-4.7 4.4-5.8 7.1-2.3L32 31l8.9-11.3c2.7-3.5 7.1-2.4 7.1 2.3v19' fill='none' stroke-width='5.5' stroke-linecap='round' stroke-linejoin='round'/><circle class='b' cx='16' cy='41' r='8.5'/><circle cx='16' cy='41' r='6' fill='%2345b0a4'/><circle class='b' cx='48' cy='41' r='8.5'/><circle cx='48' cy='41' r='6' fill='%23e2a655'/></svg>";
const LITE_PAGE = '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Mishwar</title><link rel="icon" href="' + LITE_HREF + '"></head><body></body></html>';

const NAVY = [38, 43, 77];
const CREAM = [245, 242, 234];
const TEAL = [69, 176, 164];
const AMBER = [226, 166, 85];

const probe = (img) => {
  const at = (fx, fy) => [...img.data.slice((Math.round(fy * img.height) * img.width + Math.round(fx * img.width)) * 4, (Math.round(fy * img.height) * img.width + Math.round(fx * img.width)) * 4 + 3)];
  return { corner: at(0.06, 0.5), stroke: at(0.5, 0.47), left: at(0.25, 0.64), right: at(0.75, 0.64) };
};
const closeTo = (actual, expected, label) => assert.ok(actual.every((v, i) => Math.abs(v - expected[i]) <= 3), label + ': ' + JSON.stringify(actual) + ' vs ' + JSON.stringify(expected));

await check('M1 the Mishwar Lite favicon is read exactly as the page wrote it', () => {
  const [link] = readLinks(LITE_PAGE);
  assert.equal(link.href, LITE_HREF);
  assert.deepEqual(link.rel, ['icon']);
  assert.ok(link.href.includes('<style>') && link.href.includes('</style>'));
});

await check('M2 the Lite favicon renders navy with the cream stroke and both coloured ends', async () => {
  const [link] = readLinks(LITE_PAGE);
  const img = await rasterSvg(new TextDecoder().decode(decodeDataUri(link.href)), { width: 64 });
  const p = probe(img);
  closeTo(p.corner, NAVY, 'background');
  closeTo(p.stroke, CREAM, 'stroke');
  closeTo(p.left, TEAL, 'left end');
  closeTo(p.right, AMBER, 'right end');
});

await check('M3 a harvest of the Lite page finds the svg and keeps its real colours', async () => {
  const io = {
    fetchBytes: async (url) => (url === 'https://rushed-plan-lite.vercel.app/' ? { ok: true, status: 200, url, bytes: new TextEncoder().encode(LITE_PAGE), mitigated: null } : { ok: false, status: 404, url, bytes: new Uint8Array(), mitigated: null }),
    readLocal: async () => null,
    readOverride: async () => null,
    readOutput: async () => null
  };
  const target = [{ key: 'mishwar--lite', appId: 'mishwar', variantId: 'lite', url: 'https://rushed-plan-lite.vercel.app/' }];
  const r = await runHarvest({ targets: target, overrides: {} }, { profile: 'launcher', mode: 'follow', now: '2026-01-01T00:00:00.000Z' }, io);
  const item = r.report.items[0];
  assert.equal(item.status, 'found');
  assert.equal(item.source.type, 'svg');
  const p = probe(r.records[0].image);
  closeTo(p.corner, NAVY, 'background');
  closeTo(p.stroke, CREAM, 'stroke');
});

const PAYLOADS = [
  '<style>.a{fill:%23000}</style>',
  '<script>alert(1)</script>',
  '<!-- note -->',
  '-->',
  '<!--',
  '<template><link rel="icon" href="x.png"></template>',
  '<noscript><link rel="icon" href="y.png"></noscript>',
  '</noscript>',
  '</style>',
  '<style>',
  '<title>t</title>',
  '<textarea>t</textarea>',
  '<link rel=icon href=z.png>',
  'a > b < c',
  "<svg xmlns='http://www.w3.org/2000/svg'><style>.a{}</style></svg>"
];
const attr = (value) => (value.includes('"') ? "'" + value + "'" : '"' + value + '"');

await check('M4 markup-looking text inside an attribute value comes back untouched', () => {
  for (const payload of PAYLOADS) {
    const html = '<head><link rel="icon" href=' + attr(payload) + '><meta name="x" content=' + attr(payload) + '><base href=' + attr(payload) + '></head>';
    assert.equal(readLinks(html)[0].href, payload.trim(), payload);
    assert.equal(readMetas(html).x, payload.trim(), payload);
    assert.equal(scanTags(html, ['base']).length, 1, payload);
  }
});

await check('M5 links inside comments, scripts, styles, templates, noscript, titles and textareas are ignored', () => {
  const html = [
    '<!-- <link rel="icon" href="comment.png"> -->',
    '<!--[if IE]><link rel="icon" href="ie.png"><![endif]-->',
    '<script>document.write(\'<link rel="icon" href="script.png">\')</script>',
    '<script type="module">const s = "<!--"; const t = \'<link rel="icon" href="after.png">\';</script>',
    '<style>/* <link rel="icon" href="style.png"> */</style>',
    '<template><link rel="icon" href="template.png"></template>',
    '<noscript><link rel="icon" href="noscript.png"></noscript>',
    '<title><link rel="icon" href="title.png"></title>',
    '<textarea><link rel="icon" href="area.png"></textarea>',
    '<link rel="icon" href="real-1.png">',
    '<link rel="apple-touch-icon" href="real-2.png">'
  ].join('\n');
  assert.deepEqual(readLinks(html).map((l) => l.href), ['real-1.png', 'real-2.png']);
});

await check('M6 tag and attribute spelling variants are all read', () => {
  const html = '<LINK REL="Icon" HREF=upper.png><link\n  rel="shortcut icon"\n\thref="spaced.png" sizes="32x32" /><link rel=icon href=unquoted.png><link rel="icon" href=\'single.png\' type="image/png">';
  assert.deepEqual(readLinks(html).map((l) => l.href), ['upper.png', 'spaced.png', 'unquoted.png', 'single.png']);
  assert.deepEqual(readLinks(html)[1].rel, ['shortcut', 'icon']);
  assert.equal(readLinks(html)[1].sizes, '32x32');
});

await check('M7 a base tag in a comment or script does not move the page, a real one does', () => {
  assert.equal(readBaseHref('<!-- <base href="https://a.test/"> --><script>"<base href=\'https://b.test/\'>"</script>', 'https://page.test/'), 'https://page.test/');
  assert.equal(readBaseHref('<head><base href="https://real.test/dir/"></head>', 'https://page.test/'), 'https://real.test/dir/');
});

await check('M8 an unterminated script or comment hides what follows, as a browser would', () => {
  assert.deepEqual(readLinks('<link rel="icon" href="a.png"><script>var x = 1;<link rel="icon" href="b.png">'), [{ rel: ['icon'], href: 'a.png', sizes: '', type: '' }]);
  assert.deepEqual(readLinks('<link rel="icon" href="a.png"><!-- never closed <link rel="icon" href="b.png">').map((l) => l.href), ['a.png']);
});

const prng = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

await check('M9 400 generated documents return exactly the real links, in order, with exact values', () => {
  const rnd = prng(20261130);
  const pick = (list) => list[Math.floor(rnd() * list.length)];
  const decoys = [
    () => '<!-- ' + pick(PAYLOADS.filter((p) => !p.includes('-->'))) + ' <link rel="icon" href="decoy.png"> -->',
    () => '<script>' + pick(['var a = "<link rel=icon href=decoy.png>";', 'x = "<!--";', 'if (a < b && c > d) {}']) + '</script>',
    () => '<style>' + pick(['.a{}', '/* <link href=decoy.png> */', '@media(prefers-color-scheme:dark){.b{fill:red}}']) + '</style>',
    () => '<noscript><link rel="icon" href="decoy.png"></noscript>',
    () => '<template><link rel="icon" href="decoy.png"></template>',
    () => '<title>' + pick(['t', '<link href=decoy.png>']) + '</title>',
    () => '<meta name="viewport" content="width=device-width">',
    () => '<div class="a" data-x=' + attr(pick(PAYLOADS)) + '>text</div>'
  ];
  for (let doc = 0; doc < 400; doc++) {
    const expected = [];
    const parts = [];
    const count = 3 + Math.floor(rnd() * 8);
    for (let i = 0; i < count; i++) {
      if (rnd() < 0.5) parts.push(pick(decoys)());
      else {
        const href = rnd() < 0.5 ? pick(PAYLOADS) + Math.floor(rnd() * 1000) : 'https://site' + Math.floor(rnd() * 1000) + '.test/i.png';
        parts.push('<link rel="icon" href=' + attr(href) + '>');
        expected.push(href);
      }
      parts.push(pick(['', ' ', '\n', '\t\n  ']));
    }
    const html = '<!doctype html><html><head>' + parts.join('') + '</head><body></body></html>';
    assert.deepEqual(readLinks(html).map((l) => l.href), expected, html);
  }
});

finish();
