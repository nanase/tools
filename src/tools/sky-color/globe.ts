/**
 * 北極の真上から見た惑星。太陽の光は右から来て、立つ場所は惑星の縁にある。
 * 昼は光が空気の層をまっすぐ横切り、夕方は斜めに長く通ることが、図の上でそのまま見える。
 * 実際の空気の層は線 1 本ほどの薄さなので、厚みだけを THICK 倍に広げて描く
 */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { type Air, BODY } from './air';
import { drawBeam, drawDots, drawGlow, drawLabel, drawSpot, type Mark } from './beam';
import { DEEP, type Pt, path, TOP } from './path';
import type { SkyGL } from './sky-gl';
import { hue } from './spectrum';
import { graze, isDark, moonUp, RAD, type Shot, SPACE } from './view';

/** 空気の層の厚みを広げる倍率 */
export const THICK = 10;
/** 太陽の高さの範囲 [°]。-90° は真夜中 */
export const SUN = [-90, 90] as const;
/** スライダーの位置の範囲と、位置 ↔ 太陽の高さ。薄明の終わり（-18°）までは 1 対 1、その下は速く動かす */
export const SLIDE = [-30, 90] as const;
const TWI = -18,
  FAST = (TWI - SUN[0]) / (TWI - SLIDE[0]);
export const toSlide = (sun: number): number => (sun < TWI ? TWI + (sun - TWI) / FAST : sun);
export const fromSlide = (v: number): number => (v < TWI ? TWI + (v - TWI) * FAST : v);
/** 太陽の向きの経度 [rad]。日本が夕方の少し手前に来る */
const LON = 95 * RAD;
/** 目を置く高さ（惑星の半径の何倍か）と、絵の半分の幅に惑星の半径が占める割合 */
const FAR = 8,
  FILL = 0.9;

export interface Globe {
  /** 惑星の中心と半径 [px] */
  cx: number;
  cy: number;
  R: number;
}
/** 図の大きさ → 惑星の置き場所。昼から夕方までは右上の 4 分の 1 を大きく見せ、太陽が沈むにつれて全体が入るまで引く */
export function globeAt(w: number, h: number, sun = 0): Globe {
  /* 狭い図でも、真昼の光が右に収まる大きさにする */
  const R = Math.min(h * 0.56, (w / 2 - 6) / 0.68),
    /* 急に引くと、図の上の位置から太陽の高さが 1 つに決まらなくなる */
    k = Math.sin((Math.min(1, Math.max(0, (sun + 5) / -75)) * Math.PI) / 2),
    far = Math.min(w, h) * 0.4,
    mix = (a: number, b: number): number => a + (b - a) * k;
  return { R: mix(R, far), cx: mix(w / 2 - R * 0.42, w / 2 + 6), cy: mix(h * 0.79, h / 2) };
}
/** 太陽の高さ sun [°] に見える所の位置。r は中心からの距離 [px] */
export const spotAt = (g: Globe, sun: number, r = g.R): [number, number] => [
  g.cx + r * Math.sin(sun * RAD),
  g.cy - r * Math.cos(sun * RAD),
];
/** 図の上の位置 → 太陽の高さ [°]。惑星の置き場所も太陽の高さで変わるので、2 つが合う所を探す */
export function sunAtPoint(w: number, h: number, x: number, y: number): number {
  let [a, b]: [number, number] = [...SUN];
  for (let i = 0; i < 40; i++) {
    const m = (a + b) / 2,
      g = globeAt(w, h, m),
      v = Math.atan2(x - g.cx, g.cy - y) / RAD;
    if (v > m) a = m;
    else b = m;
  }
  return (a + b) / 2;
}
/** 高さ h [km] → 惑星の中心からの距離 [px]。空気の層の厚みだけを広げる */
export const radius = (g: Globe, air: Air, h: number): number => g.R * (1 + (THICK * h) / BODY[air.planet].R);

