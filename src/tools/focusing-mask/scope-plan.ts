/**
 * 正面図と断面図。左に開口の正面（区画を光の色で塗る）、右に同じ高さで並べた鏡筒の縦の断面を置く。
 * 光は光線を 1 本ずつ足し込み、集まる所ほど明るくする。地はテーマによらず黒
 */
import { pixelRatio } from '@lib/gfx/canvas';
import { near, type P2, ray, SEC_OFF, sag, shared } from './light-path';
import { keyOf } from './mask';
import { isWhole, MASK_R, mouthOf, plateOf, RIM } from './mask-plate';
import {
  colorOf,
  drawBeams,
  type FigIn,
  fill,
  focusLine,
  type G,
  hits,
  LOWER,
  lin,
  loupe,
  rect,
  TAU,
  text,
  trace,
  UPPER,
} from './scope-paint';

export const PLAN = { w: 560, h: 268 };

/** 丸い筒に見える縦のつや */
const metal = (g: G, r: number, a: string, b: string, c: string) =>
  lin(g, 0, -r, 0, r, [0, b], [0.16, a], [0.34, b], [0.8, c], [1, b]);

function rays(g: G, f: FigIn): void {
  const { t } = f,
    s = f.z * t.trav;
  drawBeams(g, f);
  g.save();
  g.globalCompositeOperation = 'screen';
  g.lineWidth = 0.8;
  for (const b of f.beams) {
    const c = colorOf(b),
      n = Math.max(3, Math.round((b.y1 - b.y0) * 8));
    for (let i = 0; i < n; i++) {
      const y = b.y0 + ((b.y1 - b.y0) * (i + 0.5)) / n,
        q = near(t, y, s);
      g.strokeStyle = `rgba(${c},.5)`;
      trace(g, [...ray(t, y), q]);
      g.stroke();
    }
  }
  g.restore();
}

/** 開口の正面。開いた所を光束の色で塗り、副鏡とスパイダーの影も出す */
function front(g: G, f: FigIn, cx: number, R: number): void {
  /* ふだんはマスクの図と同じ表を縮めて使い、図が広くて足りないときだけ細かく作る */
  const n = Math.round(2 * Math.max(MASK_R, R * f.css) * pixelRatio(2)),
    p = plateOf(f.sc, f.m, n),
    { N } = p,
    o = (N - n) / 2,
    mouth = mouthOf(f.sc, f.m, n),
    cv = document.createElement('canvas'),
    q = cv.getContext('2d');
  cv.width = cv.height = N;
  if (!q) return;
  const im = q.createImageData(N, N),
    d = im.data;
  for (let j = 0, k = 0; j < N; j++)
    for (let i = 0; i < N; i++, k++) {
      const I = i - o,
        J = j - o,
        c = I >= 0 && J >= 0 && I < n && J < n ? J * n + I : -1,
        s = p.solid[k],
        /* 開いていて、副鏡にも隠れない割合 */
        t = c < 0 ? 0 : p.t[c] * mouth[c],
        a = Math.min(1, s + t);
      if (!a) continue;
      const x = ((I + 0.5) * 2) / n - 1,
        y = 1 - ((J + 0.5) * 2) / n,
        rgb = t && !f.upper(x, y) ? LOWER : UPPER,
        l = t * (0.84 - 0.12 * Math.sqrt(x * x + y * y));
      d[k * 4] = (66 * s + rgb[0] * l) / (s + t);
      d[k * 4 + 1] = (73 * s + rgb[1] * l) / (s + t);
      d[k * 4 + 2] = (80 * s + rgb[2] * l) / (s + t);
      d[k * 4 + 3] = 255 * a;
    }
  q.putImageData(im, 0, 0);
  const whole = isWhole(f.m),
    Ro = R * RIM,
    h = (N / n) * R;
  g.save();
  g.translate(cx, 0);
  /* 鏡筒の口と、その奥の暗がり */
  g.beginPath();
  if (whole) g.rect(-Ro, -Ro, 2 * Ro, 2 * Ro);
  else g.arc(0, 0, Ro + 3, 0, TAU);
  g.fillStyle = lin(g, -Ro, -Ro, Ro, Ro, [0, '#9ba5ab'], [0.5, '#59636a'], [1, '#7d888f']);
  g.fill();
  if (!whole) {
    g.beginPath();
    g.arc(0, 0, R, 0, TAU);
    g.fillStyle = '#15191d';
    g.fill();
  }
  g.imageSmoothingQuality = 'high';
  g.drawImage(cv, -h, -h, 2 * h, 2 * h);
  g.restore();
}

