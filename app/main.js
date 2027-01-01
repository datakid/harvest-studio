import { hexLch, clamp } from './engine.js';
import { DEFAULT_LOOK, STYLES, FAMILIES, TILES, MARKS, FINISHES, SHAPES, TONES, styleLook, cleanLook, render, original } from './styles.js';
import { readLauncher, readFihrist } from './data.js';
import { buildFiles, countFiles, saveFiles, save, contactSheet, svgFile, pngOf } from './export.js';
import { readBlob, readFile, siteIcon, kept } from './source.js';
import { t, say, lang } from './text.js';
import { launcherPanel } from './launcher.js';
import { readList, readLinks } from './list.js';
import { openMenu } from './menu.js';

const $ = (id) => document.getElementById(id);
const h = (tag, props = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && k !== 'list' && !k.startsWith('aria')) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter((k) => k !== null && k !== undefined && k !== false));
  return el;
};
const label = (row) => row[1 + lang()];
const read = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
};
let warned = false;
const write = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    if (!warned) toast(t('noSave'));
    warned = true;
  }
};

const PALETTES = [
  ['own', 'Its own', 'لونها', null],
  ['sage', 'Sage', 'مريمية', [160]],
  ['slate', 'Slate', 'أردوازي', [245]],
  ['clay', 'Clay', 'طين', [42]],
  ['plum', 'Plum', 'برقوق', [335]],
  ['olive', 'Olive', 'زيتون', [112]],
  ['orchard', 'Orchard', 'بستان', [150, 100, 60, 25]],
  ['harbour', 'Harbour', 'ميناء', [185, 220, 250, 285]],
  ['market', 'Market', 'سوق', [20, 75, 170, 250, 320]]
];
const SLIDERS = [
  ['turn', -180, 180, 1, (v) => Math.round(v) + '°'],
  ['chroma', 0, 0.16, 0.001, (v) => Math.round((v / 0.16) * 100) + '%'],
  ['light', -0.15, 0.15, 0.005, (v) => (v > 0 ? '+' : '') + Math.round(v * 100)],
  ['size', 0.3, 0.9, 0.01, (v) => Math.round(v * 100) + '%'],
  ['weight', 0.5, 2, 0.05, (v) => v.toFixed(2)],
  ['rot', -180, 180, 1, (v) => Math.round(v) + '°']
];

const prefs = read('hs:prefs', {});
const stored = read('hs:looks', {});
const sets = { launcher: { groups: [], icons: [] }, fihrist: { groups: [], icons: [] }, mine: { groups: [{ id: 'mine', name: null }], icons: [] } };
const looks = new Map(Object.entries(stored.looks || {}).map(([k, v]) => [k, cleanLook(v)]));
let locks = new Set(stored.locks || []);
let saved = (stored.saved || []).map((s) => cleanLook(s));
let current = sets[prefs.set] ? prefs.set : 'launcher';
let view = 'styled';
let tab = 'styles';
let query = '';
let picked = new Set();
let anchor = null;
let clip = null;
let past = [];
let future = [];
let stroke = null;
const tiles = new Map();

const pref = (k, v) => {
  prefs[k] = v;
  write('hs:prefs', { ...read('hs:prefs', {}), [k]: v });
};
let saver = 0;
const persist = () => {
  write('hs:looks', { v: 1, looks: Object.fromEntries(looks), locks: [...locks], saved });
};
const persistSoon = () => {
  clearTimeout(saver);
  saver = setTimeout(persist, 300);
};
addEventListener('pagehide', persist);

const lookOf = (icon) => looks.get(icon.id) || DEFAULT_LOOK;
const nameOf = (icon) => [say(icon.name), say(icon.part)].filter(Boolean).join(' · ');
const shown = () => {
  const q = query.trim().toLowerCase();
  const list = sets[current].icons;
  if (!q) return list;
  return list.filter((i) => [i.key, i.url, ...[i.name, i.part].flatMap((n) => (n && typeof n === 'object' ? [n.en, n.ar] : [n]))].some((v) => v && v.toLowerCase().includes(q)));
};
const chosen = () => sets[current].icons.filter((i) => picked.has(i.id));
const scope = () => {
  const c = chosen();
  return c.length ? c : shown().filter((i) => !locks.has(i.id));
};
const lead = () => {
  const c = chosen();
  const list = c.length ? c : scope().length ? scope() : shown();
  return list.find((i) => i.art) || list[0] || null;
};

const dirty = new Map();
const onscreen = new Set();
const links = new WeakMap();
let ticking = false;
const flush = () => {
  ticking = false;
  const stop = performance.now() + 7;
  for (const [img, draw] of dirty) {
    if (!img.isConnected) {
      if (img.dataset.old) dirty.delete(img);
      continue;
    }
    if (!onscreen.has(img)) continue;
    dirty.delete(img);
    const svg = draw();
    if (svg) {
      const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
      const old = links.get(img);
      links.set(img, url);
      img.src = url;
      if (old) URL.revokeObjectURL(old);
    }
    if (performance.now() > stop) break;
  }
  for (const img of dirty.keys())
    if (onscreen.has(img) && img.isConnected) {
      wake();
      break;
    }
};
const wake = () => {
  if (!ticking) {
    ticking = true;
    requestAnimationFrame(flush);
  }
};
const eye = new IntersectionObserver(
  (rows) => {
    for (const r of rows) r.isIntersecting ? onscreen.add(r.target) : onscreen.delete(r.target);
    wake();
  },
  { rootMargin: '160px' }
);
const paint = (img, draw) => {
  dirty.delete(img);
  dirty.set(img, draw);
  wake();
};
const picture = (draw, alt = '', cls = '') => {
  const img = h('img', { alt, className: cls, draggable: false, decoding: 'async' });
  eye.observe(img);
  paint(img, draw);
  return img;
};
const retire = (root) => {
  for (const img of root.querySelectorAll('img')) {
    eye.unobserve(img);
    onscreen.delete(img);
    dirty.delete(img);
    if (links.has(img)) URL.revokeObjectURL(links.get(img));
  }
};
const fill = (root, ...kids) => {
  retire(root);
  root.replaceChildren(...kids.flat().filter(Boolean));
};

const drawIcon = (icon) => () => (icon.data ? (view === 'faithful' ? original(icon) : render(icon, lookOf(icon))) : null);
const drawSource = (icon) => () => (icon.data ? original(icon) : null);

