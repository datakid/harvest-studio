import { readFihrist, readLauncher } from './data.js';
import { say } from './text.js';

const web = (u) => typeof u === 'string' && /^https?:\/\/\S+$/i.test(u);
const host = (u) => new URL(u).hostname.replace(/^www\./, '').replace(/\.(vercel|netlify)\.app$|\.[a-z]+$/, '');

const walk = (node, name, out, listed) => {
  if (Array.isArray(node)) return node.forEach((n) => walk(n, name, out, true));
  if (listed && web(node)) return out.push({ url: node, name: null });
  if (!node || typeof node !== 'object') return;
  const own = [node.title, node.name, node.label, node.en, node.id].find((v) => typeof v === 'string') || name;
  if (web(node.url)) out.push({ url: node.url, name: own });
  Object.values(node).forEach((v) => walk(v, own, out, false));
};

const rows = (raw) => {
  const known = raw?.categories ? readLauncher(raw, () => 160) : raw?.tools ? readFihrist(raw) : null;
  if (known) return known.icons.filter((i) => web(i.url)).map((i) => ({ url: i.url, name: [say(i.name), say(i.part)].filter(Boolean).join(' ') }));
  const out = [];
  walk(raw, null, out, false);
  return out;
};

export const readList = (texts) => {
  const found = new Map();
  for (const { url, name } of texts.flatMap((text) => rows(JSON.parse(text)))) {
    const at = new URL(url).href;
    if (!found.has(at)) found.set(at, { url: at, name: name || host(at) });
  }
  if (!found.size) throw new Error('empty');
  return [...found.values()];
};
