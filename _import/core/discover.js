import { utf8, text, errText } from './runtime.js';

export const decodeDataUri = (uri) => {
  const m = /^data:([^,]*),([\s\S]*)$/i.exec(uri);
  if (!m) return null;
  if (/;base64$/i.test(m[1])) {
    const bin = atob(m[2].replace(/\s+/g, ''));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  try {
    return utf8(decodeURIComponent(m[2]));
  } catch {
    return utf8(m[2]);
  }
};

export const resolveHref = (href, base) => {
  if (/^data:/i.test(href)) return href;
  try {
    return new URL(href, base).href;
  } catch {
    return null;
  }
};

export const sizeScore = (sizes) => {
  if (!sizes) return 0;
  if (/\bany\b/i.test(sizes)) return 1e6;
  let best = 0;
  for (const m of String(sizes).matchAll(/(\d+)\s*[x×]\s*(\d+)/gi)) best = Math.max(best, Number(m[1]) * Number(m[2]));
  return best;
};

export const bySize = (a, b) => sizeScore(b.sizes) - sizeScore(a.sizes);

export const iconKind = (l) => {
  const h = l.href.toLowerCase();
  const pathPart = h.startsWith('data:') ? '' : h.split(/[?#]/)[0];
  if (l.type.includes('svg') || h.startsWith('data:image/svg') || pathPart.endsWith('.svg')) return 'svg';
  if (l.type.includes('x-icon') || l.type.includes('microsoft.icon') || h.startsWith('data:image/x-icon') || h.startsWith('data:image/vnd.microsoft') || pathPart.endsWith('.ico')) return 'ico';
  return 'png';
};

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unescapeAttr = (v) =>
  v.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });

const parseAttrs = (src) => {
  const attrs = {};
  const re = /([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m;
  while ((m = re.exec(src))) {
    const name = m[1].toLowerCase();
    if (name in attrs) continue;
    attrs[name] = unescapeAttr(m[2] ?? m[3] ?? m[4] ?? '');
  }
  return attrs;
};

const OPAQUE = new Set(['script', 'style', 'template', 'noscript', 'textarea', 'title']);
const TAG = /<([a-z][a-z0-9:-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/iy;
const CLOSERS = Object.fromEntries([...OPAQUE].map((name) => [name, new RegExp('</' + name + '\\s*>', 'gi')]));

export const scanTags = (html, names) => {
  const src = String(html);
  const found = [];
  let i = 0;
  while (i < src.length) {
    const lt = src.indexOf('<', i);
    if (lt < 0) break;
    if (src.startsWith('<!--', lt)) {
      const end = src.indexOf('-->', lt + 4);
      i = end < 0 ? src.length : end + 3;
      continue;
    }
    TAG.lastIndex = lt;
    const m = TAG.exec(src);
    if (!m) {
      i = lt + 1;
      continue;
    }
    const name = m[1].toLowerCase();
    i = TAG.lastIndex;
    if (names.includes(name)) found.push(m[2]);
    if (OPAQUE.has(name)) {
      const closer = CLOSERS[name];
      closer.lastIndex = i;
      i = closer.exec(src) ? closer.lastIndex : src.length;
    }
  }
  return found;
};

export const readLinks = (html) =>
  scanTags(html, ['link']).flatMap((tag) => {
    const a = parseAttrs(tag);
    if (!a.href || !a.href.trim()) return [];
    return [{ rel: (a.rel || '').toLowerCase().split(/\s+/).filter(Boolean), href: a.href.trim(), sizes: a.sizes || '', type: (a.type || '').toLowerCase() }];
  });

export const readMetas = (html) => {
  const metas = {};
  for (const tag of scanTags(html, ['meta'])) {
    const a = parseAttrs(tag);
    const key = (a.name || a.property || '').toLowerCase();
    if (key && a.content && a.content.trim() && !(key in metas)) metas[key] = a.content.trim();
  }
  return metas;
};

export const readBaseHref = (html, pageUrl) => {
  const [tag] = scanTags(html, ['base']);
  if (tag === undefined) return pageUrl;
  const a = parseAttrs(tag);
  return a.href ? resolveHref(a.href, pageUrl) || pageUrl : pageUrl;
};

export const WELL_KNOWN = ['/apple-touch-icon.png', '/apple-touch-icon-precomposed.png', '/favicon.svg', '/favicon.png', '/icon.png', '/icon.svg', '/logo192.png'];

export const candidateGroups = (links, base, errors, io, metas = {}, { probe = true, forceWellKnown = () => false } = {}) => {
  const make = (type, list, from = base) =>
    list
      .map((l) => ({ type, href: resolveHref(l.href, from) }))
      .filter((c, i, arr) => c.href && arr.findIndex((x) => x.href === c.href) === i);
  const iconLinks = links.filter((l) => l.rel.includes('icon'));
  const apple = links.filter((l) => l.rel.some((r) => r === 'apple-touch-icon' || r === 'apple-touch-icon-precomposed')).sort(bySize);
  const svg = iconLinks.filter((l) => iconKind(l) === 'svg').sort(bySize);
  const png = iconLinks.filter((l) => iconKind(l) === 'png').sort(bySize);
  const ico = iconLinks.filter((l) => iconKind(l) === 'ico').sort(bySize);

  const manifest = async () => {
    const l = links.find((x) => x.rel.includes('manifest'));
    if (!l) return [];
    const href = resolveHref(l.href, base);
    if (!href) return [];
    try {
      let body;
      if (href.startsWith('data:')) body = text(decodeDataUri(href));
      else {
        const res = await io.fetchBytes(href);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        body = text(res.bytes);
      }
      const json = JSON.parse(body);
      const mbase = href.startsWith('data:') ? base : href;
      const icons = (Array.isArray(json.icons) ? json.icons : []).filter((i) => i && typeof i.src === 'string').sort(bySize);
      return make('manifest', icons.map((i) => ({ href: i.src })), mbase);
    } catch (e) {
      errors.push('manifest: ' + errText(e));
      if (io.attempt) io.attempt({ type: 'manifest', href: href.startsWith('data:') ? href.slice(0, 60) : href, status: 'failed', reason: errText(e) });
      return [];
    }
  };

  const fallback = async () => {
    try {
      return [{ type: 'favicon.ico', href: new URL('/favicon.ico', base).href }];
    } catch {
      return [];
    }
  };

  const maskIcons = links.filter((l) => l.rel.includes('mask-icon'));
  const tile = async () => (metas['msapplication-tileimage'] ? make('tile-image', [{ href: metas['msapplication-tileimage'] }]) : []);
  const wellKnown = async () => {
    if (!probe || ((iconLinks.length || apple.length) && !forceWellKnown())) return [];
    try {
      return make('well-known', WELL_KNOWN.map((p) => ({ href: new URL(p, base).href })));
    } catch {
      return [];
    }
  };
  const og = async () => (metas['og:image'] ? make('og-image', [{ href: metas['og:image'] }]).map((c) => ({ ...c, square: true })) : []);

  return [
    async () => make('apple-touch-icon', apple),
    async () => make('svg', svg),
    async () => make('png', png),
    manifest,
    async () => make('ico', ico),
    fallback,
    async () => make('mask-icon', maskIcons),
    tile,
    wellKnown,
    og
  ];
};

export const loadHref = async (href, io) => {
  if (href.startsWith('data:')) return decodeDataUri(href);
  const res = await io.fetchBytes(href);
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.bytes;
};