const refreshTile = (icon) => {
  const tile = tiles.get(icon.id);
  if (!tile) return;
  tile.el.classList.toggle('wait', !icon.data && !icon.broken);
  tile.el.classList.toggle('broken', !!icon.broken);
  tile.el.classList.toggle('kept', locks.has(icon.id));
  paint(tile.img, drawIcon(icon));
  paint(tile.src, drawSource(icon));
};

let toastTimer = 0;
const toast = (text, action) => {
  const box = $('toast');
  box.replaceChildren(h('span', {}, text), ...(action ? [h('button', { type: 'button', onclick: action.run }, action.text)] : []));
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (box.hidden = true), action ? 6000 : 3500);
};

const snapshot = () => ({ looks: new Map(looks), locks: new Set(locks) });
const remember = () => {
  past.push(snapshot());
  if (past.length > 120) past.shift();
  future = [];
};
const restore = (s) => {
  const ids = new Set([...looks.keys(), ...s.looks.keys(), ...locks, ...s.locks]);
  looks.clear();
  for (const [k, v] of s.looks) looks.set(k, v);
  locks = new Set(s.locks);
  for (const i of sets[current].icons) if (ids.has(i.id)) refreshTile(i);
  drawPanel();
  buttons();
  persistSoon();
};
const travel = (from, to) => {
  if (!from.length) return;
  to.push(snapshot());
  stroke = null;
  restore(from.pop());
};
const undo = () => travel(past, future);
const redo = () => travel(future, past);
const buttons = () => {
  $('undo').disabled = !past.length;
  $('redo').disabled = !future.length;
};

const change = (make, { live = null, icons = scope() } = {}) => {
  if (!icons.length) return;
  if (!live || stroke !== live) remember();
  stroke = live;
  icons.forEach((icon, n) => {
    const old = lookOf(icon);
    let patch = make(icon, n, old);
    if (old.style === 'faithful' && 'shape' in patch && !patch.style) patch = { ...styleLook('reshape'), ...patch };
    looks.set(icon.id, { ...old, ...patch });
    refreshTile(icon);
  });
  if (view === 'faithful') setView('styled');
  syncPanel(!!live);
  buttons();
  persistSoon();
};

const after = (run) => requestAnimationFrame(() => setTimeout(run));
let panelDue = false;
const panelSoon = () => {
  if (panelDue) return;
  panelDue = true;
  after(() => {
    panelDue = false;
    drawPanel();
  });
};
const press = (button, attribute) => {
  for (const other of button.parentNode.children) other.setAttribute(attribute, String(other === button));
};
const select = (ids, from = null) => {
  picked = new Set(ids);
  if (from) anchor = from;
  for (const [id, tile] of tiles) {
    const on = picked.has(id);
    if (tile.on !== on) {
      tile.on = on;
      tile.el.setAttribute('aria-pressed', on);
    }
  }
  panelSoon();
};
const pick = (icon, e) => {
  const order = shown().map((i) => i.id);
  if (e.shiftKey && anchor && order.includes(anchor)) {
    const [a, b] = [order.indexOf(anchor), order.indexOf(icon.id)].sort((x, y) => x - y);
    return select(new Set([...picked, ...order.slice(a, b + 1)]));
  }
  const many = e.ctrlKey || e.metaKey || e.target.closest('.tick');
  if (many) {
    const next = new Set(picked);
    next.has(icon.id) ? next.delete(icon.id) : next.add(icon.id);
    return select(next, icon.id);
  }
  select(picked.size === 1 && picked.has(icon.id) ? [] : [icon.id], icon.id);
};

const drawGrid = () => {
  tiles.clear();
  const list = shown();
  const parts = [];
  for (const g of sets[current].groups) {
    const mine = list.filter((i) => i.group === g.id);
    if (!mine.length) continue;
    const row = h('div', { className: 'plot' });
    for (const icon of mine) {
      const img = picture(drawIcon(icon));
      const src = picture(drawSource(icon), '', 'src');
      const el = h(
        'button',
        { type: 'button', className: 'tile', 'aria-pressed': picked.has(icon.id), title: nameOf(icon), onclick: (e) => pick(icon, e) },
        h('span', { className: 'pic' }, img, src, h('span', { className: 'tick' })),
        h('span', { className: 'name' }, say(icon.part) && icon.part ? h('b', {}, say(icon.part)) : h('b', {}, say(icon.name)), icon.part ? h('i', {}, say(icon.name)) : null)
      );
      el.dataset.id = icon.id;
      tiles.set(icon.id, { el, img, src, on: picked.has(icon.id) });
      refreshTile(icon);
      row.append(el);
    }
    const ids = mine.map((i) => i.id);
    parts.push(h('section', { className: 'group' }, h('header', {}, h('h2', {}, g.name ? say(g.name) : t('mine')), h('span', { className: 'count' }, String(mine.length)), h('button', { type: 'button', className: 'text', onclick: () => select(ids.every((i) => picked.has(i)) ? [...picked].filter((i) => !ids.includes(i)) : new Set([...picked, ...ids])) }, t('selectGroup'))), row));
  }
  if (!parts.length) parts.push(h('div', { className: 'empty' }, query ? t('empty') : current === 'mine' ? t('emptyMine') : '', !query && current === 'mine' ? h('div', { className: 'row' }, btn(t('addLinks'), () => openAdd()), btn(t('addImages'), () => $('files').click())) : null));
  fill($('grid'), parts);
};

let marks = [];
let painter = 0;
const same = (key) => {
  const list = scope();
  if (!list.length) return undefined;
  const v = lookOf(list[0])[key];
  return list.every((i) => lookOf(i)[key] === v) ? v : undefined;
};
const thumb = (text, patchOf, isOn, apply) => {
  const img = picture(() => {
    const icon = lead();
    return icon && icon.data ? render(icon, { ...lookOf(icon), ...patchOf() }) : null;
  });
  const el = h('button', { type: 'button', className: 'thumb', onclick: apply }, img, h('span', {}, text));
  marks.push({ el, img, isOn });
  return el;
};
const syncPanel = (live) => {
  for (const m of marks) {
    m.el.setAttribute('aria-pressed', !!m.isOn());
  }
  for (const img of $('focus').querySelectorAll('img.now')) {
    const icon = lead();
    if (icon) paint(img, drawIcon(icon));
  }
  for (const s of $('body').querySelectorAll('input[data-key]')) {
    if (live && s === document.activeElement) continue;
    const icon = lead();
    if (icon) setSlider(s, lookOf(icon)[s.dataset.key]);
  }
  const note = $('body').querySelector('.faith');
  if (note) note.hidden = same('style') !== 'faithful';
  clearTimeout(painter);
  painter = setTimeout(() => marks.forEach((m) => m.img && dirtyThumb(m)), live ? 140 : 0);
};
const dirtyThumb = (m) => m.draw && paint(m.img, m.draw);