/** 道すじの点を、広げた空気の層の中へ置く。両端は層の上端と立つ場所に合わせ、間は進んだ割合でとる */
function place(pts: readonly Pt[], from: readonly [number, number], to: readonly [number, number]): Mark[] {
  if (!pts.length) return [];
  const end = pts[pts.length - 1],
    far = (p: Pt) => Math.hypot(p.x - end.x, p.y - end.y),
    all = far(pts[0]) || 1;
  return pts.map((p) => {
    const f = far(p) / all;
    return { T: p.T, s: p.s, k: p.k, X: to[0] + (from[0] - to[0]) * f, Y: to[1] + (from[1] - to[1]) * f };
  });
}

/** 太陽の光が空気の層に入る所の横の位置。y は図の上の縦の位置 */
const entry = (g: Globe, rt: number, y: number): number => g.cx + Math.sqrt(Math.max(0, rt * rt - (g.cy - y) ** 2));

export class GlobeView {
  private readonly still = document.createElement('canvas');
  private readonly back = document.createElement('canvas');
  private backKey = '';
  private marks: Mark[] = [];
  private w = 0;
  private h = 0;
  constructor(readonly cv: HTMLCanvasElement) {}

  /** 図の上の位置 → 太陽の高さ [°] */
  sunAt(x: number, y: number): number {
    return sunAtPoint(this.cv.clientWidth, this.cv.clientHeight, x, y);
  }
  /** 陸の形が届いたときなど、惑星の絵を描き直させる */
  stale(): void {
    this.backKey = '';
  }

  /** 惑星の絵。大気の条件か大きさが変わったときだけ描く */
  private planet(gl: SkyGL, s: Shot, R: number): void {
    const px = Math.round((2 * R * pixelRatio(2)) / FILL),
      key = `${JSON.stringify(s.air)}${px}`;
    if (key === this.backKey) return;
    this.back.width = px;
    this.back.height = px;
    const to = this.back.getContext('2d');
    if (!to) return;
    const fov = (2 * Math.atan(Math.tan(Math.asin(1 / (1 + FAR))) / FILL)) / RAD,
      shot: Shot = { air: s.air, sun: 0, h: FAR * BODY[s.air.planet].R, az: -90, el: -90, fov, ev: 0, moon: false };
    gl.draw(shot, px, px, to, 0, 0, { ev: s.air.planet === 'mars' ? 24 : 11, lon: LON, pole: true });
    this.backKey = key;
  }

