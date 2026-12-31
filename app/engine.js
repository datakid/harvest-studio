export const N = 256;

const LIN = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  const v = i / 255;
  LIN[i] = v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export const rgbLab = (r, g, b) => {
  const R = LIN[r];
  const G = LIN[g];
  const B = LIN[b];
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
};

const labRgb = (L, a, b) => {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
};

const byte = (v) => {
  const c = clamp(v, 0, 1);
  return Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055));
};
const hex2 = (n) => n.toString(16).padStart(2, '0');

export const labHex = (L, a, b) => '#' + labRgb(clamp(L, 0, 1), a, b).map((v) => hex2(byte(v))).join('');

export const lchHex = (L, C, h) => {
  const l = clamp(L, 0, 1);
  const r = (h * Math.PI) / 180;
  let c = Math.max(0, C);
  for (let i = 0; i < 24; i++) {
    const rgb = labRgb(l, c * Math.cos(r), c * Math.sin(r));
    if (rgb.every((v) => v >= -0.0005 && v <= 1.0005)) break;
    c *= 0.9;
  }
  return labHex(l, c * Math.cos(r), c * Math.sin(r));
};

export const hexLch = (hex) => {
  const v = parseInt(String(hex).replace('#', ''), 16);
  const [L, a, b] = rgbLab((v >> 16) & 255, (v >> 8) & 255, v & 255);
  return [L, Math.hypot(a, b), ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360];
};

const depthMap = (A, n) => {
  const d = new Float32Array(n * n);
  const at = (x, y) => (x < 0 || y < 0 || x >= n || y >= n ? 0 : d[y * n + x]);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      d[i] = A[i] < 0.5 ? 0 : Math.min(at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + 1.414, at(x + 1, y - 1) + 1.414);
    }
  for (let y = n - 1; y >= 0; y--)
    for (let x = n - 1; x >= 0; x--) {
      const i = y * n + x;
      if (d[i]) d[i] = Math.min(d[i], at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + 1.414, at(x - 1, y + 1) + 1.414);
    }
  return d;
};

const solve3 = (m, v) => {
  const a = m.map((row, i) => [...row, v[i]]);
  for (let i = 0; i < 3; i++) {
    let p = i;
    for (let r = i + 1; r < 3; r++) if (Math.abs(a[r][i]) > Math.abs(a[p][i])) p = r;
    [a[i], a[p]] = [a[p], a[i]];
    if (Math.abs(a[i][i]) < 1e-9) return null;
    for (let r = 0; r < 3; r++) {
      if (r === i) continue;
      const f = a[r][i] / a[i][i];
      for (let c = i; c < 4; c++) a[r][c] -= f * a[i][c];
    }
  }
  return a.map((row, i) => row[3] / row[i]);
};

const fitGround = (ring, lab, n) => {
  let w = new Float32Array(ring.length).fill(1);
  let fit = null;
  for (let pass = 0; pass < 9; pass++) {
    const m = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    const v = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    ring.forEach((i, j) => {
      const p = [1, (i % n) / n - 0.5, Math.floor(i / n) / n - 0.5];
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) m[r][c] += w[j] * p[r] * p[c];
        for (let k = 0; k < 3; k++) v[k][r] += w[j] * p[r] * lab[k][i];
      }
    });
    const next = v.map((t) => solve3(m, t));
    if (next.some((t) => !t)) break;
    fit = next;
    ring.forEach((i, j) => {
      const x = (i % n) / n - 0.5;
      const y = Math.floor(i / n) / n - 0.5;
      let r = 0;
      for (let k = 0; k < 3; k++) r += (lab[k][i] - fit[k][0] - fit[k][1] * x - fit[k][2] * y) ** 2;
      w[j] = 1 / (1 + r / 0.0012) ** 2;
    });
  }
  return fit;
};

