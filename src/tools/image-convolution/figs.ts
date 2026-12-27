/**
 * カーネルの表・周波数特性・窓の計算の図の描き方。斜め上から見た平行投影で、列は右へ、行は左下へ進む。
 * 位置と大きさだけを決め、色は style.css に書く
 */
const NS = 'http://www.w3.org/2000/svg';
export function el<K extends keyof SVGElementTagNameMap>(tag: K, cls = '', parent?: Element): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, tag);
  if (cls) e.setAttribute('class', cls);
  parent?.appendChild(e);
  return e;
}
type P2 = readonly [number, number];
const pts = (a: readonly P2[]) => a.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ');

/** 平行投影: 列の向き (ux, uy)・行の向き (vx, vy)・原点 */
export interface Proj {
  ux: number;
  uy: number;
  vx: number;
  vy: number;
  ox: number;
  oy: number;
}
const at = (p: Proj, u: number, v: number, z = 0): P2 => [p.ox + u * p.ux + v * p.vx, p.oy + u * p.uy + v * p.vy - z];

/* ---------- カーネルの表: マスごとの柱（正）と穴（負） ---------- */
export interface Bar {
  g: SVGGElement;
  /** 面を高さ h（負は穴の深さ）に置き直す */
  set(h: number): void;
  text: SVGTextElement;
}
let uid = 0;
/** マス sh × sv の台を作る。avail は使える幅 */
export function barTable(box: HTMLElement, sh: number, sv: number, avail: number): { bars: Bar[]; hmax: number } {
  const V = 0.74,
    SX = 0.4,
    SY = 0.13,
    s = Math.min(sh > 3 || sv > 3 ? 50 : 60, (avail - 14) / (sh + SX * sv)),
    /* 段が多いほど低くして、後ろのマスの数値を隠さない */
    hmax = s * (sh > 5 || sv > 5 ? 0.28 : sh > 3 || sv > 3 ? 0.3 : 0.33),
    M = 0.12 * s,
    p: Proj = { ux: s, uy: SY * s, vx: -SX * s, vy: V * s, ox: SX * s * sv + 7 + M * 0.3, oy: hmax + M + 2 },
    w = s * sh + SX * s * sv + 14,
    h = p.oy + sh * p.uy + sv * p.vy + M + 12,
    svg = el('svg', 'icv-kb');
  svg.setAttribute('viewBox', `0 0 ${w.toFixed(1)} ${h.toFixed(1)}`);
  svg.setAttribute('width', w.toFixed(1));
  svg.setAttribute('height', h.toFixed(1));
  svg.style.setProperty('--fs', `${Math.min(13, Math.max(8.6, s * 0.3)).toFixed(1)}px`);
  /* 台: 上の面と、手前・右の厚み */
  const m = 0.12,
    A = at(p, -m, -m),
    B = at(p, sh + m, -m),
    C = at(p, sh + m, sv + m),
    D = at(p, -m, sv + m),
    dn = ([x, y]: P2): P2 => [x, y + 9];
  el('polygon', 'icv-kb-sh', svg).setAttribute(
    'points',
    pts([D, C, B, dn(dn(B)), dn(dn(C)), dn(dn(D))].map(([x, y]) => [x + 3, y - 4])),
  );
  el('polygon', 'icv-kb-r', svg).setAttribute('points', pts([B, C, dn(C), dn(B)]));
  el('polygon', 'icv-kb-f', svg).setAttribute('points', pts([D, C, dn(C), dn(D)]));
  el('polygon', 'icv-kb-t', svg).setAttribute('points', pts([A, B, C, D]));
  const bars: Bar[] = [],
    a0 = 0.07,
    b0 = 0.1;
  for (let j = 0; j < sv; j++)
    for (let i = 0; i < sh; i++) {
      const g = el('g', 'icv-kc', svg),
        a = at(p, i + a0, j + b0),
        b = at(p, i + 1 - a0, j + b0),
        c = at(p, i + 1 - a0, j + 1 - b0),
        d = at(p, i + a0, j + 1 - b0),
        q = pts([a, b, c, d]),
        id = `icv-kc${uid++}`,
        cp = el('clipPath', '', g);
      cp.id = id;
      const clip = el('polygon', '', cp),
        hole = el('polygon', 'icv-kc-hole', g),
        inn = el('g', '', g),
        left = el('polygon', 'icv-kc-l', inn),
        right = el('polygon', 'icv-kc-r', g),
        front = el('polygon', 'icv-kc-f', g),
        mv = el('g', '', inn),
        top = el('polygon', 'icv-kc-t', mv),
        gl = el('polyline', 'icv-kc-g', mv),
        text = el('text', 'icv-kc-n', g),
        ty = (a[1] + c[1]) / 2 - V * s * 0.05;
      hole.setAttribute('points', q);
      top.setAttribute('points', q);
      gl.setAttribute('points', pts([d, a, b]));
      text.setAttribute('x', ((a[0] + c[0]) / 2).toFixed(2));
      bars.push({
        g,
        text,
        set(z0) {
          /* 穴は、底の数値が読める深さまで */
          const z = z0 < 0 ? (z0 / hmax) * s * 0.2 : z0;
          text.setAttribute('y', (z < 0 ? ty - z / 2 : ty - z - (z / hmax) * 0.6).toFixed(2));
          const up = ([x, y]: P2): P2 => [x, y - z];
          mv.setAttribute('transform', `translate(0 ${(-z).toFixed(2)})`);
          g.classList.toggle('icv-neg', z < 0);
          if (z < 0) {
            /* 穴: 口の形で切り抜き、奥と左の壁を見せる */
            clip.setAttribute('points', q);
            inn.setAttribute('clip-path', `url(#${id})`);
            left.setAttribute('points', pts([a, d, up(d), up(a)]));
            right.setAttribute('points', '');
            front.setAttribute('points', '');
          } else {
            inn.removeAttribute('clip-path');
            left.setAttribute('points', '');
            right.setAttribute('points', pts([b, c, up(c), up(b)]));
            front.setAttribute('points', pts([d, c, up(c), up(d)]));
          }
        },
      });
    }
  box.appendChild(svg);
  return { bars, hmax };
}

