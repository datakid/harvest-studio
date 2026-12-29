export const draw = (n, inside) => {
  const px = new Uint8ClampedArray(n * n * 4);
  let area = 0;
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      let hit = 0;
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) if (inside(x + (i + 0.5) / 4, y + (j + 0.5) / 4)) hit++;
      px[(y * n + x) * 4 + 3] = (hit * 255) / 16;
      area += hit / 16;
    }
  return { px, area };
};

const drop = (x, y) => {
  if (Math.hypot(x - 128, y - 160) < 56) return true;
  const t = (y - 40) / 92;
  return t > 0 && t < 1 && Math.abs(x - 128) < t * 48.5;
};

export const SHAPES = {
  drop,
  'drop on its side': (x, y) => drop(y, x),
  'drop upside down': (x, y) => drop(x, 256 - y),
  disc: (x, y) => Math.hypot(x - 128, y - 128) < 80,
  ring: (x, y) => Math.abs(Math.hypot(x - 128, y - 128) - 70) < 14,
  square: (x, y) => Math.abs(x - 128) < 60 && Math.abs(y - 128) < 60
};

export const pathArea = (d) => {
  let total = 0;
  for (const sub of d.split('Z').filter(Boolean)) {
    const pts = [];
    for (const [, c, body] of sub.matchAll(/([MLC])([^MLC]*)/g)) {
      const v = body.trim().split(/\s+/).map(Number);
      if (c !== 'C') {
        pts.push(v);
        continue;
      }
      const [x, y] = pts[pts.length - 1];
      for (let i = 1; i <= 8; i++) {
        const t = i / 8;
        const u = 1 - t;
        pts.push([0, 1].map((k) => u ** 3 * [x, y][k] + 3 * u * u * t * v[k] + 3 * u * t * t * v[k + 2] + t ** 3 * v[k + 4]));
      }
    }
    pts.forEach((a, i) => {
      const b = pts[(i + 1) % pts.length];
      total += (a[0] * b[1] - b[0] * a[1]) / 2;
    });
  }
  return Math.abs(total);
};
