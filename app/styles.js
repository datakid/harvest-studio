import { lchHex, clamp } from './engine.js';

const S = 512;
const f = (v) => Math.round(v * 10) / 10;

export const hash = (s) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

export const random = (seed) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const roundPoly = (pts, r) =>
  pts
    .map((p, i) => {
      const a = pts[(i + pts.length - 1) % pts.length];
      const b = pts[(i + 1) % pts.length];
      const la = Math.hypot(a[0] - p[0], a[1] - p[1]);
      const lb = Math.hypot(b[0] - p[0], b[1] - p[1]);
      const s = [p[0] + ((a[0] - p[0]) * r) / la, p[1] + ((a[1] - p[1]) * r) / la];
      const e = [p[0] + ((b[0] - p[0]) * r) / lb, p[1] + ((b[1] - p[1]) * r) / lb];
      return (i ? 'L' : 'M') + f(s[0]) + ' ' + f(s[1]) + 'Q' + f(p[0]) + ' ' + f(p[1]) + ' ' + f(e[0]) + ' ' + f(e[1]);
    })
    .join('') + 'Z';

const ringPoints = (n, r, turn) => Array.from({ length: n }, (_, i) => [256 + r * Math.cos(turn + (i * 2 * Math.PI) / n), 256 + r * Math.sin(turn + (i * 2 * Math.PI) / n)]);

const scallop = () => {
  const n = 12;
  const p = ringPoints(n, 226, -Math.PI / 2);
  return 'M' + p.map((q) => f(q[0]) + ' ' + f(q[1])).join('A62 62 0 0 1 ') + 'A62 62 0 0 1 ' + f(p[0][0]) + ' ' + f(p[0][1]) + 'Z';
};

export const SHAPES = [
  ['squircle', 'Squircle', 'مربع ناعم', 'M256 0C62 0 0 62 0 256S62 512 256 512 512 450 512 256 450 0 256 0Z'],
  ['rounded', 'Rounded', 'مستدير', 'M112 0H400A112 112 0 0 1 512 112V400A112 112 0 0 1 400 512H112A112 112 0 0 1 0 400V112A112 112 0 0 1 112 0Z'],
  ['leaf', 'Leaf', 'ورقة', 'M216 0H472A40 40 0 0 1 512 40V296A216 216 0 0 1 296 512H40A40 40 0 0 1 0 472V216A216 216 0 0 1 216 0Z'],
  ['circle', 'Circle', 'دائرة', 'M256 0A256 256 0 0 1 256 512A256 256 0 0 1 256 0Z'],
  ['square', 'Square', 'مربع', 'M28 0H484A28 28 0 0 1 512 28V484A28 28 0 0 1 484 512H28A28 28 0 0 1 0 484V28A28 28 0 0 1 28 0Z'],
  ['hex', 'Hexagon', 'سداسي', roundPoly(ringPoints(6, 270, -Math.PI / 2), 66)],
  ['arch', 'Arch', 'قوس', 'M0 256A256 256 0 0 1 512 256V444A68 68 0 0 1 444 512H68A68 68 0 0 1 0 444Z'],
  ['scallop', 'Scallop', 'زهرة', scallop()],
  ['none', 'No tile', 'بلا خلفية', '']
];

export const TONES = [
  ['mid', 'Muted', 'هادئ'],
  ['light', 'Pale', 'فاتح'],
  ['paper', 'Bone', 'عظمي'],
  ['dark', 'Deep', 'داكن']
];

const TONE = {
  mid: { t: [0.55, 1], t2: [0.45, 1], ink: [0.965, 0.3], ink2: [0.82, 0.9], hi: [0.71, 0.9], lo: [0.35, 0.9], acc: [0.86, 1.3] },
  light: { t: [0.895, 0.55], t2: [0.82, 0.75], ink: [0.33, 0.9], ink2: [0.56, 1.35], hi: [0.975, 0.2], lo: [0.71, 0.9], acc: [0.66, 1.6] },
  paper: { t: [0.945, 0.012, 95], t2: [0.885, 0.018, 95], ink: [0.32, 0.9], ink2: [0.57, 1.4], hi: [0.985, 0.006, 95], lo: [0.78, 0.6], acc: [0.68, 1.6] },
  dark: { t: [0.265, 0.6], t2: [0.2, 0.5], ink: [0.925, 0.4], ink2: [0.72, 1.15], hi: [0.4, 0.8], lo: [0.13, 0.4], acc: [0.7, 1.4] }
};

export const DEFAULT_LOOK = Object.freeze({ style: 'plate', mark: 'solid', tile: 'flat', fin: 'none', tone: 'mid', shape: 'squircle', hue: null, turn: 0, chroma: 0.055, light: 0, size: 0.56, rot: 0, weight: 1 });