/** 方眼と鏡筒の断面。形式だけで決まる */
function back(g: G, f: FigIn, fx: number, ox: number, oy: number): void {
  const { t } = f,
    { w: W, h: H } = PLAN,
    Rf = t.R;
  rect(g, '#07090b', 0, 0, W, H);
  /* 方眼 */
  g.strokeStyle = 'rgba(90,110,122,.14)';
  g.lineWidth = 0.6;
  g.beginPath();
  for (let x = 0; x <= W; x += 20) {
    g.moveTo(x, 0);
    g.lineTo(x, H);
  }
  for (let y = oy % 20; y <= H; y += 20) {
    g.moveTo(0, y);
    g.lineTo(W, y);
  }
  g.stroke();
  g.save();
  g.translate(0, oy);
  /* 正面と断面をつなぐ線 */
  g.strokeStyle = 'rgba(170,179,184,.4)';
  g.setLineDash([5, 3, 1, 3]);
  g.beginPath();
  for (const y of [-Rf, 0, Rf]) {
    g.moveTo(fx, y);
    g.lineTo(y ? ox : W - 8, y);
  }
  g.stroke();
  g.setLineDash([]);
  g.translate(ox, 0);
  /* 入ってくる光 */
  g.fillStyle = lin(g, -30, 0, 0, 0, [0, 'rgba(236,240,232,0)'], [1, 'rgba(236,240,232,.16)']);
  g.fillRect(-30, -t.R, 30, 2 * t.R);
  /* 鏡筒の中と肉厚 */
  const e = t.end,
    shell = metal(g, t.ro, '#eef1f0', '#a9b3b8', '#4d575e');
  g.fillStyle = lin(g, 0, -t.ri, 0, t.ri, [0, '#0c0f12'], [0.5, '#1a1f24'], [1, '#101418']);
  g.fillRect(0, -t.ri, e, 2 * t.ri);
  const wall = (x0: number, x1: number, a: number, b: number) => {
    g.fillStyle = shell;
    g.fillRect(x0, a, x1 - x0, b - a);
  };
  if (t.up) {
    wall(0, t.xs - 15, -t.ro, -t.ri);
    wall(t.xs + 15, e, -t.ro, -t.ri);
  } else wall(0, e, -t.ro, -t.ri);
  wall(0, e, t.ri, t.ro);
  /* 口の輪と留め輪 */
  for (const x of t.form === 'refr' ? [0, 70, e - 12] : [0, e * 0.36, e * 0.66]) {
    rect(g, '#5b666d', x, -t.ro - 3, x + 7, -t.ro + 1, 1);
    rect(g, '#3a434a', x, t.ro - 1, x + 7, t.ro + 3, 1);
  }
  g.fillStyle = metal(g, t.ro, '#c9d0d3', '#7d888f', '#3a434a');
  if (t.form !== 'newt') {
    const h = t.form === 'refr' ? 36 : 22;
    g.fillRect(e - 4, -t.ro, 6, t.ro - h);
    g.fillRect(e - 4, h, 6, t.ro - h);
  } else g.fillRect(e - 4, -t.ro, 6, 2 * t.ro);
  if (t.form === 'refr')
    for (const [x, r] of [
      [98, 50],
      [148, 39],
      [198, 28],
    ])
      for (const k of [-1, 1]) rect(g, '#59636a', x - 0.8, k * t.ri, x + 0.8, k * r);
  g.restore();
}

