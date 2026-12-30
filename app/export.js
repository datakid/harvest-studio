import { client } from './launcher.js';
import { render, original } from './styles.js';

const enc = new TextEncoder();
const CRC = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC[i] = c >>> 0;
}
export const crc32 = (bytes) => {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

export const zip = (files, when = new Date()) => {
  const time = (when.getHours() << 11) | (when.getMinutes() << 5) | (when.getSeconds() >> 1);
  const date = ((when.getFullYear() - 1980) << 9) | ((when.getMonth() + 1) << 5) | when.getDate();
  const parts = [];
  const index = [];
  let at = 0;
  let indexSize = 0;
  for (const { name, bytes } of files) {
    const title = enc.encode(name);
    const sum = crc32(bytes);
    const head = new DataView(new ArrayBuffer(30));
    head.setUint32(0, 0x04034b50, true);
    head.setUint16(4, 20, true);
    head.setUint16(6, 0x0800, true);
    head.setUint16(10, time, true);
    head.setUint16(12, date, true);
    head.setUint32(14, sum, true);
    head.setUint32(18, bytes.length, true);
    head.setUint32(22, bytes.length, true);
    head.setUint16(26, title.length, true);
    const row = new DataView(new ArrayBuffer(46));
    row.setUint32(0, 0x02014b50, true);
    row.setUint16(4, 20, true);
    row.setUint16(6, 20, true);
    row.setUint16(8, 0x0800, true);
    row.setUint16(12, time, true);
    row.setUint16(14, date, true);
    row.setUint32(16, sum, true);
    row.setUint32(20, bytes.length, true);
    row.setUint32(24, bytes.length, true);
    row.setUint16(28, title.length, true);
    row.setUint32(42, at, true);
    parts.push(new Uint8Array(head.buffer), title, bytes);
    index.push(new Uint8Array(row.buffer), title);
    at += 30 + title.length + bytes.length;
    indexSize += 46 + title.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, indexSize, true);
  end.setUint32(16, at, true);
  return new Blob([...parts, ...index, new Uint8Array(end.buffer)], { type: 'application/zip' });
};

export const ico = (frames) => {
  const size = 6 + 16 * frames.length + frames.reduce((s, q) => s + q.bytes.length, 0);
  const out = new Uint8Array(size);
  const view = new DataView(out.buffer);
  view.setUint16(2, 1, true);
  view.setUint16(4, frames.length, true);
  let at = 6 + 16 * frames.length;
  frames.forEach((q, i) => {
    const p = 6 + 16 * i;
    out[p] = q.size >= 256 ? 0 : q.size;
    out[p + 1] = q.size >= 256 ? 0 : q.size;
    view.setUint16(p + 4, 1, true);
    view.setUint16(p + 6, 32, true);
    view.setUint32(p + 8, q.bytes.length, true);
    view.setUint32(p + 12, at, true);
    out.set(q.bytes, at);
    at += q.bytes.length;
  });
  return out;
};

export const svgUrl = (svg) => 'data:image/svg+xml,' + encodeURIComponent(svg);

export const loadImage = (src) =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image'));
    img.src = src;
  });

const encode = (canvas, type) =>
  new Promise((resolve, reject) =>
    canvas.toBlob(async (blob) => {
      if (!blob || blob.type !== type) return reject(new Error(type));
      resolve(new Uint8Array(await blob.arrayBuffer()));
    }, type, 0.94)
  );

export const raster = async (svgAt, size, type = 'image/png', back = null) => {
  const big = Math.max(size, 256);
  const img = await loadImage(svgUrl(svgAt(big)));
  await img.decode().catch(() => {});
  let canvas = document.createElement('canvas');
  canvas.width = canvas.height = big;
  let g = canvas.getContext('2d');
  if (back) {
    g.fillStyle = back;
    g.fillRect(0, 0, big, big);
  }
  g.drawImage(img, 0, 0, big, big);
  let now = big;
  while (now > size) {
    const next = Math.max(size, Math.ceil(now / 2));
    const small = document.createElement('canvas');
    small.width = small.height = next;
    g = small.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(canvas, 0, 0, next, next);
    canvas = small;
    now = next;
  }
  return encode(canvas, type);
};

const drawer = (icon, look, opts = {}) => (size) => render(icon, look, { ...opts, size });
const FAITHFUL = { style: 'faithful' };

export const svgFile = (icon, look, faithful) => {
  if (faithful || look.style === 'faithful') return icon.svg || original(icon);
  return render(icon, look);
};

export const pngOf = (icon, look, faithful, size) => raster(drawer(icon, faithful ? FAITHFUL : look), size);

const icoOf = async (at) => {
  const frames = [];
  for (const size of [16, 32, 48]) frames.push({ size, bytes: await raster(at, size) });
  return ico(frames);
};