const colours = (icon, look) => {
  const own = icon.art && icon.art.chroma > 0.018 ? icon.art.hue : icon.hue;
  const hue = (((look.hue ?? own ?? 160) + look.turn) % 360 + 360) % 360;
  const tone = TONE[look.shape === 'none' && look.tone === 'mid' ? 'light' : look.tone];
  const out = { hue };
  for (const k of Object.keys(tone)) {
    const [L, c, h] = tone[k];
    const lift = k === 'ink' ? 0 : look.light * (k === 'ink2' ? 0.4 : 1);
    out[k] = h === undefined ? lchHex(L + lift, c * look.chroma, k === 'acc' ? hue + 150 : hue) : lchHex(L + lift, c, h);
  }
  return out;
};

const dots = (list) => list.map(([x, y, r]) => `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0`).join('');
const rect = (fill, extra = '') => `<rect width="512" height="512" fill="${fill}"${extra}/>`;

const context = (icon, look, uid) => {
  const base = (look.mark !== 'true' && icon.art.hand) || icon.art;
  const holed = (k) => look.mark !== 'true' && base.cut && base.cut.includes(k);
  const art = { ...base, b: holed(1) ? '' : base.b, c: holed(2) ? '' : base.c };
  const p = colours(icon, look);
  const [bx, by, bw, bh] = art.box;
  const span = Math.max(bw, bh);
  const k = ((S * look.size) / span) * clamp((0.5 / art.fill) ** 0.12, 0.92, 1.1);
  const place = (dx, dy) => `translate(${f(256 + dx)} ${f(256 + dy)})${look.rot ? ` rotate(${look.rot})` : ''} scale(${Math.round(k * 1e4) / 1e4}) translate(${f(-bx - bw / 2)} ${f(-by - bh / 2)})`;
  const x = { icon, art, look, p, u: uid, k, w: look.weight, reach: (span * k) / 2, defs: [], rnd: random(hash(icon.id)), shape: SHAPES.find((s) => s[0] === look.shape)[3] };
  x.M = (id, attrs, dx = 0, dy = 0) => `<use href="#${uid}${id}" transform="${place(dx, dy)}" ${attrs}/>`;
  x.line = (id, colour, width, dx = 0, dy = 0, more = '') => x.M(id, `fill="none" stroke="${colour}" stroke-width="${Math.round((width / k) * 100) / 100}" stroke-linejoin="round" stroke-linecap="round"${more}`, dx, dy);
  x.dash = (a, b) => ` stroke-dasharray="${f(a / k)} ${f(b / k)}"`;
  x.fill = (a, b, c, dx = 0, dy = 0) => x.M('m', `fill="${a}"`, dx, dy) + (art.b ? x.M('b', `fill="${b}"`, dx, dy) : '') + (art.c ? x.M('c', `fill="${c}"`, dx, dy) : '');
  x.lines = (colour, width) => x.line('m', colour, width) + (art.b ? x.line('b', colour, width) : '') + (art.c ? x.line('c', colour, width) : '');
  x.inside = (body) => `<g clip-path="url(#${uid}k)">${body}</g>`;
  x.blur = (n) => {
    x.defs.push(`<filter id="${uid}f${n}" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="${n}"/></filter>`);
    return ` filter="url(#${uid}f${n})"`;
  };
  x.fade = (id, a, b, x2 = 0, y2 = 1, ao = 1, bo = 1) => {
    x.defs.push(`<linearGradient id="${uid}${id}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${x2 * S}" y2="${y2 * S}"><stop offset="0" stop-color="${a}" stop-opacity="${ao}"/><stop offset="1" stop-color="${b}" stop-opacity="${bo}"/></linearGradient>`);
    return `url(#${uid}${id})`;
  };
  x.pool = (id, a, b, cx, cy, r, bo = 1) => {
    x.defs.push(`<radialGradient id="${uid}${id}" gradientUnits="userSpaceOnUse" cx="${cx}" cy="${cy}" r="${r}"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}" stop-opacity="${bo}"/></radialGradient>`);
    return `url(#${uid}${id})`;
  };
  x.run = (step, times, colour) => {
    x.defs.push(`<g id="${uid}e0">${x.M('m', `stroke-width="${f((step * 1.2) / k)}" stroke-linejoin="round"`)}</g>`);
    for (let i = 0; i < times; i++) x.defs.push(`<g id="${uid}e${i + 1}"><use href="#${uid}e${i}"/><use href="#${uid}e${i}" x="${step * 2 ** i}" y="${step * 2 ** i}"/></g>`);
    return `<use href="#${uid}e${times}" fill="${colour}" stroke="${colour}"/>`;
  };
  x.cells = (n, visit) => {
    const size = (2 * x.reach) / n;
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        let sum = 0;
        let count = 0;
        const i0 = Math.floor((i * 64) / n);
        const i1 = Math.max(i0 + 1, Math.floor(((i + 1) * 64) / n));
        const j0 = Math.floor((j * 64) / n);
        const j1 = Math.max(j0 + 1, Math.floor(((j + 1) * 64) / n));
        for (let y = j0; y < j1; y++) for (let q = i0; q < i1; q++) (sum += art.grid[y * 64 + q]), count++;
        const tint = art.tint[Math.min(63, (j0 + j1) >> 1) * 64 + Math.min(63, (i0 + i1) >> 1)];
        visit(256 - x.reach + (i + 0.5) * size, 256 - x.reach + (j + 0.5) * size, sum / count / 255, size, tint, i, j);
      }
  };
  x.spin = (body) => (look.rot ? `<g transform="rotate(${look.rot} 256 256)">${body}</g>` : body);
  return x;
};

