import { unzipSync } from 'fflate';
import { encodeImage } from '../core/encode.js';
import { configureRuntime, runHarvest, zipFiles, readHead, urlIdentity, netlifyProtection, headersReader, errText } from '../core/index.js';
import { cacheGet, cachePut, cacheTouch, cacheFresh } from './cache.js';
import { siteMark } from './site-marks.js';

const FETCH_TIMEOUT = 20000;
let wasmBase = './wasm/';
configureRuntime({
  wasmSource: async (id) => {
    const res = await fetch(wasmBase + id + '.wasm');
    if (!res.ok) throw new Error('could not load ' + id + '.wasm');
    return res.arrayBuffer();
  },
  fontSource: async () => {
    const res = await fetch(wasmBase.replace(/wasm\/$/, '') + 'fonts/readex-pro-text.ttf');
    if (!res.ok) throw new Error('could not load the text font');
    return res.arrayBuffer();
  }
});

let knownIndex = null;
let knownUrls = null;
let settings = { proxyUrl: '', proxyToken: '' };
let revalidate = false;

const makeIo = () => ({
  fetchBytes: async (url, options = {}) => {
    if (!settings.proxyUrl) {
      let res;
      try {
        res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(FETCH_TIMEOUT) });
      } catch (err) {
        if (err && err.name === 'TimeoutError') {
          const e = new Error('timed out after ' + FETCH_TIMEOUT / 1000 + ' seconds');
          e.timeout = true;
          throw e;
        }
        const e = new Error('needs the fetch proxy: this site does not allow direct browser access');
        e.fatal = true;
        throw e;
      }
      const bytes = options.head && res.body ? await readHead(res.body) : new Uint8Array(await res.arrayBuffer());
      return { ok: res.ok, status: res.status, url: res.url || url, bytes, mitigated: null, protection: netlifyProtection(res.status, headersReader(res.headers)) };
    }
    const target = settings.proxyUrl + (settings.proxyUrl.includes('?') ? '&' : '?') + 'url=' + encodeURIComponent(url) + (options.head ? '&mode=head' : '');
    const cacheKey = url + (options.head ? '#head' : '');
    const hit = await cacheGet(cacheKey);
    const served = (entry) => ({ ok: true, status: entry.status, url: entry.url, bytes: entry.bytes, mitigated: null, protection: null, cached: true });
    if (hit && !revalidate && cacheFresh(hit)) {
      cacheTouch(hit);
      return served(hit);
    }
    const conditional = {};
    if (hit && hit.etag) conditional['if-none-match'] = hit.etag;
    else if (hit && hit.lastModified) conditional['if-modified-since'] = hit.lastModified;
    let res;
    try {
      res = await fetch(target, { headers: { ...(settings.proxyToken ? { 'x-studio-token': settings.proxyToken } : {}), ...conditional }, signal: AbortSignal.timeout(FETCH_TIMEOUT) });
    } catch (err) {
      if (err && err.name === 'TimeoutError') {
        const e = new Error('the proxy did not answer within ' + FETCH_TIMEOUT / 1000 + ' seconds');
        e.timeout = true;
        throw e;
      }
      const e = new Error('could not reach the proxy');
      e.fatal = true;
      throw e;
    }
    if (res.status === 401) {
      const e = new Error(settings.proxyToken ? 'the proxy rejected the access token' : 'the proxy needs an access token for this site, and serves only the known sites without one; add a proxy address and access token in Settings');
      e.fatal = true;
      throw e;
    }
    if (res.status === 429 && !res.headers.get('x-upstream-status')) {
      const e = new Error('the proxy rate limit was reached, wait ' + (res.headers.get('retry-after') || 'a minute') + ' seconds and run again');
      e.fatal = true;
      throw e;
    }
    if (!res.headers.get('x-upstream-status')) {
      let why = 'HTTP ' + res.status;
      try {
        why = (await res.json()).error || why;
      } catch {}
      const e = new Error('proxy: ' + why);
      if (res.status === 504) e.timeout = true;
      throw e;
    }
    const upstream = Number(res.headers.get('x-upstream-status')) || res.status;
    if (upstream === 304 && hit) {
      cacheTouch(hit);
      return served(hit);
    }
    const bytes = new Uint8Array(await res.arrayBuffer());
    const out = { ok: upstream >= 200 && upstream < 300, status: upstream, url: res.headers.get('x-upstream-url') || url, bytes, mitigated: res.headers.get('x-vercel-mitigated'), protection: res.headers.get('x-upstream-protection') };
    if (out.ok && !out.mitigated && !out.protection && bytes.length) {
      cachePut({ key: cacheKey, status: upstream, url: out.url, etag: res.headers.get('x-upstream-etag') || null, lastModified: res.headers.get('x-upstream-last-modified') || null, bytes });
    }
    return out;
  },
  readLocal: async () => null,
  readKnown: async (key, url) => {
    const root = wasmBase.replace(/wasm\/$/, '');
    const base = root + 'known/';
    knownIndex ||= fetch(base + 'index.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
    knownUrls ||= fetch(base + 'urls.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
    const file = (await knownIndex)[key] || (url && (await knownUrls)[urlIdentity(url)]);
    if (!file) return url && !settings.proxyUrl ? siteMark(url, root) : null;
    const res = await fetch(base + file);
    return res.ok ? { bytes: new Uint8Array(await res.arrayBuffer()), file: 'known/' + file } : null;
  },
  readOverride: async () => {
    throw new Error('overrides are not available in the browser');
  },
  readOutput: async () => null
});