const section = (key, ...kids) => h('section', { className: 'sec' }, h('h3', {}, t(key)), ...kids);
const setSlider = (el, v) => {
  el.value = v;
  const s = SLIDERS.find((q) => q[0] === el.dataset.key);
  el.style.setProperty('--at', ((v - s[1]) / (s[2] - s[1])) * 100 + '%');
  el.previousElementSibling.lastElementChild.textContent = s[4](Number(v));
};
const slider = ([key, min, max, step]) => {
  const input = h('input', { type: 'range', min, max, step, 'aria-label': t(key) });
  input.dataset.key = key;
  input.addEventListener('input', () => {
    const v = Number(input.value);
    setSlider(input, v);
    change(() => ({ [key]: v }), { live: key });
  });
  input.addEventListener('change', () => (stroke = null));
  input.addEventListener('dblclick', () => {
    change(() => ({ [key]: DEFAULT_LOOK[key] }));
    setSlider(input, DEFAULT_LOOK[key]);
  });
  const row = h('label', { className: 'slide' }, h('span', {}, h('span', {}, t(key)), h('output', {})), input);
  setSlider(input, lead() ? lookOf(lead())[key] : DEFAULT_LOOK[key]);
  return row;
};

const pickOne = (list) => list[Math.floor(Math.random() * list.length)];
const lively = STYLES.filter((s) => s[3] !== 'true');
const shuffleOne = () => {
  const look = { ...styleLook(pickOne(lively)[0]), shape: pickOne(SHAPES.slice(0, 8))[0], chroma: 0.03 + Math.random() * 0.05 };
  change(() => look);
};
const shuffleMix = () => {
  const some = [...lively].sort(() => Math.random() - 0.5).slice(0, 6);
  change((_, n) => styleLook(some[(n + Math.floor(n / 6)) % 6][0]));
};
const applyStyle = (s) => {
  const n = scope().length;
  change(() => styleLook(s[0]));
  if (n > 1) toast(t('applied', { style: label(s), n }), { text: t('undo'), run: () => (undo(), ($('toast').hidden = true)) });
};

const bodyStyles = () => {
  const out = [h('div', { className: 'row' }, h('button', { type: 'button', className: 'soft', onclick: shuffleOne }, t('one')), h('button', { type: 'button', className: 'soft', onclick: shuffleMix }, t('mixup')), h('button', { type: 'button', className: 'soft', onclick: () => change(() => ({ ...DEFAULT_LOOK })) }, t('reset')))];
  if (saved.length)
    out.push(
      section(
        'myLooks',
        h(
          'div',
          { className: 'thumbs' },
          saved.map((look) => {
            const el = thumb(label(STYLES.find((s) => s[0] === look.style) || [0, 'Custom', 'خاص']), () => look, () => false, () => change(() => ({ ...look })));
            return h('div', { className: 'held' }, el, h('button', { type: 'button', className: 'x', title: t('removeLook'), 'aria-label': t('removeLook'), onclick: () => ((saved = saved.filter((s) => s !== look)), persist(), drawBody()) }, '×'));
          })
        )
      )
    );
  for (const f of FAMILIES)
    out.push(h('section', { className: 'sec' }, h('h3', {}, label(f)), h('div', { className: 'thumbs' }, STYLES.filter((s) => s[3] === f[0]).map((s) => thumb(label(s), () => styleLook(s[0]), () => same('style') === s[0], () => applyStyle(s))))));
  return out;
};
const partList = (key, title, list) => section(title, h('div', { className: 'thumbs' }, list.map((q) => thumb(label(q), () => ({ [key]: q[0], style: 'custom' }), () => same('style') !== 'faithful' && same(key) === q[0], () => change(() => ({ [key]: q[0], style: 'custom' }))))));
const bodyMix = () => [partList('mark', 'mark', MARKS), partList('tile', 'tile', TILES), partList('fin', 'finish', FINISHES)];
const bodyAdjust = () => [
  h('p', { className: 'faith', hidden: same('style') !== 'faithful' }, t('faithNote')),
  section('shape', h('div', { className: 'thumbs' }, SHAPES.map((q) => thumb(label(q), () => ({ shape: q[0], ...(lead() && lookOf(lead()).style === 'faithful' ? styleLook('reshape') : {}) }), () => same('style') !== 'faithful' && same('shape') === q[0], () => change(() => ({ shape: q[0] })))))),
  section('tone', h('div', { className: 'thumbs' }, TONES.map((q) => thumb(label(q), () => ({ tone: q[0] }), () => same('tone') === q[0], () => change(() => ({ tone: q[0] })))))),
  section(
    'palette',
    h(
      'div',
      { className: 'swatches' },
      PALETTES.map((p) => {
        const el = h('button', { type: 'button', className: 'swatch', onclick: () => change((_, n) => ({ hue: p[3] ? p[3][n % p[3].length] : null, turn: 0 })) }, h('span', { className: 'dots' }, (p[3] || [30, 110, 200, 300]).map((v) => h('i', { style: `background:oklch(.62 .06 ${v})` }))), label(p));
        marks.push({ el, isOn: () => (p[3] ? (p[3].length === 1 ? same('hue') === p[3][0] : same('hue') === undefined && scope().every((i, n) => lookOf(i).hue === p[3][n % p[3].length])) : same('hue') === null) });
        return el;
      })
    ),
    SLIDERS.slice(0, 3).map(slider)
  ),
  section('mark', SLIDERS.slice(3).map(slider))
];

const drawBody = () => {
  marks = [];
  const top = $('body').scrollTop;
  fill($('body'), { styles: bodyStyles, mix: bodyMix, adjust: bodyAdjust }[tab]());
  for (const m of marks) if (m.img) m.draw = dirty.get(m.img);
  $('body').scrollTop = top;
  syncPanel(false);
};