const photo = (x, more = '') => {
  const [ox, oy, ow, oh] = x.art.outer;
  const span = Math.max(ow, oh);
  const size = x.art.tile ? S * 1.012 : S * x.look.size * 1.12;
  const k = size / span;
  return x.spin(`<image href="${x.icon.data}" width="${f(256 * k)}" height="${f(256 * k)}" x="${f(256 - (ox + ow / 2) * k)}" y="${f(256 - (oy + oh / 2) * k)}"${more}/>`);
};

export const MARKS = [
  ['solid', 'Solid', 'مصمت', (x) => x.fill(x.p.ink, x.p.ink2, x.p.ink2)],
  ['duo', 'Two tone', 'لونان', (x) => (x.art.b ? x.fill(x.p.ink2, x.p.ink, x.p.lo) : x.M('m', `fill="${x.p.ink2}"`) + x.inside(`<path d="M0 512V${f(256 + x.reach * 0.35)}L512 ${f(256 - x.reach * 0.35)}V512Z" fill="${x.p.ink}"/>`))],
  ['fade', 'Fade', 'تدرّج', (x) => { const a = x.fade('g1', x.p.ink, x.p.ink2, 0.35, 0.95); return x.M('m', `fill="${a}"`) + (x.art.b ? x.M('b', `fill="${x.p.lo}" fill-opacity=".45"`) : ''); }],
  ['line', 'Outline', 'إطار', (x) => x.lines(x.p.ink, 15 * x.w)],
  ['inline', 'Inline', 'خط داخلي', (x) => x.M('m', `fill="${x.p.ink}"`) + x.inside(x.lines(x.p.t, 30 * x.w) + x.lines(x.p.ink, 16 * x.w))],
  ['echo', 'Echo', 'صدى', (x) => [5, 4, 3, 2, 1].map((n) => x.line('m', n % 2 ? x.p.hi : x.p.t, n * 34 * x.w)).join('') + x.fill(x.p.ink, x.p.ink2, x.p.ink2)],
  ['trio', 'Triple trace', 'أثر ثلاثي', (x) => x.line('m', x.p.lo, 8 * x.w, 20, 20) + x.line('m', x.p.ink2, 8 * x.w, 0, 0) + x.line('m', x.p.ink, 8 * x.w, -20, -20)],
  ['plan', 'Drafting', 'رسم هندسي', (x) => { const r = x.reach; const g = `fill="none" stroke="${x.p.ink2}" stroke-width="2.5" stroke-opacity=".7"`; return `<path d="M256 30V482M30 256H482M${f(256 - r)} 60V452M${f(256 + r)} 60V452M60 ${f(256 - r)}H452M60 ${f(256 + r)}H452" ${g} stroke-dasharray="10 7"/><circle cx="256" cy="256" r="${f(r)}" ${g}/><circle cx="256" cy="256" r="${f(r * 1.32)}" ${g}/>` + x.M('m', `fill="${x.p.ink}" fill-opacity=".12"`) + x.lines(x.p.ink, 7 * x.w); }],
  ['stitch', 'Stitched', 'مطرّز', (x) => x.M('m', `fill="${x.p.ink2}"`) + x.line('m', x.p.ink2, 26) + x.line('m', x.p.hi, 7 * x.w, 0, 0, x.dash(18, 14)) + (x.art.b ? x.M('b', `fill="${x.p.ink}"`) : '')],
  ['lamp', 'Lamp', 'مصباح', (x) => `<g${x.blur(20)} opacity=".75">${x.line('m', x.p.ink2, 30 * x.w)}</g>` + x.lines(x.p.ink, 11 * x.w)],
  ['halftone', 'Halftone', 'نقاط طباعة', (x) => { const n = Math.round(clamp(21 / x.w, 12, 32)); const a = [[], []]; x.cells(n, (cx, cy, v, s, t) => { const r = s * 0.62 * Math.sqrt(v) * (0.62 + (0.42 * (cy - 256 + x.reach)) / (2 * x.reach)); if (r > s * 0.12) a[t ? 1 : 0].push([cx, cy, r]); }); return x.spin(`<path d="${dots(a[0])}" fill="${x.p.ink}"/><path d="${dots(a[1])}" fill="${x.p.ink2}"/>`); }],
  ['pixel', 'Pixel', 'بكسل', (x) => { const n = Math.round(clamp(17 / x.w, 9, 32)); const d = ['', '']; x.cells(n, (cx, cy, v, s, t) => { if (v > 0.42) d[t ? 1 : 0] += `M${f(cx - s / 2)} ${f(cy - s / 2)}h${f(s - 1.6)}v${f(s - 1.6)}h${f(1.6 - s)}z`; }); return x.spin(`<path d="${d[0]}" fill="${x.p.ink}"/><path d="${d[1]}" fill="${x.p.ink2}"/>`); }],
  ['beads', 'Beads', 'خرز', (x) => { const n = Math.round(clamp(15 / x.w, 9, 30)); const a = [[], []]; x.cells(n, (cx, cy, v, s, t) => { if (v > 0.4) a[t ? 1 : 0].push([cx, cy, s * 0.44]); }); return x.spin(`<path d="${dots(a[0])}" fill="${x.p.ink}"/><path d="${dots(a[1])}" fill="${x.p.ink2}"/>`); }],
  ['stipple', 'Stipple', 'تنقيط', (x) => { const a = []; const n = Math.round(clamp(36 / x.w, 22, 48)); x.cells(n, (cx, cy, v, s) => { const deep = (cy - 256 + x.reach) / (2 * x.reach); if (v > 0.5 && x.rnd() < 0.34 + deep * 0.62) a.push([cx + (x.rnd() - 0.5) * s, cy + (x.rnd() - 0.5) * s, s * (0.26 + x.rnd() * 0.26)]); }); return x.spin(`<path d="${dots(a)}" fill="${x.p.ink}"/>`) + x.line('m', x.p.ink, 4); }],
  ['stripe', 'Stripes', 'خطوط', (x) => { let d = ''; const s = 22 * x.w; for (let y = 256 - x.reach * 1.5; y < 256 + x.reach * 1.5; y += s) { const t = clamp((y - 256 + x.reach) / (2 * x.reach), 0, 1); d += `M0 ${f(y)}h512v${f(s * (0.86 - t * 0.5))}h-512z`; } return x.inside(`<path d="${d}" fill="${x.p.ink}"/>`); }],
  ['engrave', 'Engraved', 'محفور', (x) => { let a = ''; const s = 15 * x.w; for (let y = 6; y < 512; y += s) a += `M0 ${f(y)}Q128 ${f(y - 13)} 256 ${f(y)}T512 ${f(y)}`; return `<path d="${a}" fill="none" stroke="${x.p.lo}" stroke-width="2.4"/>` + x.inside(rect(x.p.t) + `<path d="${a}" fill="none" stroke="${x.p.ink}" stroke-width="${f(s * 0.66)}"/>`); }],
  ['hatch', 'Hatched', 'تظليل', (x) => { let a = ''; const s = 17 * x.w; for (let i = -512; i < 512; i += s) a += `M${f(i)} 512L${f(i + 512)} 0`; return x.inside(`<path d="${a}" stroke="${x.p.ink2}" stroke-width="${f(s * 0.36)}"/>`) + (x.art.b ? x.M('b', `fill="${x.p.ink}"`) : '') + x.line('m', x.p.ink, 8 * x.w); }],
  ['riso', 'Riso', 'ريزو', (x) => x.M('m', `fill="${x.p.acc}"`, 11 * x.w, 8 * x.w) + x.M('m', `fill="${x.p.ink2}" fill-opacity=".84"`, -8 * x.w, -6 * x.w) + (x.art.b ? x.M('b', `fill="${x.p.ink}" fill-opacity=".85"`, -8 * x.w, -6 * x.w) : '')],
  ['stencil', 'Stencil', 'استنسل', (x) => { const r = x.reach; const g = 13 * x.w; x.defs.push(`<mask id="${x.u}n" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512">${rect('#fff')}<path d="M${f(256 - r * 0.36 - g / 2)} 0h${f(g)}v512h${f(-g)}zM${f(256 + r * 0.36 - g / 2)} 0h${f(g)}v512h${f(-g)}z" fill="#000"/></mask>`); return `<g mask="url(#${x.u}n)">${x.fill(x.p.ink, x.p.ink2, x.p.ink2)}</g>`; }],
  ['slice', 'Sliced', 'شرائح', (x) => { const r = x.reach; const n = 5; const move = [-16, 12, -6, 20, -12]; let out = ''; for (let i = 0; i < n; i++) { const y = 256 - r * 1.5 + (i * r * 3) / n; x.defs.push(`<clipPath id="${x.u}c${i}"><rect x="-60" y="${f(y)}" width="632" height="${f((r * 3) / n - 5)}"/></clipPath>`); out += `<g clip-path="url(#${x.u}c${i})">${x.fill(x.p.ink, x.p.ink2, x.p.ink2, move[i] * x.w, 0)}</g>`; } return out; }],
  ['fold', 'Folded', 'مطوي', (x) => x.fill(x.p.ink, x.p.ink2, x.p.ink2) + x.inside(`<path d="M256 0H512V512H256Z" fill="${x.p.lo}" fill-opacity=".34"/><path d="M256 0L${f(256 + x.reach)} 512H256Z" fill="${x.p.lo}" fill-opacity=".22"/>`)],
  ['knock', 'Badge', 'شارة', (x) => `<circle cx="256" cy="256" r="${f(x.reach * 1.42)}" fill="${x.p.ink}"/>` + x.fill(x.p.t, x.p.ink2, x.p.ink2)],
  ['cut', 'Cut paper', 'قص ورق', (x) => x.M('m', `fill="${x.p.lo}"`, 16 * x.w, 22 * x.w) + x.M('m', `fill="${x.p.ink2}"`, 8 * x.w, 11 * x.w) + x.fill(x.p.ink, x.p.ink2, x.p.lo)],
  ['long', 'Long shadow', 'ظل طويل', (x) => x.run(4, 6, x.p.lo) + x.fill(x.p.ink, x.p.ink2, x.p.ink2)],
  ['block', 'Block', 'مجسّم', (x) => x.run(Math.max(1, Math.round(2.4 * x.w)), 4, x.p.ink) + x.fill(x.p.hi, x.p.ink2, x.p.lo) + x.line('m', x.p.ink, 7)],
  ['emboss', 'Embossed', 'بارز', (x) => x.M('m', `fill="${x.p.lo}"`, 6 * x.w, 7 * x.w) + x.M('m', `fill="${x.p.hi}"`, -5 * x.w, -6 * x.w) + x.fill(x.p.t, x.p.t2, x.p.t2)],
  ['clay', 'Clay', 'صلصال', (x) => { const b = x.blur(13); return `<g${b} opacity=".55">${x.M('m', `fill="${x.p.ink}"`, 8, 26)}</g>` + x.line('m', x.p.ink2, 20 * x.w) + x.fill(x.p.ink2, x.p.ink, x.p.lo) + x.inside(`<g${b} opacity=".75">${x.line('m', x.p.hi, 24, 14, 20)}</g>`); }],
  ['glass', 'Glass', 'زجاج', (x) => `<g${x.blur(16)} opacity=".5">${x.M('m', `fill="${x.p.lo}"`, 0, 18)}</g>` + x.M('m', `fill="${x.fade('g2', x.p.ink, x.p.hi, 0.2, 1, 0.86, 0.34)}"`) + (x.art.b ? x.M('b', `fill="${x.p.lo}" fill-opacity=".4"`) : '') + x.line('m', x.p.ink, 3.5 * x.w)],
  ['sticker', 'Sticker', 'ملصق', (x) => `<g${x.blur(9)} opacity=".5">${x.line('m', x.p.lo, 54 * x.w, 3, 12)}</g>` + x.M('m', `fill="#f8f6ef" stroke="#f8f6ef" stroke-width="${f((52 * x.w) / x.k)}" stroke-linejoin="round"`) + x.fill(lchHex(0.42, x.look.chroma * 1.3, x.p.hue), lchHex(0.62, x.look.chroma * 1.5, x.p.hue), lchHex(0.74, x.look.chroma * 1.2, x.p.hue))],
  ['true', 'Own colours', 'ألوانه الأصلية', (x) => { const c = x.art.colours; return x.fill(c[0], c[1], c[2]); }],
  ['photo', 'Original art', 'الأصل كما هو', (x) => photo(x)],
  ['quiet', 'Original, muted', 'الأصل بهدوء', (x) => { x.defs.push(`<filter id="${x.u}q" color-interpolation-filters="sRGB"><feColorMatrix type="saturate" values="${f(clamp(x.look.chroma * 7, 0, 1))}"/></filter>`); return photo(x, ` filter="url(#${x.u}q)"`); }]
];