export function drawPlan(g: G, f: FigIn): void {
  const { t } = f,
    s = f.z * t.trav,
    oy = t.up ? 192 : t.form === 'sct' ? 150 : 156,
    Rf = t.R,
    fx = 14 + Math.max(Rf, 60) * RIM,
    ox = t.form === 'sct' ? fx + 108 : fx + Rf * RIM + 38;
  f.still('tube', t.form, g, (g) => back(g, f, fx, ox, oy));
  f.still('front', keyOf([t.form, f.sc, f.m, f.tops]), g, (g) => {
    g.translate(0, oy);
    front(g, f, fx, Rf);
  });
  g.save();
  g.translate(ox, oy);
  /* 接眼部とカメラ（焦点を原点に、光の向きを右に） */
  g.save();
  g.translate(t.F[0], t.F[1]);
  if (t.up) g.rotate(-Math.PI / 2);
  cam(g, f, s);
  g.restore();
  if (t.form === 'refr') doublet(g, t.xp, t.R);
  else reflect(g, f);
  rays(g, f);
  /* マスクの側面: 開いた高さを光の色で示す */
  if (f.m.kind !== 'none') {
    rect(g, '#7c868c', -5, -t.R * RIM, 0, t.R * RIM, 1);
    for (const b of f.beams) rect(g, `rgb(${colorOf(b)})`, -3.6, -b.y1 * t.R, -1.4, -b.y0 * t.R);
    const span = (top: boolean) => f.beams.filter((b) => b.top === top).map((b): P2 => [b.y0, b.y1]);
    for (const [y0, y1] of shared(span(true), span(false))) rect(g, `rgb(${UPPER})`, -3.6, -y1 * t.R, -2.5, -y0 * t.R);
  }
  /* 焦点とセンサの線 */
  g.save();
  g.translate(t.F[0], t.F[1]);
  if (t.up) g.rotate(-Math.PI / 2);
  focusLine(g, t.up ? -30 : -44, t.up ? 30 : 36);
  g.restore();
  hits(g, f, 4, (q, d) => (t.up ? [t.F[0] + q, t.F[1] - d] : [t.F[0] + d, t.F[1] + q]));
  const lp: [P2, number] = t.form === 'refr' ? [[322, -98], 48] : t.up ? [[250, -124], 56] : [[306, -96], 45];
  loupe(g, f, lp[0], lp[1]);
  const T = (a: string, x: number, y: number, al: CanvasTextAlign = 'center') => text(g, f, a, x, y, al);
  if (f.m.kind !== 'none') T('マスク', 0, t.R * RIM + 14);
  if (t.form === 'refr') T('対物レンズ', t.xp + 8, -t.ro - 13);
  else {
    T('主鏡', t.xp, t.ro + 13);
    T('副鏡', t.up ? t.xs : t.xs - 6, t.up ? t.ro + 13 : -t.ro - 11);
  }
  if (t.up) {
    T('焦点', t.F[0] + 36, t.F[1] + 5, 'left');
    T('センサ', t.F[0] - 32, t.F[1] - s, 'right');
  } else {
    T('焦点', t.F[0] - 14, -50, 'right');
    T('センサ', t.F[0] + s, 47);
  }
  g.restore();
  text(g, f, f.m.kind === 'none' ? '開口の正面' : 'マスクの正面', fx, oy - Rf * RIM - 14);
}

/** 2 枚合わせの対物レンズ */
function doublet(g: G, x: number, R: number): void {
  const lens = (x0: number, b0: number, x1: number, b1: number, c: string) => {
    g.beginPath();
    g.moveTo(x0, -R);
    g.quadraticCurveTo(x0 - b0, 0, x0, R);
    g.lineTo(x1, R);
    g.quadraticCurveTo(x1 + b1, 0, x1, -R);
    g.closePath();
    g.fillStyle = c;
    g.fill();
    g.strokeStyle = 'rgba(214,236,244,.8)';
    g.lineWidth = 0.9;
    g.stroke();
  };
  lens(x - 5, 16, x - 1, 14, 'rgba(120,180,215,.4)');
  lens(x + 1, -13, x + 9, 1, 'rgba(150,150,225,.32)');
  for (const k of [-1, 1]) rect(g, '#6f7a81', x - 9, k * R, x + 13, k * (R + 4));
}

