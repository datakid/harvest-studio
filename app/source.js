import { analyse, N } from './engine.js';
import { loadImage } from './export.js';

const TYPES = { svg: 'image/svg+xml', png: 'image/png', ico: 'image/x-icon', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif' };
const waiting = new Map();
const pool = [];
let ticket = 0;
let turn = 0;

const crew = () => {
  if (pool.length) return pool;
  const count = Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) - 1));
  for (let i = 0; i < count; i++) {
    try {
      const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
      w.onmessage = ({ data }) => {
        const job = waiting.get(data.id);
        waiting.delete(data.id);
        if (job) job.done(data.art);
      };
      w.onerror = () => {
        w.dead = true;
        for (const [id, job] of waiting)
          if (job.w === w) {
            waiting.delete(id);
            job.done(analyse(job.px, N));
          }
      };
      pool.push(w);
    } catch {
      break;
    }
  }
  return pool;
};

const study = (px) => {
  const live = crew().filter((w) => !w.dead);
  if (!live.length) return Promise.resolve(analyse(px, N));
  return new Promise((done) => {
    const w = live[turn++ % live.length];
    const id = ++ticket;
    waiting.set(id, { done, px, w });
    w.postMessage({ id, buffer: px.buffer });
  });
};

const digest = async (data) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-1', data)), (v) => v.toString(16).padStart(2, '0')).join('');

let memory = null;
const open = () =>
  (memory ||= (async () => {
    const code = await (await fetch(new URL('./engine.js', import.meta.url))).arrayBuffer();
    const name = 'art-' + (await digest(code));
    for (const old of await caches.keys()) if (old.startsWith('art-') && old !== name) await caches.delete(old);
    return caches.open(name);
  })().catch(() => null));

const recall = async (px) => {
  const shelf = await open();
  const key = shelf && '/art/' + (await digest(px));
  const hit = shelf && (await shelf.match(key).catch(() => null));
  if (hit) {
    const art = await hit.json();
    return { ...art, grid: Uint8Array.from(art.grid), tint: Uint8Array.from(art.tint) };
  }
  const art = await study(px);
  if (shelf && art) shelf.put(key, new Response(JSON.stringify({ ...art, grid: Array.from(art.grid), tint: Array.from(art.tint) }))).catch(() => {});
  return art;
};

const square = (img, size) => {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const w = img.naturalWidth || size;
  const h = img.naturalHeight || size;
  const k = size / Math.max(w, h);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, (size - w * k) / 2, (size - h * k) / 2, w * k, h * k);
  return c;
};