const rays = (n) => { let d = ''; for (let i = 0; i < n; i++) { const a = (i * 2 * Math.PI) / n; const b = a + Math.PI / n; d += `M256 256L${f(256 + 400 * Math.cos(a))} ${f(256 + 400 * Math.sin(a))}L${f(256 + 400 * Math.cos(b))} ${f(256 + 400 * Math.sin(b))}Z`; } return d; };
const lattice = (step) => { let d = ''; for (let i = step; i < 512; i += step) d += `M${i} 0V512M0 ${i}H512`; return d; };

export const TILES = [
  ['flat', 'Flat', 'سادة', (x) => rect(x.p.t)],
  ['fade', 'Fade', 'تدرّج', (x) => rect(x.fade('t1', x.p.hi, x.p.t2, 0.5, 1))],
  ['glow', 'Glow', 'توهّج', (x) => rect(x.p.t2) + rect(x.pool('t2', x.p.hi, x.p.t2, 200, 150, 380))],
  ['bloom', 'Bloom', 'أضواء', (x) => rect(x.p.t2) + `<g${x.blur(38)}><circle cx="130" cy="120" r="150" fill="${x.p.hi}"/><circle cx="400" cy="400" r="150" fill="${x.p.acc}" fill-opacity=".55"/></g>`],
  ['split', 'Split', 'نصفان', (x) => rect(x.p.t) + `<path d="M512 0V512H0Z" fill="${x.p.t2}"/>`],
  ['horizon', 'Horizon', 'أفق', (x) => rect(x.p.t) + `<circle cx="256" cy="330" r="190" fill="${x.p.hi}"/><path d="M0 346H512V512H0Z" fill="${x.p.t2}"/>`],
  ['rays', 'Rays', 'أشعة', (x) => rect(x.p.t) + `<path d="${rays(14)}" fill="${x.p.t2}"/>`],
  ['rings', 'Rings', 'حلقات', (x) => rect(x.p.t) + [330, 262, 194, 126].map((r, i) => `<circle cx="256" cy="256" r="${r}" fill="${i % 2 ? x.p.t : x.p.t2}"/>`).join('')],
  ['waves', 'Waves', 'أمواج', (x) => { let d = ''; for (let y = 20; y < 540; y += 38) d += `M-10 ${y}q44 -30 87 0t87 0 87 0 87 0 87 0 87 0 87 0`; return rect(x.p.t) + `<path d="${d}" fill="none" stroke="${x.p.t2}" stroke-width="10"/>`; }],
  ['grid', 'Grid', 'شبكة', (x) => rect(x.p.t) + `<path d="${lattice(32)}" stroke="${x.p.hi}" stroke-width="1.6" stroke-opacity=".7"/><path d="${lattice(128)}" stroke="${x.p.hi}" stroke-width="3"/>`],
  ['dots', 'Dots', 'نقاط', (x) => { const a = []; for (let y = 16; y < 512; y += 40) for (let q = 16; q < 512; q += 40) a.push([q, y, 6]); return rect(x.p.t) + `<path d="${dots(a)}" fill="${x.p.t2}"/>`; }],
  ['check', 'Checks', 'مربعات', (x) => { let d = ''; for (let j = 0; j < 8; j++) for (let i = j % 2; i < 8; i += 2) d += `M${i * 64} ${j * 64}h64v64h-64z`; return rect(x.p.t) + `<path d="${d}" fill="${x.p.t2}"/>`; }],
  ['frame', 'Frame', 'برواز', (x) => rect(x.p.t) + (x.shape ? `<path d="${x.shape}" transform="translate(28 28) scale(.890625)" fill="none" stroke="${x.p.ink2}" stroke-width="7"/>` : '')],
  ['edge', 'Rim', 'حافة', (x) => rect(x.p.ink2) + (x.shape ? `<path d="${x.shape}" transform="translate(20 20) scale(.921875)" fill="${x.p.lo}"/><path d="${x.shape}" transform="translate(30 30) scale(.8828125)" fill="${x.p.t}"/>` : '')],
  ['own', 'Its own colour', 'لونه الأصلي', (x) => { const g = x.art.ground; return g ? rect(x.fade('t3', g[0], g[1], 1, 1)) : rect(x.p.t); }]
];