const contours = (F, n, t = 0.5) => {
  const W = n + 2;
  const next = new Int32Array(2 * W * W).fill(-1);
  const at = (x, y) => (x < 1 || y < 1 || x > n || y > n ? 0 : F[(y - 1) * n + x - 1]);
  const H = (x, y) => (y * W + x) * 2;
  const V = (x, y) => (y * W + x) * 2 + 1;
  for (let y = 0; y <= n; y++)
    for (let x = 0; x <= n; x++) {
      const c = (at(x, y) >= t ? 1 : 0) | (at(x + 1, y) >= t ? 2 : 0) | (at(x + 1, y + 1) >= t ? 4 : 0) | (at(x, y + 1) >= t ? 8 : 0);
      if (!c || c === 15) continue;
      const T = H(x, y);
      const B = H(x, y + 1);
      const L = V(x, y);
      const R = V(x + 1, y);
      if (c === 1) next[L] = T;
      else if (c === 2) next[T] = R;
      else if (c === 3) next[L] = R;
      else if (c === 4) next[R] = B;
      else if (c === 5) (next[L] = T), (next[R] = B);
      else if (c === 6) next[T] = B;
      else if (c === 7) next[L] = B;
      else if (c === 8) next[B] = L;
      else if (c === 9) next[B] = T;
      else if (c === 10) (next[T] = R), (next[B] = L);
      else if (c === 11) next[B] = R;
      else if (c === 12) next[R] = L;
      else if (c === 13) next[R] = T;
      else next[T] = L;
    }
  const point = (key) => {
    const c = key >> 1;
    const x = c % W;
    const y = Math.floor(c / W);
    const v0 = at(x, y);
    if (key & 1) return [x - 0.5, y - 0.5 + (t - v0) / (at(x, y + 1) - v0)];
    return [x - 0.5 + (t - v0) / (at(x + 1, y) - v0), y - 0.5];
  };
  const out = [];
  for (let s = 0; s < next.length; s++) {
    if (next[s] < 0) continue;
    const pts = [];
    let k = s;
    while (k >= 0 && next[k] >= 0) {
      pts.push(point(k));
      const q = next[k];
      next[k] = -1;
      k = q;
    }
    let area = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      area += a[0] * b[1] - b[0] * a[1];
    }
    if (pts.length > 5 && Math.abs(area) > 14) out.push({ pts, area: Math.abs(area) });
  }
  return out.sort((a, b) => b.area - a.area).slice(0, 90).map((c) => c.pts);
};

const thin = (pts, eps) => {
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [x0, y0] = pts[a];
    const dx = pts[b][0] - x0;
    const dy = pts[b][1] - y0;
    const len2 = dx * dx + dy * dy;
    let best = eps;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const px = pts[i][0] - x0;
      const py = pts[i][1] - y0;
      const s = len2 > 1e-9 ? clamp((px * dx + py * dy) / len2, 0, 1) : 0;
      const d = Math.hypot(px - s * dx, py - s * dy);
      if (d > best) (best = d), (at = i);
    }
    if (at > 0) {
      keep[at] = 1;
      stack.push([a, at], [at, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
};

const num = (v) => Math.round(v * 10) / 10;
const pair = (p) => num(p[0]) + ' ' + num(p[1]);

const curve = (raw) => {
  const len = raw.length;
  const pts = raw.map((p, i) => {
    const a = raw[(i + len - 1) % len];
    const b = raw[(i + 1) % len];
    return [p[0] * 0.5 + (a[0] + b[0]) * 0.25, p[1] * 0.5 + (a[1] + b[1]) * 0.25];
  });
  const k = Math.min(4, Math.floor(len / 6));
  const turn = pts.map((p, i) => {
    if (k < 2) return 0;
    const a = pts[(i + len - k) % len];
    const b = pts[(i + k) % len];
    const u = [p[0] - a[0], p[1] - a[1]];
    const v = [b[0] - p[0], b[1] - p[1]];
    return Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]));
  });
  const corners = [];
  for (let i = 0; i < len; i++) {
    if (turn[i] < 0.86) continue;
    let top = true;
    for (let j = 1; j <= k && top; j++) top = turn[i] >= turn[(i + j) % len] && turn[i] > turn[(i + len - j) % len];
    if (top) corners.push(i);
  }
  const loop = !corners.length;
  if (loop) {
    let far = 0;
    let best = 0;
    pts.forEach((p, i) => {
      const d = Math.hypot(p[0] - pts[0][0], p[1] - pts[0][1]);
      if (d > best) (best = d), (far = i);
    });
    corners.push(0, far);
  }
  let d = '';
  const pieces = corners.map((c, i) => {
    const e = corners[(i + 1) % corners.length];
    const list = [];
    const span = ((e - c + len) % len) || len;
    for (let j = 0; j <= span; j++) list.push(pts[(c + j) % len]);
    return thin(list, 0.26);
  });
  const chain = loop ? [[...pieces[0], ...pieces[1].slice(1)]] : pieces;
  chain.forEach((p, n) => {
    const last = p.length - 1;
    const tan = p.map((q, i) => {
      let a = p[i - 1];
      let b = p[i + 1];
      if (loop && (i === 0 || i === last)) (a = p[last - 1]), (b = p[1]);
      a = a || q;
      b = b || q;
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    });
    if (!n) d += 'M' + pair(p[0]);
    for (let i = 0; i < last; i++) {
      const a = p[i];
      const b = p[i + 1];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const ux = (b[0] - a[0]) / (l || 1);
      const uy = (b[1] - a[1]) / (l || 1);
      if (tan[i][0] * ux + tan[i][1] * uy > 0.9995 && tan[i + 1][0] * ux + tan[i + 1][1] * uy > 0.9995) d += 'L' + pair(b);
      else d += 'C' + pair([a[0] + (tan[i][0] * l) / 3, a[1] + (tan[i][1] * l) / 3]) + ' ' + pair([b[0] - (tan[i + 1][0] * l) / 3, b[1] - (tan[i + 1][1] * l) / 3]) + ' ' + pair(b);
    }
  });
  return d + 'Z';
};