const drawTabs = () => {
  const names = ['styles', 'mix', 'adjust'];
  $('tabs').replaceChildren(
    ...names.map((n, i) =>
      h('button', {
        type: 'button', role: 'tab', id: 'tab-' + n, 'aria-selected': String(tab === n), tabIndex: tab === n ? 0 : -1,
        onclick: (e) => {
          tab = n;
          press(e.currentTarget, 'aria-selected');
          after(() => { $('body').scrollTop = 0; drawTabs(); drawBody(); });
        },
        onkeydown: (e) => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
          e.stopPropagation();
          const d = (e.key === 'ArrowRight') !== !!lang() ? 1 : -1;
          tab = names[(i + d + 3) % 3];
          drawTabs();
          drawBody();
          $('tab-' + tab).focus();
        }
      }, t(n))
    )
  );
  $('body').setAttribute('aria-labelledby', 'tab-' + tab);
};

const mouse = matchMedia('(hover: hover) and (pointer: fine)').matches;
const btn = (text, run, extra = {}) => h('button', { type: 'button', className: 'soft', onclick: run, ...extra }, text);
const quick = async (icon, type) => {
  const plain = view === 'faithful';
  const name = icon.key + '.' + type;
  if (type === 'svg') save(new Blob([svgFile(icon, lookOf(icon), plain)], { type: 'image/svg+xml' }), name);
  else {
    try {
      save(new Blob([await pngOf(icon, lookOf(icon), plain, 512)], { type: 'image/png' }), name);
    } catch {
      return toast(t('noExport'));
    }
  }
  toast(t('saved', { name }));
};
const copy = async (text) => {
  try {
    await navigator.clipboard.writeText(text);
    toast(t('copied'));
  } catch {
    toast(t('noCopy'));
  }
};
const toggleLock = () => {
  const list = chosen();
  const on = !list.every((i) => locks.has(i.id));
  remember();
  stroke = null;
  for (const i of list) (on ? locks.add(i.id) : locks.delete(i.id)), refreshTile(i);
  drawFocus();
  buttons();
  persistSoon();
};
const copyLook = (icon) => {
  clip = { ...lookOf(icon) };
  toast(t('copied'));
  drawFocus();
};
const drawFocus = () => {
  const box = $('focus');
  const list = chosen();
  const icon = lead();
  const one = list.length === 1 ? list[0] : null;
  if (!icon) return fill(box, h('p', { className: 'hint' }, current === 'mine' ? t('emptyMine') : ''));
  const keptHere = shown().filter((i) => locks.has(i.id)).length;
  const acts = [
    list.length ? btn(list.every((i) => locks.has(i.id)) ? t('kept') : t('keep'), toggleLock, { 'aria-pressed': String(list.every((i) => locks.has(i.id))) }) : null,
    one ? btn(t('copyLook'), () => copyLook(one)) : null,
    clip ? btn(t('pasteLook'), () => change(() => ({ ...clip }))) : null,
    btn(t('saveLook'), () => ((saved = [{ ...lookOf(icon) }, ...saved].slice(0, 12)), persist(), (tab = 'styles'), drawTabs(), drawBody(), ($('body').scrollTop = 0)))
  ];
  if (!one) {
    const title = list.length ? t('some', { n: list.length }) : t('all', { n: shown().length });
    const hint = list.length ? t('someHint') : keptHere ? t('allKept', { n: keptHere }) : t('allHint');
    return fill(box, h('div', { className: 'who' }, h('h2', {}, title), h('p', { className: 'hint' }, hint + (mouse ? ' ' + t('menuHint') : ''))), h('div', { className: 'row' }, acts, list.length ? btn(t('clear'), () => select([])) : null));
  }
  let host = '';
  try {
    host = one.url ? new URL(one.url).hostname : '';
  } catch {
    host = '';
  }
  const small = [48, 32, 16].map((s) => {
    const img = picture(drawIcon(one), '', 'now');
    img.width = img.height = s;
    return img;
  });
  fill(
    box,
    h(
      'div',
      { className: 'solo' },
      picture(drawIcon(one), nameOf(one), 'now big'),
      h('div', { className: 'who' }, h('h2', {}, nameOf(one)), host ? h('a', { href: one.url, target: '_blank', rel: 'noopener noreferrer', dir: 'ltr' }, host) : null, h('div', { className: 'real' }, small)),
      h('button', { type: 'button', className: 'x', title: t('clear'), 'aria-label': t('clear'), onclick: () => select([]) }, '×')
    ),
    h('div', { className: 'row' }, acts),
    h(
      'div',
      { className: 'row quiet' },
      btn('SVG', () => quick(one, 'svg')),
      btn('PNG', () => quick(one, 'png')),
      btn(t('copySvg'), () => copy(svgFile(one, lookOf(one), view === 'faithful'))),
      one.url ? btn(t('latest'), () => latest(one)) : null,
      btn(t('replace'), () => $('swap').click()),
      one.swapped && one.set !== 'mine' ? btn(t('shipped'), () => unswap(one)) : null,
      one.set === 'mine' ? btn(t('remove'), () => removeMine([one])) : null
    )
  );
};
const drawPanel = () => {
  drawFocus();
  drawBody();
};

const setView = (v) => {
  view = v;
  $('bed').dataset.view = v;
  $('view').replaceChildren(...['styled', 'faithful', 'compare'].map((k) => h('button', { type: 'button', 'aria-pressed': String(view === k), onclick: () => setView(k) }, t(k))));
  for (const i of sets[current].icons) refreshTile(i);
  for (const img of $('focus').querySelectorAll('img.now')) if (lead()) paint(img, drawIcon(lead()));
};