export const FINISHES = [
  ['none', 'Clean', 'نظيف', () => ''],
  ['dust', 'Print dust', 'غبار طباعة', (x) => { const a = []; const b = []; for (let i = 0; i < 150; i++) (i % 2 ? a : b).push([x.rnd() * 512, x.rnd() * 512, 0.8 + x.rnd() ** 3 * 4.2]); return `<path d="${dots(a)}" fill="${x.p.t}" fill-opacity=".8"/><path d="${dots(b)}" fill="${x.p.lo}" fill-opacity=".4"/>`; }],
  ['gloss', 'Gloss', 'لمعة', () => '<ellipse cx="256" cy="20" rx="400" ry="210" fill="#fff" fill-opacity=".13"/>'],
  ['rim', 'Bright edge', 'حافة مضيئة', (x) => (x.shape ? `<path d="${x.shape}" fill="none" stroke="${x.fade('z1', '#ffffff', '#ffffff', 0, 1, 0.62, 0.06)}" stroke-width="13"/>` : '')],
  ['shade', 'Soft shade', 'ظل ناعم', (x) => rect(x.fade('z2', '#ffffff', x.p.lo, 0, 1, 0.16, 0.3))],
  ['scan', 'Scan lines', 'خطوط شاشة', (x) => { let d = ''; for (let y = 0; y < 512; y += 12) d += `M0 ${y}h512v4h-512z`; return `<path d="${d}" fill="${x.p.lo}" fill-opacity=".42"/>`; }],
  ['crease', 'Creased', 'أثر طيّ', () => '<path d="M256 0H512V512H256Z" fill="#000" fill-opacity=".07"/><path d="M0 256H512V512H0Z" fill="#000" fill-opacity=".05"/><path d="M255 0V512M0 255H512" stroke="#fff" stroke-opacity=".2" stroke-width="2.5"/>'],
  ['worn', 'Worn', 'مهترئ', (x) => { const a = []; for (let i = 0; i < 90; i++) { const q = x.rnd() * 512; const y = x.rnd() * 512; for (let j = 0; j < 3; j++) a.push([q + x.rnd() * 14, y + x.rnd() * 14, 0.8 + x.rnd() * 3.4]); } return `<path d="${dots(a)}" fill="${x.p.t}"/>`; }]
];