/* ---------- 周波数特性: 立体の山 ---------- */
/** |H|（n × n、top で頂上）を斜め上から見た面。明るさは値、陰影は傾き。上の四角が top の高さ */
export function surface(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  H: Float32Array | null,
  n: number,
  top: number,
) {
  g.clearRect(0, 0, w, h);
  g.lineJoin = 'round';
  const Z = h * 0.36,
    p: Proj = {
      ux: (w * 0.7) / n,
      uy: (h * 0.1) / n,
      vx: (-w * 0.24) / n,
      vy: (h * 0.4) / n,
      ox: w * 0.27,
      oy: h * 0.42,
    },
    poly = (a: readonly P2[], close = true) => {
      g.beginPath();
      a.forEach(([x, y], i) => {
        if (i) g.lineTo(x, y);
        else g.moveTo(x, y);
      });
      if (close) g.closePath();
    },
    lw = Math.max(1, w / 220);
  /* 奥の壁と、高さ top の四角 */
  g.strokeStyle = '#4a545e';
  g.lineWidth = lw;
  poly([at(p, 0, n), at(p, 0, 0), at(p, n, 0)], false);
  g.stroke();
  for (const [u, v] of [
    [0, 0],
    [n, 0],
    [0, n],
  ]) {
    poly([at(p, u, v), at(p, u, v, Z)], false);
    g.stroke();
  }
  poly([at(p, 0, n, Z), at(p, 0, 0, Z), at(p, n, 0, Z)], false);
  g.stroke();
  /* 端の 1 列を繰り返して、面を外の縁まで延ばす */
  const z = (j: number, i: number) => (H ? Math.min(1, H[Math.min(n - 1, j) * n + Math.min(n - 1, i)] / top) : 0);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const a = z(j, i),
        b = z(j, i + 1),
        c = z(j + 1, i + 1),
        d = z(j + 1, i),
        m = (a + b + c + d) / 4,
        /* 光は左の奥の上から */
        sl = (b + c - a - d) * 0.5 * n * 0.2 + (c + d - a - b) * 0.5 * n * 0.14,
        k = Math.max(-0.32, Math.min(0.3, -sl * 0.18)),
        /* 値の明るさ 0〜1 に、傾きの陰影を加える */
        l = Math.max(0, Math.min(1, 0.13 + 0.8 * m + k * (0.35 + m)));
      g.fillStyle = `rgb(${Math.round(255 * l ** 1.12)},${Math.round(255 * l ** 1.03)},${Math.round(255 * l ** 0.88)})`;
      g.strokeStyle = g.fillStyle;
      g.lineWidth = lw * 0.6;
      poly([at(p, i, j, a * Z), at(p, i + 1, j, b * Z), at(p, i + 1, j + 1, c * Z), at(p, i, j + 1, d * Z)]);
      g.fill();
      g.stroke();
      /* 8 画素ごとの線 */
      g.strokeStyle = m > 0.12 ? 'rgba(6,10,14,.4)' : 'rgba(190,210,225,.2)';
      g.lineWidth = lw * 0.7;
      if (j % 8 === 0) {
        poly([at(p, i, j, a * Z), at(p, i + 1, j, b * Z)], false);
        g.stroke();
      }
      if (i % 8 === 0) {
        poly([at(p, i, j, a * Z), at(p, i, j + 1, d * Z)], false);
        g.stroke();
      }
    }
  /* 手前と右の切り口 */
  const front: P2[] = [],
    side: P2[] = [];
  for (let i = 0; i <= n; i++) front.push(at(p, i, n, z(n, i) * Z));
  for (let j = n; j >= 0; j--) side.push(at(p, n, j, z(j, n) * Z));
  g.fillStyle = '#2b343d';
  poly([at(p, 0, n, -h * 0.03), ...front, at(p, n, n, -h * 0.03)]);
  g.fill();
  g.fillStyle = '#1f272e';
  poly([at(p, n, n, -h * 0.03), ...side, at(p, n, 0, -h * 0.03)]);
  g.fill();
}
/* ---------- 窓の計算: 画素の板の上に、カーネルの板を重ねる ---------- */
export interface Layers {
  key: string;
  /** 画素のマス（(sh + 2) × (sv + 2)）と、その値の文字 */
  cells: { p: SVGPolygonElement; h: SVGPolygonElement; t: SVGTextElement }[];
  /** カーネルのマスと係数の文字 */
  plate: { p: SVGPolygonElement; t: SVGTextElement }[];
  svg: SVGSVGElement;
  /** カーネルの板を、垂直の軸のまわりに th [rad] 回して置く */
  turn(th: number): void;
}
/** 図の寸法。マスが多いほど斜めの傾きを小さくしてマスを広げ、7 × 7 でも数値を読める大きさに保つ */
export function layerSize(sh: number, sv: number, avail: number) {
  const cols = sh + 2,
    rows = sv + 2,
    big = Math.max(sh, sv),
    SX = big > 5 ? 0.2 : big > 3 ? 0.28 : 0.36,
    s = Math.min(48, (avail - 8) / (cols + SX * rows)),
    V = 0.6 * s,
    U = 0.09 * s,
    lift = V * (rows - 0.2) + 12,
    p: Proj = { ux: s, uy: U, vx: -SX * s, vy: V, ox: SX * s * rows + 4, oy: lift - V + 8 };
  return { cols, rows, s, lift, p, w: s * (cols + SX * rows) + 8, h: p.oy + cols * U + rows * V + 12 };
}
export function layers(sh: number, sv: number, avail: number, key: string): Layers {
  const { cols, rows, s, lift, p, w, h } = layerSize(sh, sv, avail),
    svg = el('svg', 'icv-wl');
  svg.setAttribute('viewBox', `0 0 ${w.toFixed(1)} ${h.toFixed(1)}`);
  svg.setAttribute('width', w.toFixed(1));
  svg.setAttribute('height', h.toFixed(1));
  svg.setAttribute('aria-hidden', 'true');
  svg.style.setProperty('--fs', `${Math.min(12.5, Math.max(9, s * 0.335)).toFixed(1)}px`);
  svg.style.setProperty('--fw', `${Math.min(12.5, Math.max(8.4, s * 0.315)).toFixed(1)}px`);
  svg.innerHTML =
    '<defs><pattern id="icv-wl-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="1.6" height="6"/></pattern></defs>';
  const quad = (u: number, v: number, z = 0, m = 0.03): P2[] => [
      at(p, u + m, v + m, z),
      at(p, u + 1 - m, v + m, z),
      at(p, u + 1 - m, v + 1 - m, z),
      at(p, u + m, v + 1 - m, z),
    ],
    dn = ([x, y]: P2, d: number): P2 => [x, y + d];
  /* 画素の板の厚み */
  const A = at(p, 0, rows),
    B = at(p, cols, rows),
    C = at(p, cols, 0);
  el('polygon', 'icv-wl-r', svg).setAttribute('points', pts([C, B, dn(B, 8), dn(C, 8)]));
  el('polygon', 'icv-wl-f', svg).setAttribute('points', pts([A, B, dn(B, 8), dn(A, 8)]));
  el('polygon', 'icv-wl-b', svg).setAttribute('points', pts([at(p, 0, 0), C, B, A]));
  const cells: Layers['cells'] = [];
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const q = quad(i, j),
        poly = el('polygon', 'icv-wl-px', svg),
        hat = el('polygon', 'icv-wl-h', svg),
        t = el('text', 'icv-wl-v');
      poly.setAttribute('points', pts(q));
      hat.setAttribute('points', pts(q));
      t.setAttribute('x', ((q[0][0] + q[2][0]) / 2).toFixed(2));
      t.setAttribute('y', ((q[0][1] + q[2][1]) / 2).toFixed(2));
      cells.push({ p: poly, h: hat, t });
    }
  /* 窓の影と縁、中央の画素 */
  const win = [at(p, 1, 1), at(p, 1 + sh, 1), at(p, 1 + sh, 1 + sv), at(p, 1, 1 + sv)];
  el('polygon', 'icv-wl-win', svg).setAttribute('points', pts(win));
  el('polygon', 'icv-wl-cen', svg).setAttribute('points', pts(quad((cols - 1) / 2, (rows - 1) / 2, 0, 0.01)));
  /* 数値は破線の上に置く */
  const beams = win.map(() => el('line', 'icv-wl-beam', svg));
  for (const c of cells) svg.appendChild(c.t);
  const base = el('polygon', 'icv-wl-base', svg),
    pr = el('polygon', 'icv-wl-pr', svg),
    pf = el('polygon', 'icv-wl-pf', svg),
    plate: Layers['plate'] = [];
  for (let n = 0; n < sh * sv; n++) plate.push({ p: el('polygon', 'icv-wl-k', svg), t: el('text', 'icv-wl-w', svg) });
  const rim = el('polygon', 'icv-wl-rim', svg),
    glare = el('polygon', 'icv-wl-gl', svg),
    cu = cols / 2,
    cv = rows / 2;
  return {
    key,
    cells,
    plate,
    svg,
    turn(th) {
      const c = Math.cos(th),
        q = Math.sin(th),
        R = (u: number, v: number, z = lift): P2 => at(p, cu + u * c - v * q, cv + u * q + v * c, z);
      for (let j = 0; j < sv; j++)
        for (let i = 0; i < sh; i++) {
          const u = i - sh / 2,
            v = j - sv / 2,
            m = 0.045,
            e = plate[j * sh + i],
            o = R(u + 0.5, v + 0.5);
          e.p.setAttribute(
            'points',
            pts([R(u + m, v + m), R(u + 1 - m, v + m), R(u + 1 - m, v + 1 - m), R(u + m, v + 1 - m)]),
          );
          e.t.setAttribute('x', o[0].toFixed(2));
          e.t.setAttribute('y', o[1].toFixed(2));
        }
      const a = sh / 2 + 0.06,
        b = sv / 2 + 0.06,
        k = [R(-a, -b), R(a, -b), R(a, b), R(-a, b)];
      rim.setAttribute('points', pts(k));
      base.setAttribute('points', pts(k));
      /* 手前に向いた 2 辺の厚み。いちばん下の角から左右へ */
      let lo = 0;
      for (let i = 1; i < 4; i++) if (k[i][1] > k[lo][1]) lo = i;
      const x = k[(lo + 1) % 4],
        y = k[(lo + 3) % 4],
        [l, r] = x[0] < y[0] ? [x, y] : [y, x];
      pf.setAttribute('points', pts([l, k[lo], dn(k[lo], 5), dn(l, 5)]));
      pr.setAttribute('points', pts([k[lo], r, dn(r, 5), dn(k[lo], 5)]));
      glare.setAttribute('points', pts([R(-a, -b), R(-a * 0.25, -b), R(-a * 0.75, b), R(-a, b)]));
      glare.style.opacity = String(Math.abs(c));
      win.forEach((o, i) => {
        beams[i].setAttribute('x1', o[0].toFixed(2));
        beams[i].setAttribute('y1', o[1].toFixed(2));
        beams[i].setAttribute('x2', o[0].toFixed(2));
        beams[i].setAttribute('y2', (o[1] - lift + 5).toFixed(2));
      });
    },
  };
}