const take = (icon, got) => {
  icon.data = got.data;
  icon.svg = got.svg;
  icon.art = got.art;
  icon.broken = false;
};
const swaps = new Map();
const loading = {};
const loadSet = (id) => {
  if (loading[id]) return loading[id];
  let first = true;
  loading[id] = Promise.all(
    sets[id].icons.map(async (icon) => {
      if (icon.data) return;
      try {
        const own = swaps.get(icon.id);
        if (own) icon.swapped = true;
        take(icon, own ? await readBlob(own.blob, own.file) : await readFile(icon.file));
      } catch {
        icon.broken = true;
      }
      if (id !== current) return;
      refreshTile(icon);
      if ((first && icon.art) || picked.has(icon.id)) {
        first = false;
        syncPanel(false);
      }
    })
  ).then(() => {
    if (id === current) syncPanel(false);
    const bad = sets[id].icons.filter((i) => i.broken).length;
    if (bad) {
      delete loading[id];
      toast(t('failed', { n: bad }));
    }
  });
  return loading[id];
};

const showSet = (id) => {
  current = id;
  pref('set', id);
  picked = new Set();
  anchor = null;
  drawSets();
  drawGrid();
  drawPanel();
  $('bed').scrollTop = 0;
  loadSet(id);
};
const drawSets = () => $('sets').replaceChildren(...Object.keys(sets).map((id) => h('button', { type: 'button', 'aria-pressed': String(id === current), onclick: (e) => (press(e.currentTarget, 'aria-pressed'), after(() => showSet(id))) }, t(id), h('span', {}, String(sets[id].icons.length)))));

const putAway = async (row) => {
  try {
    await kept.put(row);
  } catch {
    toast(t('noSave'));
  }
};
const mineIcon = (row) => ({ id: row.id, key: row.key, set: 'mine', group: 'mine', name: row.name, part: null, url: row.url || null, hue: 160, file: null });
const slug = (s) => s.toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 60) || 'icon';
const addMine = async (blob, file, name, url, got) => {
  const base = slug(name);
  let key = base;
  for (let n = 2; sets.mine.icons.some((i) => i.key === key); n++) key = base + '-' + n;
  const row = { id: 'mine:' + key + ':' + Date.now().toString(36), key, name, url, file, blob };
  const icon = mineIcon(row);
  take(icon, got || (await readBlob(blob, file)));
  sets.mine.icons.push(icon);
  await putAway(row);
  return icon;
};
const showAdded = (added) => {
  if (!added.length) return;
  $('search').value = query = '';
  showSet('mine');
  select(added.map((i) => i.id));
  toast(t('added', { n: added.length }));
};
const addFiles = async (all) => {
  const lists = all.filter((f) => /\.json$/i.test(f.name));
  const files = all.filter((f) => !lists.includes(f));
  const added = [];
  const bad = [];
  for (const f of files) {
    try {
      added.push(await addMine(f, f.name, f.name.replace(/\.[^.]+$/, ''), null));
    } catch {
      bad.push(f.name);
    }
  }
  showAdded(added);
  if (bad.length) toast(t('badFile', { name: bad.join(', ') }));
  if (lists.length) openAdd({ lists });
};
const redrawMine = () => {
  drawSets();
  if (current !== 'mine') return;
  drawGrid();
  drawPanel();
};
const removeMine = async (list) => {
  const ids = new Set(list.map((i) => i.id));
  sets.mine.icons = sets.mine.icons.filter((i) => !ids.has(i.id));
  for (const id of ids) picked.delete(id);
  redrawMine();
  let rows;
  try {
    rows = (await kept.all()).filter((r) => ids.has(r.id));
    for (const id of ids) await kept.drop(id);
  } catch {
    return toast(t('noSave'));
  }
  const back = async () => {
    $('toast').hidden = true;
    sets.mine.icons.push(...list);
    redrawMine();
    for (const row of rows) await putAway(row);
  };
  toast(t('removed', { n: list.length }), { text: t('undo'), run: back });
};
const swapImage = async (icon, blob, file, got) => {
  take(icon, got || (await readBlob(blob, file)));
  icon.swapped = true;
  const row = { id: icon.id, key: icon.key, name: say(icon.name), url: icon.url, file, blob };
  swaps.set(icon.id, row);
  refreshTile(icon);
  drawPanel();
  await putAway(row);
  toast(t('updated'));
};
const unswap = async (icon) => {
  try {
    take(icon, await readFile(icon.file));
    icon.swapped = false;
    swaps.delete(icon.id);
    refreshTile(icon);
    drawPanel();
    await kept.drop(icon.id);
  } catch {
    toast(t('noSave'));
  }
};
const token = () => {
  try {
    return sessionStorage.getItem('hs:token') || '';
  } catch {
    return '';
  }
};
const latest = async (icon) => {
  toast(t('fetching'));
  try {
    const got = await siteIcon(icon.url, token());
    await swapImage(icon, got.blob, got.file, got.read);
  } catch {
    toast(t('siteFail'));
  }
};