export const FAMILIES = [
  ['true', 'True to source', 'وفيّ للأصل'],
  ['flat', 'Flat', 'مسطّح'],
  ['line', 'Line', 'خطّي'],
  ['print', 'Print', 'طباعة'],
  ['depth', 'Depth', 'عمق'],
  ['scene', 'Backdrops', 'خلفيات']
];

export const STYLES = [
  ['faithful', 'Faithful', 'وفيّ', 'true', 'own', 'photo', 'none', 'mid'],
  ['reshape', 'Reshaped', 'بشكل جديد', 'true', 'own', 'photo', 'none', 'mid'],
  ['quiet', 'Quiet', 'هادئ', 'true', 'own', 'quiet', 'none', 'mid'],
  ['redraw', 'Redrawn', 'معاد رسمه', 'true', 'own', 'true', 'none', 'mid'],
  ['plate', 'Plate', 'لوح', 'flat', 'flat', 'solid', 'none', 'mid'],
  ['bone', 'Bone', 'عظم', 'flat', 'flat', 'solid', 'none', 'paper'],
  ['night', 'Night', 'ليل', 'flat', 'flat', 'solid', 'none', 'dark'],
  ['duo', 'Two tone', 'لونان', 'flat', 'flat', 'duo', 'none', 'light'],
  ['dusk', 'Dusk', 'غسق', 'flat', 'fade', 'fade', 'none', 'mid'],
  ['badge', 'Badge', 'شارة', 'flat', 'flat', 'knock', 'none', 'light'],
  ['fold', 'Folded', 'مطوي', 'flat', 'flat', 'fold', 'none', 'mid'],
  ['slice', 'Sliced', 'شرائح', 'flat', 'flat', 'slice', 'none', 'dark'],
  ['outline', 'Outline', 'إطار', 'line', 'flat', 'line', 'none', 'light'],
  ['inline', 'Inline', 'خط داخلي', 'line', 'flat', 'inline', 'none', 'dark'],
  ['echo', 'Echo', 'صدى', 'line', 'flat', 'echo', 'none', 'mid'],
  ['trio', 'Triple trace', 'أثر ثلاثي', 'line', 'flat', 'trio', 'none', 'paper'],
  ['blueprint', 'Blueprint', 'مخطط', 'line', 'grid', 'plan', 'none', 'dark'],
  ['stitch', 'Stitched', 'مطرّز', 'line', 'frame', 'stitch', 'none', 'light'],
  ['lamp', 'Lamp', 'مصباح', 'line', 'glow', 'lamp', 'none', 'dark'],
  ['halftone', 'Halftone', 'نقاط طباعة', 'print', 'flat', 'halftone', 'none', 'paper'],
  ['riso', 'Riso', 'ريزو', 'print', 'flat', 'riso', 'dust', 'paper'],
  ['engrave', 'Engraved', 'محفور', 'print', 'flat', 'engrave', 'none', 'light'],
  ['hatch', 'Hatched', 'تظليل', 'print', 'frame', 'hatch', 'none', 'paper'],
  ['stamp', 'Stamp', 'ختم', 'print', 'flat', 'knock', 'worn', 'paper'],
  ['stencil', 'Stencil', 'استنسل', 'print', 'flat', 'stencil', 'dust', 'mid'],
  ['stipple', 'Stipple', 'تنقيط', 'print', 'flat', 'stipple', 'none', 'light'],
  ['stripe', 'Stripes', 'خطوط', 'print', 'flat', 'stripe', 'none', 'mid'],
  ['pixel', 'Pixel', 'بكسل', 'print', 'flat', 'pixel', 'none', 'dark'],
  ['beads', 'Beads', 'خرز', 'print', 'dots', 'beads', 'none', 'light'],
  ['crt', 'Old screen', 'شاشة قديمة', 'print', 'glow', 'solid', 'scan', 'dark'],
  ['cut', 'Cut paper', 'قص ورق', 'depth', 'flat', 'cut', 'none', 'light'],
  ['long', 'Long shadow', 'ظل طويل', 'depth', 'flat', 'long', 'none', 'mid'],
  ['block', 'Block', 'مجسّم', 'depth', 'flat', 'block', 'none', 'light'],
  ['emboss', 'Embossed', 'بارز', 'depth', 'flat', 'emboss', 'none', 'mid'],
  ['clay', 'Clay', 'صلصال', 'depth', 'glow', 'clay', 'shade', 'light'],
  ['glass', 'Glass', 'زجاج', 'depth', 'bloom', 'glass', 'rim', 'mid'],
  ['sticker', 'Sticker', 'ملصق', 'depth', 'dots', 'sticker', 'none', 'mid'],
  ['coin', 'Coin', 'عملة', 'depth', 'rings', 'emboss', 'rim', 'mid'],
  ['rays', 'Rays', 'أشعة', 'scene', 'rays', 'solid', 'none', 'mid'],
  ['horizon', 'Horizon', 'أفق', 'scene', 'horizon', 'solid', 'none', 'light'],
  ['tide', 'Tide', 'مدّ', 'scene', 'waves', 'solid', 'none', 'dark'],
  ['enamel', 'Enamel', 'مينا', 'scene', 'edge', 'solid', 'gloss', 'dark'],
  ['half', 'Half and half', 'نصف ونصف', 'scene', 'split', 'duo', 'none', 'light'],
  ['postcard', 'Postcard', 'بطاقة', 'scene', 'horizon', 'cut', 'crease', 'paper']
];