  /** 動かない部分を描いて保存する */
  draw(s: Shot, gl: SkyGL | null): void {
    const w = this.cv.clientWidth,
      h = this.cv.clientHeight,
      g = w && h ? fitContext(this.still, w, h, pixelRatio(2)) : null;
    if (!g) return;
    this.w = w;
    this.h = h;
    const c = globeAt(w, h, s.h > SPACE ? 0 : s.sun),
      { R, cx, cy } = c,
      mars = s.air.planet === 'mars',
      rt = radius(c, s.air, TOP);
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, h);
    if (gl) {
      /* 絵はいちばん大きいときに合わせて 1 枚だけ描き、縮めて使う */
      this.planet(gl, s, globeAt(w, h).R);
      const S = (2 * R) / FILL;
      g.drawImage(this.back, cx - S / 2, cy - S / 2, S, S);
    } else {
      g.fillStyle = mars ? '#5a3422' : '#1c3550';
      g.beginPath();
      g.arc(cx, cy, R, 0, 7);
      g.fill();
    }
    this.layer(g, c, rt, s);
    this.sunlight(g, c, rt, w, spotAt(c, s.sun)[1]);
    this.light(g, c, rt, s, w);
  }

  /** 厚みを広げた空気の層。夜の側ほど暗い */
  private layer(g: CanvasRenderingContext2D, { cx, cy, R }: Globe, rt: number, s: Shot): void {
    const rgb = s.air.planet === 'mars' ? '226 164 110' : '118 176 246',
      { air, tau } = s.air,
      dens = air <= 0 && tau <= 0 ? 0 : Math.min(1, 0.72 * Math.max(0.4, air) ** 0.35 + 0.12 * tau),
      gr = g.createRadialGradient(cx, cy, R, cx, cy, rt),
      ring = (style: CanvasGradient): void => {
        g.beginPath();
        g.arc(cx, cy, rt + 1, 0, 2 * Math.PI);
        g.moveTo(cx + R, cy);
        g.arc(cx, cy, R, 0, 2 * Math.PI);
        g.fillStyle = style;
        g.fill('evenodd');
      };
    for (let i = 0; i <= 6; i++) gr.addColorStop(i / 6, `rgb(${rgb} / ${dens * (1 - i / 6) ** 1.25})`);
    ring(gr);
    /* 太陽の高さが下がるほど黒を重ねる。角度は右（太陽の側）から時計回り */
    const night = g.createConicGradient(0, cx, cy);
    for (let i = 0; i <= 72; i++) {
      const up = Math.asin(Math.cos((i / 72) * 2 * Math.PI)) / RAD,
        day = Math.min(1, Math.max(0, (up + 14) / 22));
      night.addColorStop(i / 72, `rgb(0 0 0 / ${1 - day * day * (3 - 2 * day)})`);
    }
    ring(night);
    g.setLineDash([2, 4]);
    g.lineWidth = 1;
    g.strokeStyle = 'rgb(230 235 240 / .34)';
    g.beginPath();
    g.arc(cx, cy, rt, 0, 7);
    g.stroke();
    g.setLineDash([]);
  }
  /** 右から来る太陽の光。ほかの所へ届く光も薄く添える */
  private sunlight(g: CanvasRenderingContext2D, c: Globe, rt: number, w: number, main: number): void {
    g.strokeStyle = 'rgb(255 240 215 / .4)';
    g.lineWidth = 1.2;
    for (const f of [-0.34, 0.3, 0.62]) {
      const y = c.cy - f * c.R,
        x = entry(c, rt, y) + 5;
      /* いまの光と重なるものは描かない */
      if (y > this.h - 6 || x > w - 14 || Math.abs(y - main) < 30) continue;
      g.beginPath();
      g.moveTo(w, y);
      g.lineTo(x, y);
      g.moveTo(x + 6, y - 4);
      g.lineTo(x, y);
      g.lineTo(x + 6, y + 4);
      g.stroke();
    }
  }
  /** 立つ場所へ届く光と、比べるための真昼の光 */
  private light(g: CanvasRenderingContext2D, c: Globe, rt: number, s: Shot, w: number): void {
    const { cx, cy, R } = c,
      space = s.h > SPACE,
      dark = isDark(s),
      /* 目の高さも空気の厚みと同じだけ広げる */
      at = radius(c, s.air, space ? 0 : s.h);
    /* 真昼 */
    const [nx, ny] = spotAt(c, 90, at),
      noon = path(space ? { ...s, h: 0.05 } : s, 90);
    if (s.sun < 60 && (space || s.sun > -5.5)) {
      drawBeam(g, place(noon.pts, [cx + rt, ny], [nx, ny]), 2, 0.85);
      g.strokeStyle = 'rgb(255 255 255 / .45)';
      g.lineWidth = 1.2;
      g.beginPath();
      g.moveTo(w, ny);
      g.lineTo(cx + rt, ny);
      g.stroke();
      if (noon.mass !== null)
        drawLabel(g, `真昼は ${massText(noon.mass)}`, w - 6, ny + 18, { align: 'right', color: '#c9d0d4' });
    }
    /* いまの光。沈んだ後は、立つ場所の真上の高い所を通る。宇宙の目には、空気の層をかすめて届く */
    const p = path(s),
      spot = spotAt(c, s.sun, at),
      deep = dark && s.sun < DEEP,
      up = dark && !deep ? BODY[s.air.planet].R * (1 / Math.cos(s.sun * RAD) - 1) + Math.max(25, s.h) : 0,
      low = space ? graze(s) : null,
      to: [number, number] = low
        ? [cx + R * Math.tan(s.sun * RAD), cy - radius(c, s.air, low.low)]
        : dark
          ? spotAt(c, s.sun, radius(c, s.air, up))
          : spot,
      x0 = entry(c, rt, to[1]),
      inside = low ? low.low < TOP : !deep && up < TOP && x0 > to[0];
    this.marks = inside ? place(p.pts, [x0, to[1]], low ? [2 * cx - x0, to[1]] : to) : [];
    g.save();
    g.beginPath();
    g.rect(0, 0, this.w, this.h);
    g.arc(cx, cy, R, 0, 7);
    g.clip('evenodd');
    drawGlow(g, this.marks, 5, 22);
    g.restore();
    g.strokeStyle = 'rgb(255 255 255 / .8)';
    g.lineWidth = 1.6;
    if (!deep) {
      g.beginPath();
      g.moveTo(w, to[1]);
      g.lineTo(inside && !low ? x0 : low ? to[0] : 0, to[1]);
      g.stroke();
    }
    if (moonUp(s)) this.moonlight(g, c, rt, spot);
    drawBeam(g, this.marks, 5);
    if (dark && inside) {
      g.setLineDash([3, 4]);
      g.strokeStyle = p.pts.length ? hue(p.pts[p.pts.length - 1].s) : '#7f93c8';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(...to);
      g.lineTo(...spot);
      g.stroke();
      g.setLineDash([]);
    }
    drawLabel(g, `空気の厚みは ${THICK} 倍`, 10, 20, { color: '#aab3b8' });
    /* 拡大の線。下の断面図へつなぐ */
    if (!space) {
      const [ax, ay] = spotAt(c, s.sun, R - 9);
      g.strokeStyle = 'rgb(255 255 255 / .3)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(ax, ay);
      g.lineTo(0, this.h);
      g.moveTo(ax, ay);
      g.lineTo(w, this.h);
      g.stroke();
    }
    const [mx, my] = space ? to : spot;
    g.strokeStyle = '#fff';
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(mx, my, 10, 0, 7);
    g.stroke();
    drawSpot(g, mx, my, 5);
    /* 名前は惑星の内側へ、通る空気の量は光の線の上へ */
    const [lx, ly] = spotAt(c, s.sun, R - 28);
    if (space) drawLabel(g, '宇宙から見る位置', Math.max(46, mx), my - 18, { align: 'center', weight: 700 });
    else {
      /* 夜の側では、マークの右に添える */
      if (s.sun < -25) drawLabel(g, '立つ場所', mx + 16, my + 4, { weight: 700 });
      else
        drawLabel(
          g,
          '立つ場所',
          Math.max(32, Math.min(w - 32, lx - (s.sun > 45 ? 14 : 0))),
          ly + (s.sun > 40 ? 18 : 6),
          {
            align: 'center',
            weight: 700,
          },
        );
      if (inside && p.mass !== null) {
        const m = massText(p.mass);
        drawLabel(g, `通る空気 ${m}`, Math.min(w - 8, Math.max(x0 + 6, (x0 + to[0]) / 2 + 60)), to[1] - 9, {
          align: x0 > w - 110 ? 'right' : 'left',
          weight: 700,
          size: 13,
        });
      }
    }
  }

  /** 太陽の反対側から届く満月の光 */
  private moonlight(g: CanvasRenderingContext2D, c: Globe, rt: number, [x, y]: readonly [number, number]): void {
    const at = c.cx - Math.sqrt(Math.max(0, rt * rt - (c.cy - y) ** 2));
    g.strokeStyle = '#c9d6ee';
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(Math.min(at, x), y);
    g.stroke();
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(Math.min(at, x), y);
    g.lineTo(x, y);
    g.stroke();
    drawLabel(g, '満月の光', 6, y - 17, { color: '#c9d6ee' });
  }

  /** 保存した画像に、進む光の粒を重ねて出す。t は秒で、0 なら粒を描かない */
  frame(t: number): void {
    const g = fitContext(this.cv, this.w, this.h, pixelRatio(2));
    if (!g || !this.w) return;
    g.drawImage(this.still, 0, 0, this.w, this.h);
    if (t > 0) drawDots(g, this.marks, t, 3.5);
  }
}

/** 通る空気の量の書き方 */
export const massText = (v: number): string =>
  `${v >= 10 ? v.toFixed(0) : v >= 0.95 ? v.toFixed(1) : Number(v.toPrecision(v < 0.1 ? 1 : 2))} 倍`;