function reflect(g: G, f: FigIn): void {
  const { t } = f,
    r = t.ri - 2,
    d = sag(t, 1);
  /* 主鏡 */
  const half = (y0: number, y1: number) => {
    g.beginPath();
    g.moveTo(t.xp + 15, y0);
    const n = 16;
    for (let i = 0; i <= n; i++) {
      const y = y0 + ((y1 - y0) * i) / n;
      g.lineTo(t.xp - sag(t, y / t.R), y);
    }
    g.lineTo(t.xp + 15, y1);
    g.closePath();
    g.fillStyle = lin(g, t.xp - d, 0, t.xp + 15, 0, [0, '#8fb0bf'], [1, '#3c5462']);
    g.fill();
    g.beginPath();
    for (let i = 0; i <= n; i++) {
      const y = y0 + ((y1 - y0) * i) / n;
      g.lineTo(t.xp - sag(t, y / t.R), y);
    }
    g.strokeStyle = '#e8eef0';
    g.lineWidth = 2;
    g.stroke();
  };
  if (t.form === 'newt') {
    half(-r, r);
    for (const y of [-r * 0.6, 0, r * 0.6]) rect(g, '#8d989f', t.xp + 15, y - 2, t.end, y + 2);
    const a = t.rs,
      x0 = t.xs - a - 14;
    for (const k of [-1, 1]) rect(g, '#59636a', x0 + 2, k * a * 0.4, x0 + 5, k * t.ri);
    const o = SEC_OFF;
    fill(g, '#4b555c', [
      [x0, -a],
      [t.xs - a, -a],
      [t.xs + a + o, a + o],
      [x0, a + o],
    ]);
    g.strokeStyle = '#eef3f4';
    g.lineWidth = 2.6;
    g.beginPath();
    g.moveTo(t.xs - a + o, -a + o);
    g.lineTo(t.xs + a + o, a + o);
    g.stroke();
  } else {
    half(-r, -14);
    half(14, r);
    for (const k of [-1, 1]) rect(g, '#aab3b8', t.xp - 32, k * 12, t.xp + 15, k * 14);
    rect(g, 'rgba(150,200,225,.42)', t.xs - 16, -t.ri, t.xs - 12, t.ri);
    const a = t.rs;
    rect(g, '#4b555c', t.xs - 20, -a, t.xs - 4, a, 1.5);
    g.strokeStyle = '#eef3f4';
    g.lineWidth = 2.6;
    g.beginPath();
    g.moveTo(t.xs - 3, -a);
    g.quadraticCurveTo(t.xs + 3, 0, t.xs - 3, a);
    g.stroke();
  }
}

function cam(g: G, f: FigIn, s: number): void {
  const { t } = f,
    rd = t.up ? 13 : t.form === 'sct' ? 18 : 28,
    rc = t.up ? 22 : 33,
    x1 = -14 + s,
    x0 = t.up ? -(t.L - t.ri + 2) : t.end - t.F[0] - 6 + Math.min(0, s),
    hs = t.up ? -(t.L - t.ro) : t.end - t.F[0];
  g.fillStyle = '#12161a';
  g.fillRect(x0, -rd, x1 - x0, 2 * rd);
  g.fillStyle = metal(g, rd + 3, '#eef1f0', '#a9b3b8', '#5b666d');
  g.fillRect(x0, -rd - 3, x1 - x0, 3);
  g.fillRect(x0, rd, x1 - x0, 3);
  /* 座 */
  const hl = t.up ? 14 : 24;
  g.fillStyle = metal(g, rd + 11, '#aab3b8', '#6f7a81', '#39424a');
  g.fillRect(hs, -rd - 11, hl, 8);
  g.fillRect(hs, rd + 3, hl, 8);
  /* カメラ */
  const back = 30 + s;
  g.fillStyle = '#191d21';
  g.fillRect(x1, -rc, back - x1, 2 * rc);
  const red = metal(g, rc, '#d2584c', '#a8372f', '#5e1c18');
  g.fillStyle = red;
  g.fillRect(x1 - 4, -rc, back - x1 + 8, 4);
  g.fillRect(x1 - 4, rc - 4, back - x1 + 8, 4);
  g.fillRect(back, -rc, 5, 2 * rc);
  g.fillRect(x1 - 4, -rc, 4, rc - rd);
  g.fillRect(x1 - 4, rd, 4, rc - rd);
  rect(g, '#2f7a50', s + 5, -rc + 6, s + 8, rc - 6);
  rect(g, '#8c969c', s + 8, -8, back, 8);
  const h = t.up ? 15 : 22;
  rect(g, '#dfe6ea', s, -h, s + 3, h);
}