export const trace = (F, n) => contours(F, n).map(curve).join('');

const spread = (label, live, n) => {
  let open = true;
  for (let pass = 0; pass < 40 && open; pass++) {
    open = false;
    const src = label.slice();
    for (let i = 0; i < label.length; i++) {
      if (!live[i] || src[i] >= 0) continue;
      const x = i % n;
      const near = [x ? src[i - 1] : -1, x < n - 1 ? src[i + 1] : -1, i >= n ? src[i - n] : -1, i < n * (n - 1) ? src[i + n] : -1].find((v) => v >= 0);
      if (near === undefined) open = true;
      else label[i] = near;
    }
  }
};

const cluster = (F, lab, n) => {
  const core = [];
  for (let i = 0; i < F.length; i++) if (F[i] > 0.92) core.push(i);
  const label = new Int8Array(F.length).fill(-1);
  if (core.length < 12) return { label: label.fill(0), groups: [{ id: 0, lab: [0.5, 0, 0], share: 1 }] };
  const step = Math.max(1, Math.floor(core.length / 2500));
  const sample = core.filter((_, i) => i % step === 0);
  const gap = (i, c) => Math.hypot((lab[0][i] - c[0]) * 0.8, (lab[1][i] - c[1]) * 1.3, (lab[2][i] - c[2]) * 1.3);
  const mean = (list) => [0, 1, 2].map((k) => list.reduce((s, i) => s + lab[k][i], 0) / list.length);
  let mids = [mean(sample)];
  while (mids.length < 5) {
    let far = -1;
    let best = 0.09;
    for (const i of sample) {
      const d = Math.min(...mids.map((c) => gap(i, c)));
      if (d > best) (best = d), (far = i);
    }
    if (far < 0) break;
    mids.push([lab[0][far], lab[1][far], lab[2][far]]);
  }
  const nearest = (i) => {
    let b = 0;
    let bd = 9;
    mids.forEach((c, k) => {
      const d = gap(i, c);
      if (d < bd) (bd = d), (b = k);
    });
    return b;
  };
  for (let pass = 0; pass < 8; pass++) {
    const bins = mids.map(() => []);
    for (const i of sample) bins[nearest(i)].push(i);
    mids = mids.map((c, k) => (bins[k].length ? mean(bins[k]) : c));
  }
  for (const i of core) label[i] = nearest(i);
  const join = mids.map((_, k) => k);
  for (let a = 0; a < mids.length; a++)
    for (let b = a + 1; b < mids.length; b++) {
      const v = [0, 1, 2].map((k) => mids[b][k] - mids[a][k]);
      const q = v[0] ** 2 + v[1] ** 2 + v[2] ** 2;
      let mid = 0;
      let all = 0;
      for (const i of sample) {
        if (label[i] !== a && label[i] !== b) continue;
        all++;
        const t = ((lab[0][i] - mids[a][0]) * v[0] + (lab[1][i] - mids[a][1]) * v[1] + (lab[2][i] - mids[a][2]) * v[2]) / q;
        if (t > 0.3 && t < 0.7) mid++;
      }
      if (Math.sqrt(q) < 0.1 || (all && mid / all > 0.24)) {
        const from = join[b];
        for (let k = 0; k < join.length; k++) if (join[k] === from) join[k] = join[a];
      }
    }
  const area = mids.map(() => 0);
  const solid = mids.map(() => 0);
  for (const i of core) label[i] = join[label[i]];
  for (const i of core) {
    const v = label[i];
    area[v]++;
    if (label[i - 1] === v && label[i + 1] === v && label[i - n] === v && label[i + n] === v) solid[v]++;
  }
  const order = mids.map((_, k) => k).filter((k) => area[k]).sort((a, b) => solid[b] - solid[a]);
  const kept = order.filter((k, i) => !i || (area[k] / core.length > 0.03 && solid[k] / area[k] > 0.16)).slice(0, 3);
  const bins = kept.map(() => []);
  for (const i of core) {
    const at = kept.indexOf(label[i]);
    label[i] = at;
    if (at >= 0) bins[at].push(i);
  }
  const live = new Uint8Array(F.length);
  for (let i = 0; i < F.length; i++) live[i] = F[i] > 0.02 ? 1 : 0;
  spread(label, live, n);
  return { label, groups: kept.map((_, k) => ({ id: k, lab: mean(bins[k]), share: bins[k].length / core.length })) };
};