export const styleLook = (id) => {
  const s = STYLES.find((q) => q[0] === id);
  return { style: id, tile: s[4], mark: s[5], fin: s[6], tone: s[7] };
};

const known = (list, id, fallback) => (list.some((q) => q[0] === id) ? id : fallback);
const within = (v, a, b, fallback) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, a, b) : fallback);

export const cleanLook = (raw) => {
  const d = DEFAULT_LOOK;
  const r = raw && typeof raw === 'object' ? raw : {};
  return {
    style: known(STYLES, r.style, 'custom'),
    mark: known(MARKS, r.mark, d.mark),
    tile: known(TILES, r.tile, d.tile),
    fin: known(FINISHES, r.fin, d.fin),
    tone: known(TONES, r.tone, d.tone),
    shape: known(SHAPES, r.shape, d.shape),
    hue: r.hue === null || r.hue === undefined ? null : within(r.hue, 0, 360, null),
    turn: within(r.turn, -180, 180, 0),
    chroma: within(r.chroma, 0, 0.16, d.chroma),
    light: within(r.light, -0.15, 0.15, 0),
    size: within(r.size, 0.3, 0.9, d.size),
    rot: within(r.rot, -180, 180, 0),
    weight: within(r.weight, 0.5, 2, 1)
  };
};