const readSet = (files) => {
  const set = {};
  for (const [name, bytes] of Object.entries(files)) {
    for (const [path, data] of /\.zip$/i.test(name) ? Object.entries(unzipSync(bytes)) : [[name, bytes]]) set[path.split('/').pop()] = data;
  }
  if (!set['manifest.v2.json']) throw new Error('manifest.v2.json is missing');
  const manifest = JSON.parse(new TextDecoder().decode(set['manifest.v2.json']));
  if (!manifest || !manifest.icons) throw new Error('manifest.v2.json has no icons');
  const missing = [manifest.atlas, manifest.glyphAtlas, manifest.glyphSprite].filter(Boolean).map((p) => p.file.split('/').pop()).filter((n) => !set[n]);
  if (missing.length) throw new Error('missing ' + missing.join(', '));
  return { set, icons: manifest.icons };
};

const handlers = {
  async encode(p) {
    const bytes = await encodeImage({ data: p.data, width: p.size, height: p.size }, { format: p.type, quality: 90, lossless: false });
    return { value: bytes, transfer: [bytes.buffer] };
  },

  async inspect(p) {
    const list = Object.values(readSet(p.files).icons);
    const kept = Object.fromEntries(Object.entries(readSet(p.files).icons).filter(([, i]) => i.locked && i.tint).map(([key, i]) => [key, i.tint[0]]));
    return { icons: list.length, locked: list.filter((i) => i.locked).length, kept };
  },

  async launcher(p, post) {
    const previous = p.previous ? readSet(p.previous) : { set: {}, icons: {} };
    const colours = Object.entries(p.colours || {});
    const released = colours.filter(([, hex]) => !hex).map(([key]) => key);
    if (p.previous && released.length) {
      const manifest = JSON.parse(new TextDecoder().decode(previous.set['manifest.v2.json']));
      for (const icon of released.map((key) => manifest.icons[key]).filter((i) => i && i.locked)) Object.assign(icon, { locked: false, tint: icon.sourceTint || icon.tint });
      previous.set['manifest.v2.json'] = new TextEncoder().encode(JSON.stringify(manifest));
    }
    const io = makeIo();
    io.readOutput = async (name) => previous.set[name] || null;
    const root = wasmBase.replace(/wasm\/$/, '');
    const shipped = await fetch(root + 'source-pins.json').then((r) => (r.ok ? r.json() : {}));
    const own = Object.entries(p.pins || {});
    const pins = { ...shipped, ...Object.fromEntries(own.map(([key, href]) => [key, { href }])) };
    const keys = p.targets.map((t) => t.key);
    const result = await runHarvest(
      { targets: p.targets, overrides: {}, pins, adjust: {}, launcherIds: keys },
      { profile: 'launcher', target: p.target, colours: Object.fromEntries(colours.filter(([, hex]) => hex)), onTarget: async (r) => post({ progress: { key: r.key } }) },
      io
    );
    const { gate, files } = result.export;
    const made = gate.ok ? JSON.parse(new TextDecoder().decode(files['manifest.v2.json'])).icons : {};
    const items = result.report.items;
    const zip = gate.ok ? zipFiles(files, 'icons/') : null;
    const value = {
      gate,
      zip,
      count: Object.keys(made).length,
      lost: gate.ok ? [...new Set([...keys, ...Object.keys(previous.icons)])].filter((k) => !made[k]) : [],
      missed: own.map(([key]) => key).filter((key) => !items.some((i) => i.key === key && i.source && i.source.type === 'pinned')),
      stale: items.filter((i) => i.status === 'stale').length,
      copies: items.filter((i) => i.source && i.source.type === 'bundled').length
    };
    return { value, transfer: zip ? [zip.buffer] : [] };
  },

  async configure(p) {
    if (p.wasmBase) wasmBase = p.wasmBase;
    settings = { ...settings, ...(p.settings || {}) };
    return { ok: true };
  }
};

self.onmessage = async (event) => {
  const { id, type, payload } = event.data;
  const post = (extra, transfer = []) => self.postMessage({ id, ...extra }, transfer);
  try {
    const out = await handlers[type](payload || {}, (e) => post(e));
    const value = out && out.value !== undefined ? out.value : out;
    post({ done: true, value }, out && out.transfer ? out.transfer : []);
  } catch (e) {
    post({ done: true, error: errText(e) });
  }
};