const openAdd = ({ lists = null, text = '' } = {}) => {
  const box = $('addBox');
  const note = h('p', { className: 'hint', role: 'status' });
  const area = h('textarea', { rows: 4, value: text, placeholder: t('linksHold'), 'aria-label': t('linksAsk'), dir: 'ltr', autocapitalize: 'off' });
  area.spellcheck = false;
  const pass = h('input', { type: 'password', value: token(), 'aria-label': t('token'), dir: 'ltr', autocomplete: 'off' });
  const go = h('button', { type: 'button', className: 'primary' }, t('fetch'));
  const count = () => {
    const n = readLinks(area.value).rows.length;
    go.textContent = n > 1 ? t('fetchMany', { n }) : t('fetch');
  };
  const gather = async (rows, bad) => {
    const alive = () => box.open && note.isConnected;
    const have = new Set(sets.mine.icons.map((i) => i.url));
    const todo = rows.filter((r) => !have.has(r.url));
    const added = [];
    const failed = [];
    let next = 0;
    let done = 0;
    go.disabled = area.readOnly = true;
    note.textContent = todo.length > 1 ? t('working', { a: 0, b: todo.length }) : t('fetching');
    const lane = async () => {
      while (next < todo.length && alive()) {
        const row = todo[next++];
        try {
          const got = await siteIcon(row.url, token());
          if (!alive()) return;
          added.push(await addMine(got.blob, got.file, row.name, row.url, got.read));
        } catch {
          failed.push(row);
        }
        done++;
        if (todo.length > 1) note.textContent = t('working', { a: done, b: todo.length });
      }
    };
    await Promise.all([lane(), lane(), lane(), lane()]);
    go.disabled = area.readOnly = false;
    if (alive()) {
      const missed = [...failed.map((r) => r.name), ...bad];
      if (missed.length) {
        note.textContent = rows.length === 1 && failed.length && !bad.length ? t('siteFail') : t('listSome', { n: added.length, list: missed.join(', ') });
        area.value = [...failed.map((r) => (r.name.includes('.') ? r.url : r.name + ' ' + r.url)), ...bad].join('\n');
        count();
      } else if (added.length) box.close();
      else note.textContent = t('listHeld');
    }
    showAdded(added);
  };
  const run = () => {
    if (go.disabled) return;
    const { rows, bad } = readLinks(area.value);
    if (!rows.length) {
      note.textContent = t('badUrl');
      return area.focus();
    }
    try {
      pass.value ? sessionStorage.setItem('hs:token', pass.value) : sessionStorage.removeItem('hs:token');
    } catch {
      warned = true;
    }
    gather(rows, bad);
  };
  const runList = async () => {
    let rows;
    try {
      rows = readList(await Promise.all(lists.map((f) => f.text())));
    } catch {
      note.textContent = t('badList');
      return;
    }
    gather(rows, []);
  };
  go.addEventListener('click', run);
  area.addEventListener('input', count);
  area.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing || (!mouse && !e.ctrlKey && !e.metaKey)) return;
    e.preventDefault();
    run();
  });
  box.replaceChildren(
    h('header', {}, h('h2', {}, t('add')), h('button', { type: 'button', className: 'x', 'aria-label': t('close'), onclick: () => box.close() }, '×')),
    h('h3', {}, t('linksAsk')),
    area,
    h('div', { className: 'line' }, h('p', { className: 'hint' }, t('linksHint') + (mouse ? ' ' + t('linksKeys') : '')), go),
    note,
    h('h3', {}, t('orImages')),
    h('button', { type: 'button', className: 'well slim', onclick: () => $('files').click() }, t('chooseFiles')),
    h('details', {}, h('summary', {}, t('token')), pass)
  );
  count();
  if (!box.open) box.showModal();
  (text ? go : area).focus();
  if (lists) runList();
};