const open = (size) => `<svg xmlns="http://www.w3.org/2000/svg"${size ? ` width="${size}" height="${size}"` : ''} viewBox="0 0 512 512">`;

export const original = (icon, size) => open(size) + `<image href="${icon.data}" width="512" height="512"/></svg>`;

export const render = (icon, look, { size = 0, bleed = false } = {}) => {
  if (!icon.art || look.style === 'faithful') return original(icon, size);
  const uid = 'h' + hash(icon.id).toString(36) + '-';
  const x = context(icon, bleed ? { ...look, size: look.size * 0.82 } : look, uid);
  const part = (list, id) => list.find((q) => q[0] === id)[3](x);
  const tile = x.shape ? part(TILES, look.tile) : '';
  const mark = part(MARKS, look.mark);
  const fin = x.shape ? part(FINISHES, look.fin) : '';
  const path = (id, d) => (d ? `<path id="${uid}${id}" fill-rule="evenodd" clip-rule="evenodd" d="${d}"/>` : '');
  const clip = x.shape && !bleed;
  const defs = path('m', x.art.m) + path('b', x.art.b) + path('c', x.art.c) + `<clipPath id="${uid}k">${x.M('m', '')}</clipPath>` + (clip ? `<clipPath id="${uid}s"><path d="${x.shape}"/></clipPath>` : '') + x.defs.join('');
  return open(size) + `<defs>${defs}</defs><g${clip ? ` clip-path="url(#${uid}s)"` : ''}>${tile}${mark}${fin}</g></svg>`;
};