const enclosed = (label, F, n, k) => {
  let edge = 0;
  let inner = 0;
  for (let i = n; i < F.length - n; i++) {
    if (label[i] !== k || F[i] < 0.5) continue;
    for (const j of [i - 1, i + 1, i - n, i + n]) {
      if (label[j] === k && F[j] >= 0.5) continue;
      edge++;
      if (F[j] >= 0.5) inner++;
    }
  }
  return edge ? inner / edge : 0;
};

export const analyse = (px, n = N) => {
  const total = n * n;
  const A = new Float32Array(total);
  const lab = [new Float32Array(total), new Float32Array(total), new Float32Array(total)];
  let x0 = n;
  let y0 = n;
  let x1 = -1;
  let y1 = -1;
  let area = 0;
  for (let i = 0; i < total; i++) {
    A[i] = px[i * 4 + 3] / 255;
    const c = rgbLab(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]);
    lab[0][i] = c[0];
    lab[1][i] = c[1];
    lab[2][i] = c[2];
    if (A[i] < 0.5) continue;
    const x = i % n;
    const y = (i - x) / n;
    area++;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  if (area < total * 0.002) return null;
  const bw = x1 - x0 + 1;
  const bh = y1 - y0 + 1;
  const side = Math.max(bw, bh);
  let F = A;
  let tile = false;
  let ground = null;
  if (area / (bw * bh) > 0.74 && Math.min(bw, bh) / side > 0.8) {
    const depth = depthMap(A, n);
    const ring = [];
    for (let i = 0; i < total; i++) if (depth[i] > side * 0.03 && depth[i] < side * 0.09) ring.push(i);
    const fit = ring.length > 40 ? fitGround(ring, lab, n) : null;
    if (fit) {
      const D = new Float32Array(total);
      const some = [];
      for (let i = 0; i < total; i++) {
        if (depth[i] <= side * 0.02) continue;
        const x = (i % n) / n - 0.5;
        const y = Math.floor(i / n) / n - 0.5;
        D[i] = Math.hypot(...[0, 1, 2].map((k) => lab[k][i] - fit[k][0] - fit[k][1] * x - fit[k][2] * y)) * clamp((depth[i] - side * 0.02) / (side * 0.015), 0, 1);
        if (D[i] > 0.05) some.push(D[i]);
      }
      some.sort((a, b) => a - b);
      const top = some.length ? some[Math.floor(some.length * 0.9)] : 0;
      const cut = clamp(top * 0.32, 0.055, 0.2);
      let hit = 0;
      for (let i = 0; i < total; i++) {
        D[i] = clamp(D[i] / (2 * cut), 0, 1);
        if (D[i] > 0.5) hit++;
      }
      if (hit / area > 0.012 && hit / area < 0.86) {
        F = D;
        tile = true;
        const at = (x, y) => labHex(...[0, 1, 2].map((k) => fit[k][0] + fit[k][1] * x + fit[k][2] * y));
        ground = { lab: fit.map((f) => f[0]), hex: [at(-0.42, -0.42), at(0.42, 0.42)], share: 1 - hit / area };
      }
    }
  }
  const { label, groups } = cluster(F, lab, n);
  const cut = groups.map((_, k) => k).filter((k) => k && Math.abs(groups[k].lab[0] - groups[0].lab[0]) > 0.28 && enclosed(label, F, n, k) > 0.8);
  const solid = cut.length ? F.map((v, i) => (cut.includes(label[i]) ? 0 : v)) : F;
  const m = trace(solid, n);
  if (!m) return null;
  const part = (k) => {
    if (!groups[k]) return '';
    const P = new Float32Array(total);
    for (let i = 0; i < total; i++) P[i] = label[i] === k ? F[i] : 0;
    return trace(P, n);
  };
  let mx0 = n;
  let my0 = n;
  let mx1 = -1;
  let my1 = -1;
  let ink = 0;
  for (let i = 0; i < total; i++) {
    if (F[i] < 0.5) continue;
    const x = i % n;
    const y = (i - x) / n;
    ink++;
    if (x < mx0) mx0 = x;
    if (x > mx1) mx1 = x;
    if (y < my0) my0 = y;
    if (y > my1) my1 = y;
  }
  const box = [mx0, my0, mx1 - mx0 + 1, my1 - my0 + 1];
  const G = 64;
  const span = Math.max(box[2], box[3]);
  const gx = box[0] + box[2] / 2 - span / 2;
  const gy = box[1] + box[3] / 2 - span / 2;
  const grid = new Uint8Array(G * G);
  const tint = new Uint8Array(G * G);
  for (let j = 0; j < G; j++)
    for (let i = 0; i < G; i++) {
      const x = Math.floor(gx + ((i + 0.5) / G) * span);
      const y = Math.floor(gy + ((j + 0.5) / G) * span);
      if (x < 0 || y < 0 || x >= n || y >= n) continue;
      grid[j * G + i] = F[y * n + x] * 255;
      tint[j * G + i] = Math.max(0, label[y * n + x]);
    }
  const pool = groups.map((g) => ({ lab: g.lab, w: g.share * (ground ? 1 - ground.share : 1) }));
  if (ground) pool.push({ lab: ground.lab, w: ground.share });
  let hue = 0;
  let chroma = 0;
  let best = 0;
  for (const p of pool) {
    const c = Math.hypot(p.lab[1], p.lab[2]);
    const score = Math.min(c, 0.16) * Math.sqrt(p.w);
    if (score > best) {
      best = score;
      chroma = c;
      hue = ((Math.atan2(p.lab[2], p.lab[1]) * 180) / Math.PI + 360) % 360;
    }
  }
  return {
    m,
    b: part(1),
    c: part(2),
    box,
    outer: [x0, y0, bw, bh],
    fill: ink / (box[2] * box[3]),
    cut,
    area: solid.reduce((sum, v) => sum + (v >= 0.5), 0),
    grid,
    tint,
    tile,
    hue,
    chroma,
    colours: groups.map((g) => labHex(...g.lab)),
    ground: ground ? ground.hex : null
  };
};