const combo = (key) => (/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+') + key;
const tileMenu = () => {
  const list = chosen();
  const one = list.length === 1 ? list[0] : null;
  const urls = list.map((i) => i.url).filter(Boolean);
  const mine = current === 'mine';
  const held = list.every((i) => locks.has(i.id));
  return {
    title: one ? nameOf(one) : t('some', { n: list.length }),
    items: [
      one && one.url && { text: t('openSite'), run: () => window.open(one.url, '_blank', 'noopener') },
      urls.length > 0 && { text: t(one ? 'copyLink' : 'copyLinks'), run: () => copy(urls.join('\n')) },
      '-',
      one && { text: t('copyLook'), run: () => copyLook(one) },
      { text: t('pasteLook'), off: !clip, run: () => change(() => ({ ...clip })) },
      { text: t(one ? 'another' : 'one'), run: shuffleOne },
      !one && { text: t('mixup'), run: shuffleMix },
      { text: t('resetLook'), run: () => change(() => ({ ...DEFAULT_LOOK })) },
      { text: t('keep'), on: held, run: toggleLock },
      '-',
      ...(one
        ? [
            { text: t('saveAs', { type: 'SVG' }), off: !one.data, run: () => quick(one, 'svg') },
            { text: t('saveAs', { type: 'PNG' }), off: !one.data, run: () => quick(one, 'png') },
            { text: t('copySvg'), off: !one.data, run: () => copy(svgFile(one, lookOf(one), view === 'faithful')) }
          ]
        : [{ text: t('exportSome'), key: 'E', run: openExport }]),
      '-',
      one && one.url && { text: t('latest'), run: () => latest(one) },
      one && { text: t('replace'), run: () => $('swap').click() },
      one && one.swapped && !mine && { text: t('shipped'), run: () => unswap(one) },
      !one && { text: t('clear'), key: 'Esc', run: () => select([]) },
      '-',
      mine && { text: one ? t('remove') : t('removeSome', { n: list.length }), key: 'Del', risky: true, run: () => removeMine(list) }
    ]
  };
};
const bedMenu = (group) => {
  const ids = group ? [...group.querySelectorAll('.tile')].map((el) => el.dataset.id) : [];
  return {
    title: t(current),
    items: [
      { text: t('addLinks'), key: 'L', run: () => openAdd() },
      { text: t('addImages'), run: () => $('files').click() },
      '-',
      ids.length > 0 && { text: t('selectGroup'), run: () => select(new Set([...picked, ...ids])) },
      { text: t('selectAll'), key: combo('A'), off: !shown().length, run: () => select(shown().map((i) => i.id)) },
      picked.size > 0 && { text: t('clear'), key: 'Esc', run: () => select([]) },
      '-',
      { text: t('undo'), key: combo('Z'), off: !past.length, run: undo },
      { text: t('redo'), key: combo('Y'), off: !future.length, run: redo },
      '-',
      ...['styled', 'faithful', 'compare'].map((v) => ({ text: t(v), on: view === v, run: () => setView(v) })),
      '-',
      { text: t('export'), key: 'E', run: openExport }
    ]
  };
};
$('bed').addEventListener('contextmenu', (e) => {
  if ((e.shiftKey && e.button === 2) || e.target.closest('input, a')) return;
  e.preventDefault();
  const tile = e.target.closest('.tile');
  if (tile && !picked.has(tile.dataset.id)) select([tile.dataset.id], tile.dataset.id);
  const r = (tile || e.target).getBoundingClientRect();
  const keyed = !e.clientX && !e.clientY;
  openMenu(h, { x: keyed ? r.left + r.width / 2 : e.clientX, y: keyed ? r.top + r.height / 2 : e.clientY, back: tile || document.activeElement, ...(tile ? tileMenu() : bedMenu(e.target.closest('.group'))) });
});

const webp = (() => {
  try {
    return document.createElement('canvas').toDataURL('image/webp').startsWith('data:image/webp');
  } catch {
    return false;
  }
})();
const out = { kind: 'files', formats: new Set(['svg', 'png']), sizes: new Set([512]), where: 'set' };
const openExport = () => {
  const box = $('exportBox');
  out.where = chosen().length ? 'sel' : 'set';
  let faithful = view === 'faithful';
  let busy = false;
  let stop = false;
  const foot = h('footer', {});
  const main = h('div', { className: 'ex' });
  const launch = current === 'launcher' ? launcherPanel(h, { token: token(), apps: sets.launcher.icons.map((i) => ({ key: i.key, name: [...new Set([say(i.name), say(i.part)].filter(Boolean))].join(' '), url: i.url })), colours: prefs.colours, remember: (v) => pref('colours', v), pinned: prefs.pins, rememberPins: (v) => pref('pins', v) }) : null;
  const pool = () => (out.where === 'sel' ? chosen() : out.where === 'set' ? sets[current].icons : [...sets.launcher.icons, ...sets.fihrist.icons].map((i) => ({ ...i, key: i.set + '/' + i.key }))).filter((i) => i.data);
  const job = () => ({ kind: out.kind, formats: out.formats, sizes: [...out.sizes].sort((a, b) => a - b), icons: pool(), look: lookOf, name: nameOf, faithful });
  const choice = (text, on, run, extra = {}) => h('button', { type: 'button', className: 'chip', 'aria-pressed': String(on), onclick: () => (run(), draw()), ...extra }, text);
  const flip = (set, v) => (set.has(v) ? set.delete(v) : set.add(v));
  const done = (text) => {
    const bits = [h('p', { className: 'hint', role: 'status' }, text)];
    if (window.self !== window.top) bits.push(h('a', { href: location.href, target: '_blank', rel: 'noopener' }, t('framed')));
    foot.prepend(...bits);
  };
  const start = async (work) => {
    busy = true;
    stop = false;
    const bar = h('progress', { max: 1, value: 0 });
    const count = h('span', {});
    main.inert = true;
    foot.replaceChildren(bar, count, h('button', { type: 'button', className: 'soft', onclick: () => (stop = true) }, t('cancel')));
    let text = '';
    try {
      text = await work((a, b) => ((bar.value = a / b), (count.textContent = t('working', { a, b }))));
    } catch {
      text = t('noExport');
    }
    busy = false;
    main.inert = false;
    draw();
    if (text) done(text);
  };
  const run = () =>
    start(async (tick) => {
      const j = job();
      const r = await buildFiles(j, (n) => tick(n, j.icons.length), () => stop);
      if (!r) return '';
      if (!r.files.length) return t('noExport');
      const single = j.icons.length === 1 ? j.icons[0].key.replace('/', '-') : 'harvest-' + (out.where === 'both' ? 'all' : current);
      const name = saveFiles(r.files, single + (out.kind === 'pack' ? '-favicons' : '') + '.zip');
      return r.failed.length ? t('savedSome', { name, n: r.failed.length, list: r.failed.map(nameOf).join(', ') }) : t('saved', { name });
    });
  const sheet = () =>
    start(async () => {
      const name = 'harvest-' + (out.where === 'both' ? 'all' : current) + '-overview.png';
      save(await contactSheet(pool(), lookOf, faithful, nameOf, getComputedStyle(document.documentElement).colorScheme === 'dark'), name);
      return t('saved', { name });
    });
  const sized = () => ['png', 'webp', 'avif', 'jxl'].some((f) => out.formats.has(f));
  const needed = () => (out.where === 'both' ? ['launcher', 'fihrist'] : [current]).filter((id) => id !== 'mine');
  const waiting = () => (out.where === 'sel' ? chosen() : needed().flatMap((id) => sets[id].icons)).some((i) => i.file && !i.data && !i.broken);
  const draw = () => {
    const loads = waiting();
    if (loads) Promise.all(needed().map(loadSet)).then(() => box.open && !busy && draw());
    const n = countFiles(job());
    main.replaceChildren(
      h('h3', {}, t('which')),
      h('div', { className: 'row' }, chosen().length ? choice(t('scSel', { n: chosen().length }), out.where === 'sel', () => (out.where = 'sel')) : null, choice(t('scSet', { n: sets[current].icons.length }), out.where === 'set', () => (out.where = 'set')), choice(t('scBoth'), out.where === 'both', () => { out.where = 'both'; Promise.all([loadSet('launcher'), loadSet('fihrist')]).then(() => !busy && box.open && draw()); })),
      h('h3', {}, t('what')),
      h('div', { className: 'row' }, choice(t('files'), out.kind === 'files', () => (out.kind = 'files')), choice(t('pack'), out.kind === 'pack', () => (out.kind = 'pack'))),
      ...(out.kind === 'pack'
        ? [h('p', { className: 'hint' }, t('packNote'))]
        : [
            h('h3', {}, t('formats')),
            h('div', { className: 'row' }, ['svg', 'png', 'webp', 'avif', 'jxl', 'ico'].map((f) => choice(f.toUpperCase(), out.formats.has(f), () => flip(out.formats, f), { disabled: f === 'webp' && !webp }))),
            sized() ? h('h3', {}, t('sizes')) : '',
            sized() ? h('div', { className: 'row' }, [32, 64, 128, 192, 256, 512, 1024].map((s) => choice(String(s), out.sizes.has(s), () => flip(out.sizes, s)))) : ''
          ]),
      h('button', { type: 'button', className: 'check', role: 'switch', 'aria-checked': String(faithful), onclick: () => ((faithful = !faithful), draw()) }, h('i', {}), h('span', {}, t('origArt'))),
      ...(launch ? [launch.el] : [])
    );
    foot.replaceChildren(h('button', { type: 'button', className: 'text', onclick: sheet, disabled: loads || !pool().length }, t('sheet')), h('button', { type: 'button', className: 'primary', disabled: loads || !n, onclick: run }, loads ? t('loadingIcons') : n === 1 ? t('goOne') : t('go', { n })));
  };
  box.replaceChildren(h('header', {}, h('h2', {}, t('export')), h('button', { type: 'button', className: 'x', 'aria-label': t('close'), onclick: () => ((stop = true), box.close()) }, '×')), main, foot);
  box.oncancel = () => (stop = true);
  box.onclose = () => launch && launch.stop();
  draw();
  box.showModal();
};

const words = () => {
  for (const el of document.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t);
  for (const el of document.querySelectorAll('[data-label]')) {
    el.setAttribute('aria-label', t(el.dataset.label));
    if (el.tagName === 'BUTTON') el.title = t(el.dataset.label);
  }
  $('search').placeholder = t('search');
  $('search').setAttribute('aria-label', t('search'));
  $('lang').textContent = lang() ? 'English' : 'العربية';
};
const drawAll = () => {
  words();
  drawSets();
  drawTabs();
  setView(view);
  drawGrid();
  drawPanel();
  buttons();
};

$('undo').onclick = undo;
$('redo').onclick = redo;
$('export').onclick = openExport;
$('add').onclick = () => openAdd();
$('addImages').onclick = () => $('files').click();
$('lang').onclick = () => {
  const ar = !lang();
  document.documentElement.lang = ar ? 'ar' : 'en';
  document.documentElement.dir = ar ? 'rtl' : 'ltr';
  pref('lang', ar ? 'ar' : 'en');
  drawAll();
};
$('theme').onclick = () => {
  const now = document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  const next = now === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  pref('theme', next);
};
const zoom = (v) => document.documentElement.style.setProperty('--tile', v + 'px');
$('zoom').value = clamp(Number(prefs.zoom) || (innerWidth < 760 ? 76 : 104), 64, 168);
zoom($('zoom').value);
$('zoom').oninput = (e) => zoom(e.target.value);
$('zoom').onchange = (e) => pref('zoom', Number(e.target.value));
let gridDue = false;
$('search').oninput = (e) => {
  query = e.target.value;
  picked = new Set();
  if (gridDue) return;
  gridDue = true;
  after(() => {
    gridDue = false;
    drawGrid();
    panelSoon();
  });
};
$('files').onchange = (e) => {
  const list = [...e.target.files];
  e.target.value = '';
  $('addBox').close();
  addFiles(list);
};
$('swap').onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  const icon = chosen()[0];
  if (!f || !icon) return;
  try {
    await swapImage(icon, f, f.name);
  } catch {
    toast(t('badFile', { name: f.name }));
  }
};
$('bed').addEventListener('click', (e) => {
  if (!e.target.closest('button, input, label') && picked.size) select([]);
});

