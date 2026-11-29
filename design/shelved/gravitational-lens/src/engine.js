'use strict';
/* 重力レンズの計算。レンズ方程式 β = θ − α(θ) を画素ごとに逆にたどる。角度の単位はアインシュタイン半径 θE */
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/* 曲がりの角 α。o に [αx, αy] を入れる */
const Lens = {
  point(x, y, o) { const r2 = x * x + y * y + 1e-7; o[0] = x / r2; o[1] = y / r2; },
  sis(x, y, o) { const r = Math.sqrt(x * x + y * y) + 1e-7; o[0] = x / r; o[1] = y / r; },
  /* 楕円の等温の質量（Keeton 2001 の SIE）。q は短軸と長軸の比、phi は長軸の向き、s は芯の半径 */
  sie(q, phi, s = 0) {
    const e = Math.sqrt(1 - q * q), f0 = q / e, c = Math.cos(phi), sn = Math.sin(phi);
    const raw = (x, y, o, ss) => {
      const psi = Math.sqrt(q * q * (ss * ss + x * x) + y * y) + 1e-9;
      o[0] = f0 * Math.atan(e * x / (psi + ss));
      const t = e * y / (psi + q * q * ss);
      o[1] = f0 * 0.5 * Math.log((1 + t) / (1 - t));
    };
    const o = [0, 0];
    raw(1, 0, o, 0); const a1 = o[0]; raw(0, 1, o, 0); const a2 = o[1];
    const k = 1 / Math.sqrt(a1 * a2);
    return (x, y, out) => {
      const xr = c * x + sn * y, yr = -sn * x + c * y;
      raw(xr, yr, out, s);
      const ax = out[0] * k, ay = out[1] * k;
      out[0] = c * ax - sn * ay; out[1] = sn * ax + c * ay;
    };
  },
  at(fn, x0, y0, b) { return (x, y, o) => { fn(x - x0, y - y0, o); o[0] *= b; o[1] *= b; }; },
  sum(list) {
    return (x, y, o) => { let ax = 0, ay = 0; for (const f of list) { f(x, y, o); ax += o[0]; ay += o[1]; } o[0] = ax; o[1] = ay; };
  },
};

/* 画素ごとの α を先に計算しておく。質量を変えても α は比例するだけなので掛け算で済む */
function field(W, H, sc, cx, cy, fn) {
  const ax = new Float32Array(W * H), ay = new Float32Array(W * H), o = [0, 0];
  for (let j = 0, k = 0; j < H; j++) {
    const y = (cy - j - 0.5) / sc;
    for (let i = 0; i < W; i++, k++) { fn((i + 0.5 - cx) / sc, y, o); ax[k] = o[0]; ay[k] = o[1]; }
  }
  return { W, H, ax, ay };
}

/* 奥の天体の絵（レンズのない空）。x0,y0 は左下の角、d は 1 画素の幅 */
function texNew(nx, ny, x0, y0, d, withId) {
  return { nx, ny, x0, y0, d, rgb: new Float32Array(nx * ny * 3), id: withId ? new Int16Array(nx * ny).fill(-1) : null, mx: withId ? new Float32Array(nx * ny) : null, flux: 0, peak: 0 };
}
function texSplat(t, gx, gy, R, fn, id) {
  const o = [0, 0, 0];
  const i0 = Math.max(0, Math.floor((gx - R - t.x0) / t.d)), i1 = Math.min(t.nx - 1, Math.ceil((gx + R - t.x0) / t.d));
  const j0 = Math.max(0, Math.floor((gy - R - t.y0) / t.d)), j1 = Math.min(t.ny - 1, Math.ceil((gy + R - t.y0) / t.d));
  for (let j = j0; j <= j1; j++) {
    const y = t.y0 + (j + 0.5) * t.d - gy;
    for (let i = i0; i <= i1; i++) {
      const x = t.x0 + (i + 0.5) * t.d - gx;
      fn(x, y, o);
      const k = j * t.nx + i, v = o[0] + o[1] + o[2];
      t.rgb[k * 3] += o[0]; t.rgb[k * 3 + 1] += o[1]; t.rgb[k * 3 + 2] += o[2];
      if (t.id && v > t.mx[k]) { t.mx[k] = v; if (v > 0.04) t.id[k] = id; }
    }
  }
}
function texDone(t) {
  let f = 0, p = 0;
  for (let k = 0; k < t.nx * t.ny; k++) { const v = t.rgb[k * 3] + t.rgb[k * 3 + 1] + t.rgb[k * 3 + 2]; f += v; if (v > p) p = v; }
  t.flux = f * t.d * t.d; t.peak = p;
  return t;
}
/* 双線形で引く。外は 0 */
function texSample(t, x, y, o) {
  const u = (x - t.x0) / t.d - 0.5, v = (y - t.y0) / t.d - 0.5;
  const i = Math.floor(u), j = Math.floor(v);
  if (i < 0 || j < 0 || i >= t.nx - 1 || j >= t.ny - 1) { o[0] = o[1] = o[2] = 0; return -1; }
  const fu = u - i, fv = v - j, k = (j * t.nx + i) * 3, k2 = k + t.nx * 3, r = t.rgb;
  const w00 = (1 - fu) * (1 - fv), w10 = fu * (1 - fv), w01 = (1 - fu) * fv, w11 = fu * fv;
  o[0] = r[k] * w00 + r[k + 3] * w10 + r[k2] * w01 + r[k2 + 3] * w11;
  o[1] = r[k + 1] * w00 + r[k + 4] * w10 + r[k2 + 1] * w01 + r[k2 + 4] * w11;
  o[2] = r[k + 2] * w00 + r[k + 5] * w10 + r[k2 + 2] * w01 + r[k2 + 5] * w11;
  return t.id ? t.id[(j + (fv > 0.5 ? 1 : 0)) * t.nx + i + (fu > 0.5 ? 1 : 0)] : 0;
}

