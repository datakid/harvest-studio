const FILLS = {
  google: '',
  youtube: 'ed0022',
  vimeo: '1686b0',
  soundcloud: 'f15208',
  apple: '161616',
  openai: '139875',
  reddit: 'ff4500',
  instagram: 'd82c74',
  facebook: '1877f2',
  x: '121212',
  discord: '5865f2',
  linear: '6256ec',
  gitlab: 'e55721',
  docker: '1080ca',
  cloudflare: 'ee8021',
  dribbble: 'db3976',
  framer: '2277ed',
  github: '191b1f',
  vercel: '111111',
  notion: '111111',
  figma: '',
  slack: '',
  spotify: ''
};

const ALIASES = { 'twitter.com': 'x', 'chatgpt.com': 'openai', 'notion.so': 'notion', 'linear.app': 'linear' };

export const markName = (url) => {
  let host;
  try {
    host = new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
  const labels = host.split('.');
  const name = ALIASES[labels.slice(-2).join('.')] || (labels.length > 1 && labels.at(-1) === 'com' ? labels.at(-2) : '');
  return Object.hasOwn(FILLS, name) ? name : null;
};

export const siteMark = async (url, base) => {
  const name = markName(url);
  if (!name) return null;
  const res = await fetch(base + 'marks/' + name + '.svg');
  if (!res.ok) return null;
  const svg = await res.text();
  const fill = FILLS[name];
  return { bytes: new TextEncoder().encode(fill ? svg.replace('<svg ', '<svg fill="#' + fill + '" ') : svg), file: 'marks/' + name + '.svg' };
};
