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

const BARE = /^(?:[\p{L}\p{N}-]+\.)+\p{L}[\p{L}\p{N}-]+(?::\d+)?(?:[/?#]\S*)?$/u;
const address = (word) => {
  if (!web(word) && !BARE.test(word)) return null;
  try {
    const url = new URL(web(word) ? word : 'https://' + word);
    return url.hostname.includes('.') ? url.href : null;
  } catch {
    return null;
  }
};

const readLine = (line) => {
  const out = [];
  const rest = line.replace(/\[([^\]]*)\]\(\s*([^\s)]+)[^)]*\)/g, (all, name, link) => {
    const url = address(link);
    if (!url) return all;
    out.push({ url, name: name.trim() });
    return ' ';
  });
  const before = [];
  const behind = [];
  const plain = [];
  for (const word of rest.split(/[\s,;،؛|<>"]+/)) {
    const url = address(word.replace(/^[(\[]+|[)\].:!?]+$/g, ''));
    if (url) plain.push({ url, name: null });
    else if (/[\p{L}\p{N}]/u.test(word) && !/^\d+[.)]$/.test(word)) (plain.length ? behind : before).push(word);
  }
  if (plain.length === 1) plain[0].name = (before.length ? before : behind).join(' ').replace(/[\s:–-]+$/, '').slice(0, 60);
  return [...out, ...plain];
};

export const readLinks = (text) => {
  if (/^\s*[[{]/.test(text)) {
    try {
      return { rows: readList([text]), bad: [] };
    } catch {
      text = String(text);
    }
  }
  const found = new Map();
  const bad = [];
  for (const line of text.split(/\r?\n/).map((v) => v.trim()).filter(Boolean)) {
    const got = readLine(line);
    if (!got.length) bad.push(line);
    for (const { url, name } of got) if (!found.has(url)) found.set(url, { url, name: name || host(url) });
  }
  return { rows: [...found.values()], bad };
};