/* 明るさを画面の値へ */
const LUT = new Uint8ClampedArray(4096);
for (let i = 0; i < 4096; i++) LUT[i] = 255 * Math.pow(1 - Math.exp(-i / 256 * 1.15), 1 / 1.7);
function tone(v) { const k = (v * 256) | 0; return LUT[k > 4095 ? 4095 : k < 0 ? 0 : k]; }

/* 天体の形。いずれも (x, y) は天体の中心からの角度、o に RGB を足さずに入れる */
function spiralFn(opt) {
  const { pa = 0.6, inc = 0.6, rd = 0.11, pitch = 0.32, R = 0.42, seed = 3 } = opt, gain = (opt.gain || 1) * 0.3;
  const c = Math.cos(pa), s = Math.sin(pa), tp = Math.tan(pitch), rnd = rng(seed);
  const kn = [], ks = (R / 0.42) * (R / 0.42), bs = 0.0018 * ks;
  for (let n = 0; n < 46; n++) {
    const arm = n % 2, r = 0.06 + rnd() * R * 0.85, ph = Math.log(r) / tp + arm * Math.PI + (rnd() - 0.5) * 0.5;
    kn.push([r * Math.cos(ph), r * Math.sin(ph), (0.004 + rnd() * 0.005) * ks, 0.6 + rnd() * 1.4]);
  }
  return (x, y, o) => {
    const xr = c * x + s * y, yr = (-s * x + c * y) / inc;
    const r2 = xr * xr + yr * yr, r = Math.sqrt(r2);
    if (r > R * 1.25) { o[0] = o[1] = o[2] = 0; return; }
    const ph = Math.atan2(yr, xr);
    let a = 0.5 + 0.5 * Math.cos(2 * (ph - Math.log(r + 1e-3) / tp)); a = a * a * a;
    const disk = Math.exp(-r / rd) * (0.25 + 1.6 * a) * 1.3, bul = 2.6 * Math.exp(-r2 / bs);
    let k = 0;
    for (const q of kn) { const dx = xr - q[0], dy = yr - q[1], d2 = dx * dx + dy * dy; if (d2 < q[2] * 9) k += q[3] * Math.exp(-d2 / q[2]); }
    k *= Math.exp(-r / (rd * 2.2));
    const edge = r > R ? Math.max(0, 1 - (r - R) / (R * 0.25)) : 1;
    o[0] = (bul * 1.0 + disk * 0.42 + k * 0.5) * gain * edge;
    o[1] = (bul * 0.82 + disk * 0.58 + k * 0.75) * gain * edge;
    o[2] = (bul * 0.55 + disk * 1.0 + k * 1.2) * gain * edge;
  };
}
function ellipFn(opt) {
  const { re = 0.06, q = 0.7, pa = 0, col = [1, 0.78, 0.5], gain = 1 } = opt;
  const c = Math.cos(pa), s = Math.sin(pa);
  return (x, y, o) => {
    const xr = c * x + s * y, yr = (-s * x + c * y) / q;
    const v = gain * Math.exp(-3.2 * Math.sqrt(Math.sqrt(xr * xr + yr * yr) / re));
    o[0] = v * col[0]; o[1] = v * col[1]; o[2] = v * col[2];
  };
}
function quasarFn() {
  const host = ellipFn({ re: 0.05, q: 0.8, pa: 0.4, col: [0.55, 0.5, 0.75], gain: 1.2 });
  return (x, y, o) => {
    host(x, y, o);
    const v = 9 * Math.exp(-(x * x + y * y) / 0.00045);
    o[0] += v * 0.7; o[1] += v * 0.85; o[2] += v * 1.0;
  };
}
/* 縁の暗い星の円盤 */
function starDiskFn(rho, col) {
  return (x, y, o) => {
    const r2 = (x * x + y * y) / (rho * rho);
    if (r2 >= 1) { o[0] = o[1] = o[2] = 0; return; }
    const v = 1 - 0.6 * (1 - Math.sqrt(1 - r2));
    o[0] = v * col[0]; o[1] = v * col[1]; o[2] = v * col[2];
  };
}