const sizedSvg = (text) => {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  const root = doc.documentElement;
  if (root.nodeName !== 'svg' || doc.querySelector('parsererror')) throw new Error('svg');
  const box = (root.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
  const w = box.length === 4 ? box[2] : parseFloat(root.getAttribute('width')) || 512;
  const h = box.length === 4 ? box[3] : parseFloat(root.getAttribute('height')) || 512;
  if (box.length !== 4) root.setAttribute('viewBox', `0 0 ${w} ${h}`);
  const k = 512 / Math.max(w, h);
  root.setAttribute('width', w * k);
  root.setAttribute('height', h * k);
  return new XMLSerializer().serializeToString(root).replace(/prefers-color-scheme\s*:\s*dark/g, 'max-width:0px');
};

export const readBlob = async (blob, name = '') => {
  const ext = name.split('?')[0].split('.').pop().toLowerCase();
  const start = await blob.slice(0, 600).text();
  const isSvg = /<svg[\s>]/i.test(start) || ext === 'svg' || blob.type.includes('svg');
  let data;
  let svg = null;
  let img;
  if (isSvg) {
    svg = await blob.text();
    data = 'data:image/svg+xml,' + encodeURIComponent(sizedSvg(svg));
    img = await loadImage(data);
  } else {
    const url = URL.createObjectURL(new Blob([blob], { type: TYPES[ext] || blob.type || 'image/png' }));
    try {
      img = await loadImage(url);
      data = square(img, Math.min(512, Math.max(img.naturalWidth, img.naturalHeight))).toDataURL('image/png');
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  const px = square(img, N).getContext('2d').getImageData(0, 0, N, N).data;
  return { data, svg, art: await recall(px) };
};

const shelf = new Map();
const read = (path) => {
  if (!shelf.has(path))
    shelf.set(
      path,
      fetch(path)
        .then((r) => {
          if (!r.ok) throw new Error(String(r.status));
          return r.blob();
        })
        .then((b) => readBlob(b, path))
        .catch((e) => {
          shelf.delete(path);
          throw e;
        })
    );
  return shelf.get(path);
};

const DRAWN = {
  'config/known-icons/drug-list--full.png': 'drug-full',
  'config/known-icons/roi--express.png': 'roi-express',
  'app/icons/seam.svg': 'seam',
  'app/icons/entity-alt.svg': 'entity-alt',
  'app/icons/ledger-alt.ico': 'ledger-alt',
  'app/icons/bitshelf.svg': 'bitshelf'
};

export const readFile = (path) =>
  DRAWN[path] ? Promise.all([read(path), read('app/glyphs/' + DRAWN[path] + '.svg')]).then(([got, drawn]) => ({ ...got, art: { ...got.art, hand: drawn.art } })) : read(path);

const fromDataUrl = (url) => {
  const cut = url.indexOf(',');
  const head = url.slice(5, cut);
  const body = url.slice(cut + 1);
  const type = head.split(';')[0] || 'image/png';
  if (!/;base64/i.test(head)) {
    let text = body;
    try {
      text = decodeURIComponent(body);
    } catch {
      text = body.replace(/%23/g, '#');
    }
    return new Blob([text], { type });
  }
  const raw = atob(decodeURIComponent(body).replace(/\s/g, ''));
  return new Blob([Uint8Array.from(raw, (c) => c.charCodeAt(0))], { type });
};

const reach = async (url, token, head) => {
  try {
    const r = await fetch('/api/fetch?url=' + encodeURIComponent(url) + (head ? '&mode=head' : ''), token ? { headers: { 'x-studio-token': token } } : {});
    if (r.ok && r.headers.get('x-upstream-status') === '200') return { blob: await r.blob(), url: r.headers.get('x-upstream-url') || url };
  } catch {
    ticket++;
  }
  const r = await fetch(url, { credentials: 'omit' });
  if (!r.ok) throw new Error(String(r.status));
  return { blob: await r.blob(), url: r.url || url };
};

const iconLinks = async (address, token) => {
  const page = await reach(address, token, true);
  const doc = new DOMParser().parseFromString(await page.blob.text(), 'text/html');
  const base = doc.querySelector('base[href]');
  const root = base ? new URL(base.getAttribute('href'), page.url).href : page.url;
  const list = [...doc.querySelectorAll('link[rel][href]')]
    .map((l) => {
      const rel = l.getAttribute('rel').toLowerCase();
      const href = l.getAttribute('href');
      const size = parseInt(l.getAttribute('sizes'), 10) || 0;
      const svg = /svg/.test(l.getAttribute('type') || '') || /\.svg(\?|$)/.test(href) || href.startsWith('data:image/svg');
      const score = !/icon/.test(rel) || /mask/.test(rel) ? -1 : svg ? 1000 : /apple/.test(rel) ? 500 : size;
      return { href, score };
    })
    .filter((l) => l.score >= 0)
    .sort((a, b) => b.score - a.score);
  list.push({ href: '/favicon.ico' }, { href: '/apple-touch-icon.png' }, { href: '/favicon.svg' });
  return { root, list };
};

export const siteIcons = async (address, token) => {
  const { root, list } = await iconLinks(address, token);
  const found = new Map();
  for (const { href } of list.filter((l) => !l.href.startsWith('data:'))) {
    try {
      const url = new URL(href, root).href;
      if (found.has(url)) continue;
      const blob = (await reach(url, token)).blob;
      if (/text\/html/.test(blob.type)) continue;
      const svg = /\.svg$/i.test(new URL(url).pathname);
      await readBlob(blob, new URL(url).pathname);
      found.set(url, { url, blob: svg ? new Blob([blob], { type: 'image/svg+xml' }) : blob });
    } catch {
      continue;
    }
  }
  return [...found.values()];
};

export const siteIcon = async (address, token) => {
  const { root, list } = await iconLinks(address, token);
  for (const { href } of list) {
    try {
      const url = href.startsWith('data:') ? href : new URL(href, root).href;
      const blob = href.startsWith('data:') ? fromDataUrl(href) : (await reach(url, token)).blob;
      if (/text\/html/.test(blob.type)) continue;
      const name = href.startsWith('data:') ? '' : new URL(url).pathname;
      const read = await readBlob(blob, name);
      return { blob, file: name, read };
    } catch {
      continue;
    }
  }
  throw new Error('none');
};

const db = () =>
  new Promise((resolve, reject) => {
    const r = indexedDB.open('hs:icons', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('icons', { keyPath: 'id' });
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });

const act = async (mode, run) => {
  const d = await db();
  return new Promise((resolve, reject) => {
    const tx = d.transaction('icons', mode);
    const q = run(tx.objectStore('icons'));
    tx.oncomplete = () => {
      d.close();
      resolve(q.result);
    };
    tx.onerror = tx.onabort = () => {
      d.close();
      reject(tx.error);
    };
  });
};

export const kept = {
  all: () => act('readonly', (s) => s.getAll()),
  put: (row) => act('readwrite', (s) => s.put(row)),
  drop: (id) => act('readwrite', (s) => s.delete(id))
};