const packFiles = async (icon, look, faithful, name, base) => {
  const at = drawer(icon, faithful ? FAITHFUL : look);
  const plain = faithful || look.style === 'faithful';
  const full = plain ? at : drawer(icon, look, { bleed: true });
  const manifest = {
    name,
    short_name: name,
    icons: [
      { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
      ...(plain ? [] : [{ src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }])
    ],
    display: 'standalone'
  };
  const head = ['<link rel="icon" href="/favicon.ico" sizes="48x48">', '<link rel="icon" href="/favicon.svg" type="image/svg+xml">', '<link rel="apple-touch-icon" href="/apple-touch-icon.png">', '<link rel="manifest" href="/site.webmanifest">', ''].join('\n');
  const files = [
    { name: base + 'favicon.svg', bytes: enc.encode(svgFile(icon, look, faithful)) },
    { name: base + 'favicon.ico', bytes: await icoOf(at) },
    { name: base + 'apple-touch-icon.png', bytes: await raster(full, 180, 'image/png', '#ffffff') },
    { name: base + 'icon-192.png', bytes: await raster(at, 192) },
    { name: base + 'icon-512.png', bytes: await raster(at, 512) },
    { name: base + 'site.webmanifest', bytes: enc.encode(JSON.stringify(manifest, null, 2) + '\n') },
    { name: base + 'head.html', bytes: enc.encode(head) }
  ];
  if (!plain) files.push({ name: base + 'icon-maskable-512.png', bytes: await raster(full, 512) });
  return files;
};

export const countFiles = (job) => {
  if (job.kind === 'pack') return job.icons.length * 7 + (job.faithful ? 0 : job.icons.filter((i) => job.look(i).style !== 'faithful').length);
  const per = (job.formats.has('svg') ? 1 : 0) + (job.formats.has('ico') ? 1 : 0) + ['png', 'webp', 'avif', 'jxl'].filter((t) => job.formats.has(t)).length * job.sizes.length;
  return job.icons.length * per;
};

const pixels = async (png, size) => {
  const bitmap = await createImageBitmap(new Blob([png], { type: 'image/png' }));
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.drawImage(bitmap, 0, 0, size, size);
  return g.getImageData(0, 0, size, size).data;
};

export const buildFiles = async (job, step, stopped) => {
  let encoder = null;
  const encode = async (at, size, type) => {
    if (type === 'png' || type === 'webp') return raster(at, size, 'image/' + type);
    encoder ||= client();
    return encoder.call('encode', { type, size, data: await pixels(await raster(at, size, 'image/png'), size) });
  };
  const files = [];
  const failed = [];
  for (let n = 0; n < job.icons.length; n++) {
    if (stopped()) {
      if (encoder) encoder.stop();
      return null;
    }
    const icon = job.icons[n];
    const look = job.look(icon);
    const at = drawer(icon, job.faithful ? FAITHFUL : look);
    try {
      const mine = [];
      if (job.kind === 'pack') mine.push(...(await packFiles(icon, look, job.faithful, job.name(icon), job.icons.length > 1 ? icon.key + '/' : '')));
      else {
        const many = job.formats.size > 1;
        const dir = (t) => (many ? t + '/' : '');
        if (job.formats.has('svg')) mine.push({ name: dir('svg') + icon.key + '.svg', bytes: enc.encode(svgFile(icon, look, job.faithful)) });
        for (const t of ['png', 'webp', 'avif', 'jxl'])
          if (job.formats.has(t)) for (const s of job.sizes) mine.push({ name: dir(t) + icon.key + (job.sizes.length > 1 ? '-' + s : '') + '.' + t, bytes: await encode(at, s, t) });
        if (job.formats.has('ico')) mine.push({ name: dir('ico') + icon.key + '.ico', bytes: await icoOf(at) });
      }
      files.push(...mine);
    } catch {
      failed.push(icon);
    }
    step(n + 1);
    await new Promise((r) => setTimeout(r));
  }
  if (encoder) encoder.stop();
  return { files, failed };
};

const TYPES = { svg: 'image/svg+xml', png: 'image/png', webp: 'image/webp', ico: 'image/x-icon' };

export const save = (blob, name) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
};

export const saveFiles = (files, zipName) => {
  if (files.length === 1) {
    const name = files[0].name.split('/').pop();
    save(new Blob([files[0].bytes], { type: TYPES[name.split('.').pop()] || 'application/octet-stream' }), name);
    return name;
  }
  save(zip(files), zipName);
  return zipName;
};

export const contactSheet = async (icons, look, faithful, name, dark) => {
  const cols = Math.ceil(Math.sqrt(icons.length * 1.5));
  const rows = Math.ceil(icons.length / cols);
  const cell = 176;
  const canvas = document.createElement('canvas');
  canvas.width = cols * cell + 64;
  canvas.height = rows * (cell + 22) + 64;
  const g = canvas.getContext('2d');
  g.fillStyle = dark ? '#141917' : '#ecebe3';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.fillStyle = dark ? '#ecebe3' : '#1a211e';
  g.font = '500 14px "Readex Pro", system-ui, sans-serif';
  g.textAlign = 'center';
  for (let i = 0; i < icons.length; i++) {
    const x = 32 + (i % cols) * cell;
    const y = 32 + Math.floor(i / cols) * (cell + 22);
    const img = await loadImage(svgUrl(render(icons[i], faithful ? FAITHFUL : look(icons[i]), { size: 256 })));
    g.drawImage(img, x + 24, y + 8, 128, 128);
    g.fillText(name(icons[i]), x + 88, y + 160, cell - 14);
  }
  return new Blob([await encode(canvas, 'image/png')], { type: 'image/png' });
};