let depth = 0;
let inner = false;
addEventListener('dragstart', () => (inner = true));
addEventListener('dragend', () => (inner = false));
const carries = (e) => {
  const types = [...(e.dataTransfer?.types || [])];
  return types.includes('Files') || (types.includes('text/uri-list') && !inner && !document.querySelector('dialog[open]'));
};
addEventListener('dragenter', (e) => carries(e) && (depth++, ($('drop').hidden = false)));
addEventListener('dragleave', (e) => carries(e) && --depth <= 0 && ((depth = 0), ($('drop').hidden = true)));
addEventListener('dragover', (e) => carries(e) && e.preventDefault());
addEventListener('drop', (e) => {
  if (!carries(e)) return;
  e.preventDefault();
  depth = 0;
  $('drop').hidden = true;
  const files = [...e.dataTransfer.files];
  if (files.length) return addFiles(files);
  const text = e.dataTransfer.getData('text/uri-list').split(/\r?\n/).filter((v) => !v.startsWith('#')).join('\n');
  if (readLinks(text).rows.length) openAdd({ text });
});
addEventListener('paste', (e) => {
  const list = [...(e.clipboardData?.files || [])];
  if (document.querySelector('dialog[open]')) return;
  if (list.length) return addFiles(list);
  if (e.target.matches?.('input:not([type=range]), textarea')) return;
  const text = e.clipboardData?.getData('text/plain') || '';
  if (readLinks(text).rows.length) openAdd({ text });
});

const walk = (e) => {
  const el = document.activeElement.closest?.('.tile');
  if (!el) return false;
  const list = [...document.querySelectorAll('.tile')];
  const i = list.indexOf(el);
  let next = null;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') next = list[i + ((e.key === 'ArrowRight') !== !!lang() ? 1 : -1)];
  else {
    const a = el.getBoundingClientRect();
    const down = e.key === 'ArrowDown';
    const rows = list.map((q) => [q, q.getBoundingClientRect()]).filter(([, r]) => (down ? r.top > a.top + 4 : r.top < a.top - 4));
    rows.sort((p, q) => Math.abs(p[1].top - a.top) * 9 + Math.abs(p[1].left - a.left) - Math.abs(q[1].top - a.top) * 9 - Math.abs(q[1].left - a.left));
    next = rows[0]?.[0];
  }
  if (!next) return true;
  next.focus();
  if (e.shiftKey) select(new Set([...picked, next.dataset.id]), next.dataset.id);
  else if (picked.size) select([next.dataset.id], next.dataset.id);
  return true;
};
addEventListener('keydown', (e) => {
  if (document.querySelector('dialog[open]')) return;
  const typing = e.target.matches?.('input:not([type=range]), textarea');
  const mod = e.ctrlKey || e.metaKey;
  const k = e.key.toLowerCase();
  if (typing) {
    if (k === 'escape') e.target.blur();
    return;
  }
  if (mod && k === 'z') (e.preventDefault(), e.shiftKey ? redo() : undo());
  else if (mod && k === 'y') (e.preventDefault(), redo());
  else if (mod && k === 'a') (e.preventDefault(), select(shown().map((i) => i.id)));
  else if (mod || e.altKey) return;
  else if (k === 'escape') select([]);
  else if (k === '/') (e.preventDefault(), $('search').focus());
  else if (k === 'e') openExport();
  else if (k === 'l') (e.preventDefault(), openAdd());
  else if (k === 'delete' && current === 'mine' && picked.size) removeMine(chosen());
  else if (k === 'f') setView(view === 'faithful' ? 'styled' : 'faithful');
  else if (k.startsWith('arrow') && walk(e)) e.preventDefault();
});

const json = async (path) => {
  const r = await fetch(path);
  if (!r.ok) throw new Error(path);
  return r.json();
};
const begin = async () => {
  words();
  setView(view);
  try {
    const [a, b] = await Promise.all([json('config/catalogue.json'), json('config/fihrist.json')]);
    sets.launcher = readLauncher(a, (hex) => hexLch(hex)[2]);
    sets.fihrist = readFihrist(b);
  } catch {
    $('grid').replaceChildren(h('p', { className: 'empty' }, t('noSets')));
    return;
  }
  try {
    for (const row of await kept.all()) {
      swaps.set(row.id, row);
      if (row.id.startsWith('mine:')) sets.mine.icons.push(mineIcon(row));
    }
  } catch {
    warned = true;
  }
  drawAll();
  loadSet(current);
};
begin();
