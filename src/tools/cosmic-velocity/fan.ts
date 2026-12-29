/** 「全方向」の図。1 つの場所から、同じ速さで全方向へいっせいに打つ。地球・太陽系・銀河系の 3 つに分けて描く */
import { fitContext } from '@lib/gfx/canvas';
import { PLANETS } from './bodies';
import { drawCannon } from './cannon';
import { galaxyPath } from './galaxy';
import { kepler } from './kepler';
import { outlined } from './overlay';
import { ARM_R, armAngle, BAR } from './points';
import {
  AU,
  E_DIR,
  E_POS,
  fromGal,
  GM_E,
  GM_S,
  mapAxes,
  R_E,
  R_S,
  R0,
  S_OUT,
  SOI,
  SUN_V,
  toGal,
  V_E,
  V1,
  V2,
} from './space';
import { add, dot, len, mul, unit, type V } from './vec';

type G = CanvasRenderingContext2D;
type Point = [number, number];
type Kind = 'fall' | 'orbit' | 'escape';
/** 行き先ごとの色（落下・周回・脱出） */
export const FAN_COLOR: Record<Kind, string> = { fall: '#f0785a', orbit: '#f2c230', escape: '#5fd0ea' };
interface Shot {
  kind: Kind;
  p: Point[];
}
export type FanId = 'earth' | 'sun' | 'galaxy';

const TAU = 2 * Math.PI;
/** 太陽系と銀河系の図で打つ方向の数 */
const N = 72;
/** 図の短い辺の半分に当たる長さ。太陽系は km、銀河系は kpc */
const WIDE = { sun: 9.6 * AU, galaxy: 23 };

/** 地球の図の余白。弾が届く高さの何倍までを図の半分に入れるか */
const FIT = 1.3;

/** 近すぎる点を省き、図の外へ出たら終える */
function thin(ps: readonly Point[], limit: number): Point[] {
  const out: Point[] = [];
  for (const q of ps) {
    const last = out[out.length - 1];
    if (last && Math.hypot(q[0] - last[0], q[1] - last[1]) < 0.006) continue;
    out.push(q);
    if (Math.hypot(q[0], q[1]) > limit) break;
  }
  return out;
}

/** 地球の図の座標。半径を対数で縮め、遠くまで上がって落ちる道も入れる */
function shrink(p: V): Point {
  const r = len(p) / R_E,
    k = (1 + 0.8 * Math.log(Math.max(1, r))) / r / R_E;
  return [p[0] * k, p[1] * k];
}
/** 地平線の右から左まで、5 度おきに打つ */
function fromEarth(v: number): Shot[] {
  const w = Math.abs(v - V1) < 0.05 ? V1 : v;
  return Array.from({ length: 37 }, (_, i) => {
    /* ちょうど真上では道の面が決まらないので、少し傾ける */
    const a = i === 18 ? Math.PI / 2 - 5e-4 : (i * Math.PI) / 36,
      o = kepler(GM_E, [0, R_E * (1 + 1e-9), 0], [w * Math.cos(a), w * Math.sin(a), 0], { out: SOI, hit: R_E });
    const p = thin(o.p.map(shrink), Infinity);
    if (!o.out) return { kind: o.hit ? 'fall' : 'orbit', p };
    const n = o.p.length,
      last = o.p[n - 1],
      dir = unit(add(last, o.p[n - 2], -1));
    for (let k = 1; k < 40; k++) p.push(shrink(add(last, dir, len(last) * (1.3 ** k - 1))));
    return { kind: 'escape', p };
  });
}

/** 地球を離れた後の速さ。離れられなければ 0 */
const excess = (v: number): number => (v > V2 ? Math.sqrt(v * v - V2 * V2) : 0);
const around = (f: (a: number) => Shot | null): Shot[] =>
  Array.from({ length: N }, (_, i) => f((i / N) * TAU)).filter((s) => s !== null);

/** 地球の公転の面の中で、全方向へ打つ */
function fromSun(v: number): Shot[] {
  const w = excess(v);
  if (!w) return [];
  return around((a) => {
    const dir = add(mul(E_DIR, Math.cos(a)), E_POS, Math.sin(a)),
      o = kepler(GM_S, mul(E_POS, AU), add(mul(E_DIR, V_E), dir, w), { out: S_OUT, hit: R_S, n: 300 }),
      p = o.p.map((q): Point => [dot(q, E_POS) / WIDE.sun, dot(q, E_DIR) / WIDE.sun]);
    return { kind: o.out ? 'escape' : o.hit ? 'fall' : 'orbit', p: thin(p, 2.4) };
  });
}
/** 銀河系の円盤の面の中で、全方向へ打つ。太陽系を離れられない方向は除く */
function fromGalaxy(v: number): Shot[] {
  const w = excess(v);
  if (!w) return [];
  return around((a) => {
    const u = add(mul(E_DIR, V_E), fromGal([Math.sin(a), Math.cos(a), 0]), w),
      rest = dot(u, u) - (2 * GM_S) / AU;
    if (rest <= 0) return null;
    const o = kepler(GM_S, mul(E_POS, AU), u, { out: S_OUT, n: 2 }),
      g = galaxyPath(add(SUN_V, toGal(mul(unit(o.v[o.v.length - 1]), Math.sqrt(rest)))), 4.2e8, 90),
      p = g.p.map((q): Point => [q[0] / WIDE.galaxy, q[1] / WIDE.galaxy]);
    return { kind: g.free ? 'escape' : 'orbit', p: thin(p, 2.6) };
  });
}

interface Pane {
  id: FanId;
  cv: HTMLCanvasElement;
  shoot: (v: number) => Shot[];
  /** 打つ方向の数 */
  total: number;
  /** 打つ場所 */
  from: Point;
  shots: Shot[];
  back?: { key: string; cv: HTMLCanvasElement };
}

const rand = (i: number): number => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
/** 太陽系の図に描く惑星と、その向き */
const SHOWN = [PLANETS[3], PLANETS[4]].map((q, i) => ({ ...q, a: [0.75, 2.3][i] }));

export class Fan {
  private readonly panes: Pane[];
  private dirty = true;
  private v = 11.2;
  /** 弾の進み（0〜1） */
  private phase = 0;
  /** 地球の図の縮尺 */
  private reach = 0;
  private globe: HTMLCanvasElement | null = null;
  private map: ImageData | null = null;

  /**
   * @param calm 動きを減らす。弾を飛ばさず、線だけを出す
   * @param counted 方向の数が変わったときに呼ぶ
   */
  constructor(
    cvs: Record<FanId, HTMLCanvasElement>,
    earth: string,
    private readonly calm: boolean,
    private readonly counted: (id: FanId, escaped: number, total: number) => void,
    wake: () => void,
  ) {
    const pane = (id: FanId, shoot: Pane['shoot'], total: number, from: Point): Pane => ({
      id,
      cv: cvs[id],
      shoot,
      total,
      from,
      shots: [],
    });
    this.panes = [
      pane('earth', fromEarth, 37, [0, 1]),
      pane('sun', fromSun, N, [AU / WIDE.sun, 0]),
      pane('galaxy', fromGalaxy, N, [-R0 / WIDE.galaxy, 0]),
    ];
    const im = new Image();
    im.onload = () => {
      const q = document.createElement('canvas');
      q.width = 1024;
      q.height = 512;
      const c = q.getContext('2d', { willReadFrequently: true });
      if (!c) return;
      c.drawImage(im, 0, 0, 1024, 512);
      this.map = c.getImageData(0, 0, 1024, 512);
      this.globe = null;
      wake();
    };
    im.src = earth;
  }

  set speed(v: number) {
    if (v === this.v && !this.dirty) return;
    this.v = v;
    this.dirty = true;
  }

  draw(dt: number, dpr: number): void {
    if (!this.calm) this.phase = (this.phase + dt / 5.5) % 1;
    if (this.dirty) {
      this.dirty = false;
      for (const q of this.panes) {
        q.shots = q.shoot(this.v);
        this.counted(q.id, q.shots.filter((s) => s.kind === 'escape').length, q.total);
      }
    }
    for (const q of this.panes) this.drawPane(q, dt, dpr);
  }

  /** 地球の図を、弾が届く高さに合わせて引く */
  private fitEarth(shots: readonly Shot[], dt: number): number {
    const stay = shots.filter((s) => s.kind !== 'escape'),
      far = stay.length ? Math.max(1.25, ...stay.flatMap((s) => s.p.map(([x, y]) => Math.hypot(x, y)))) : 1.9,
      want = Math.min(6, far * FIT);
    this.reach = this.calm || !this.reach ? want : this.reach + (want - this.reach) * (1 - Math.exp(-dt * 7.7));
    return this.reach;
  }

  private drawPane(q: Pane, dt: number, dpr: number): void {
    const w = q.cv.clientWidth,
      h = q.cv.clientHeight,
      c = w && h ? fitContext(q.cv, w, h, dpr) : null;
    if (!c) return;
    const half = Math.min(w, h) / 2,
      large = half > 90,
      /* 地球の図は、弾が届く高さまでを見出しの下に収める */
      top = large ? 74 : 36,
      r = Math.min(half / FIT, (h - top - 4) / 2),
      cy = q.id === 'earth' ? Math.max(h / 2, top + r) : h / 2,
      /* 太陽系を離れられない速さでは、地球の軌道のあたりを大きく見せる */
      zoom = q.id === 'earth' ? 1 / this.fitEarth(q.shots, dt) : q.id === 'sun' && this.v < 14 ? 3.2 : 1,
      s = (q.id === 'earth' ? r * FIT : half) * zoom;
    c.drawImage(this.backdrop(q, s, w, h, dpr), 0, 0, w, h);
    c.translate(w / 2, cy);
    if (q.id === 'earth') {
      const a = s * 1.4;
      this.globe ??= this.drawGlobe();
      c.drawImage(this.globe, -a, -a, a * 2, a * 2);
    }
    c.lineJoin = 'round';
    this.drawShots(c, q, s);
    if (!this.calm) this.drawBalls(c, q, s);
    this.drawOrigin(c, q, s, w, large);
    if (large) this.drawNames(c, q, s, w, h);
  }

  private drawShots(c: G, q: Pane, s: number): void {
    for (const kind of ['orbit', 'fall', 'escape'] as const) {
      const shots = q.shots.filter((o) => o.kind === kind),
        few = kind === 'orbit' && shots.length <= 8,
        alpha = kind === 'escape' ? 0.75 : kind === 'fall' ? 0.6 : few ? 0.9 : 0.55,
        /* 銀河系を回る道は 1 周しても元の所へ戻らないので、終わりを薄くして切れ目を見せない */
        fade = q.id === 'galaxy' && kind === 'orbit' ? 6 : 1;
      c.strokeStyle = FAN_COLOR[kind];
      c.lineWidth = few ? 2 : kind === 'escape' ? 1.3 : 1;
      for (let k = 0; k < fade; k++) {
        c.globalAlpha = alpha * (1 - k / fade);
        c.beginPath();
        for (const { p } of shots) {
          const n = p.length - 1,
            cut = (i: number): number => (i ? Math.round(n * (0.7 + (0.3 * i) / fade)) : 0);
          for (let i = cut(k); i <= (fade > 1 ? cut(k + 1) : n); i++) {
            if (i === cut(k)) c.moveTo(p[i][0] * s, -p[i][1] * s);
            else c.lineTo(p[i][0] * s, -p[i][1] * s);
          }
        }
        c.stroke();
      }
    }
    c.globalAlpha = 1;
  }

  private drawBalls(c: G, q: Pane, s: number): void {
    c.fillStyle = '#fff';
    for (const { p, kind } of q.shots) {
      const n = p.length - 1,
        i = Math.min(n, this.phase * p.length * (kind === 'escape' ? 1.05 : 1)),
        a = p[Math.floor(i)],
        b = p[Math.min(n, Math.floor(i) + 1)],
        k = i % 1,
        x = (a[0] + (b[0] - a[0]) * k) * s,
        y = -(a[1] + (b[1] - a[1]) * k) * s,
        away = Math.hypot(x - q.from[0] * s, y + q.from[1] * s);
      c.globalAlpha = Math.min(1, (1 - this.phase) * 6) * Math.min(1, Math.max(0, away - 6) / 40);
      c.beginPath();
      c.arc(x, y, 1.7, 0, TAU);
      c.fill();
    }
    c.globalAlpha = 1;
  }

  /** 打つ場所 */
  private drawOrigin(c: G, q: Pane, s: number, w: number, large: boolean): void {
    const x = q.from[0] * s,
      y = -q.from[1] * s;
    if (q.id === 'earth') {
      c.strokeStyle = 'rgba(255,255,255,.5)';
      c.setLineDash([3, 4]);
      c.lineWidth = 1.2;
      c.beginPath();
      c.moveTo(-w / 2, y);
      c.lineTo(w / 2, y);
      c.stroke();
      c.setLineDash([]);
      drawCannon(c, 0, y + 2, 0, -Math.PI / 2, large ? 0.72 : 0.42);
      return;
    }
    c.fillStyle = '#ffd24a';
    c.strokeStyle = '#02040a';
    c.lineWidth = 2;
    c.beginPath();
    c.arc(x, y, 4.5, 0, TAU);
    c.stroke();
    c.fill();
  }

  /** 中心のまわりの矢印。角度 a0 から a1 まで */
  private arc(c: G, r: number, a0: number, a1: number): void {
    c.strokeStyle = '#fff';
    c.fillStyle = '#fff';
    c.lineWidth = 2;
    c.beginPath();
    c.arc(0, 0, r, -a0, -a1, a1 > a0);
    c.stroke();
    const x = r * Math.cos(a1),
      y = -r * Math.sin(a1),
      q = Math.sign(a1 - a0),
      dir = Math.atan2(-Math.cos(a1) * q, -Math.sin(a1) * q);
    c.beginPath();
    for (const [d, turn] of [
      [7, 0],
      [5, 2.2],
      [5, -2.2],
    ])
      c.lineTo(x + d * Math.cos(dir + turn), y + d * Math.sin(dir + turn));
    c.fill();
  }

  private drawNames(c: G, q: Pane, s: number, w: number, h: number): void {
    const x = q.from[0] * s,
      y = -q.from[1] * s + 13;
    if (q.id === 'earth') outlined(c, '地平線', w / 2 - 8, y, { align: 'right', color: '#dfe5e9' });
    else if (q.id === 'sun') {
      outlined(c, '地球', x + 9, y, { color: '#ffe08a' });
      for (const p of SHOWN) {
        const r = (s * p.r) / WIDE.sun,
          px = r * Math.cos(p.a),
          py = -r * Math.sin(p.a);
        if (Math.abs(px) < w / 2 && py > -h / 2 + 100) outlined(c, p.name, px + 9, py, { color: '#dfe5e9' });
      }
      const r = (s * AU) / WIDE.sun;
      this.arc(c, r + 9, 0.25, 1.5);
      outlined(c, '公転', r + 16, -r - 12, { color: '#fff' });
    } else {
      const r = (s * R0) / WIDE.galaxy;
      outlined(c, '太陽', x - 9, y, { align: 'right', color: '#ffe08a' });
      this.arc(c, r + 9, Math.PI - 0.25, Math.PI - 1.2);
      outlined(c, '回転', -r - 10, -r - 8, { align: 'center', color: '#fff' });
    }
  }

  /** 線の下の絵。大きさが変わるまで使い回す */
  private backdrop(q: Pane, s: number, w: number, h: number, dpr: number): HTMLCanvasElement {
    const key = `${w}x${h}x${dpr}x${q.id === 'earth' ? 0 : Math.round(s)}`;
    if (q.back?.key === key) return q.back.cv;
    const cv = document.createElement('canvas'),
      c = fitContext(cv, w, h, dpr);
    if (c) {
      c.fillStyle = '#02040a';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#dfe9ff';
      for (let i = 0; i < 160; i++) {
        const r = 0.5 + 0.9 * rand(i * 7);
        c.globalAlpha = 0.15 + 0.6 * rand(i * 3 + 2) ** 3;
        c.fillRect(rand(i) * w, rand(i + 400) * h, r, r);
      }
      c.globalAlpha = 1;
      c.translate(w / 2, h / 2);
      if (q.id === 'sun') this.drawSolar(c, s);
      if (q.id === 'galaxy') this.drawGalaxy(c, s);
    }
    q.back = { key, cv };
    return cv;
  }

  private drawSolar(c: G, s: number): void {
    const disc = (x: number, y: number, r: number, fill: string | CanvasGradient): void => {
      c.fillStyle = fill;
      c.beginPath();
      c.arc(x, y, r, 0, TAU);
      c.fill();
    };
    for (const r of [...PLANETS.slice(0, 5).map((p) => p.r), AU]) {
      c.strokeStyle = r === AU ? 'rgba(125,184,240,.75)' : 'rgba(125,149,171,.4)';
      c.lineWidth = r === AU ? 1.3 : 1;
      c.beginPath();
      c.arc(0, 0, (s * r) / WIDE.sun, 0, TAU);
      c.stroke();
    }
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 26);
    g.addColorStop(0, '#fff6dc');
    g.addColorStop(0.16, '#ffdf98');
    g.addColorStop(0.3, 'rgba(255,190,90,.4)');
    g.addColorStop(1, 'rgba(255,170,60,0)');
    disc(0, 0, 26, g);
    for (const p of SHOWN) {
      const r = (s * p.r) / WIDE.sun;
      disc(r * Math.cos(p.a), -r * Math.sin(p.a), 4, p.color);
    }
  }

  private drawGalaxy(c: G, s: number): void {
    const k = s / WIDE.galaxy,
      dense = Math.min(1, (s / 200) ** 2),
      spread = (i: number): number => rand(i) + rand(i + 1e4) + rand(i + 2e4) - 1.5;
    const star = (R: number, a: number, col: string, alpha: number): void => {
      c.globalAlpha = alpha;
      c.fillStyle = col;
      c.beginPath();
      c.arc(-R * k * Math.cos(a), -R * k * Math.sin(a), 0.75, 0, TAU);
      c.fill();
    };
    c.globalCompositeOperation = 'lighter';
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 13 * k);
    g.addColorStop(0, 'rgba(255,214,150,.75)');
    g.addColorStop(0.2, 'rgba(200,160,130,.32)');
    g.addColorStop(0.5, 'rgba(80,100,170,.16)');
    g.addColorStop(1, 'rgba(60,80,160,0)');
    c.fillStyle = g;
    c.beginPath();
    c.arc(0, 0, 13 * k, 0, TAU);
    c.fill();
    for (let i = 0; i < 9000 * dense; i++) {
      const arm = i % 4,
        R = ARM_R + 12.3 * rand(i) ** 1.2,
        a = armAngle(arm, R) + (spread(i + 7e4) * 1.1) / Math.sqrt(R);
      star(R, a, rand(i + 5e4) < 0.12 ? '#ff9fb4' : '#a9c4ff', (arm % 2 ? 0.16 : 0.27) * Math.exp(-(R - 3) / 11));
    }
    /* 中心の棒 */
    for (let i = 0; i < 1500 * dense; i++) {
      const u = spread(i + 1e5) * 4,
        v = (rand(i + 6e4) + rand(i + 11e4) - 1) * 1.1;
      star(Math.hypot(u, v), Math.atan2(v, u) + BAR, '#ffd59a', 0.11);
    }
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
  }

  /** 横から見た地球。大気の光まで含めて、半径の 1.4 倍の四角に描く */
  private drawGlobe(): HTMLCanvasElement {
    const size = 840,
      cv = document.createElement('canvas'),
      c = cv.getContext('2d'),
      R = size / 2.8,
      { map } = this,
      /* 上の端が大砲の場所、右が東。手前は南になる */
      { zero, east, pole } = mapAxes([0, 1, 0], [1, 0, 0]);
    cv.width = size;
    cv.height = size;
    if (!c) return cv;
    const im = c.createImageData(size, size);
    for (let j = 0; j < size; j++)
      for (let i = 0; i < size; i++) {
        const x = (i + 0.5 - size / 2) / R,
          y = (size / 2 - j - 0.5) / R,
          r = Math.hypot(x, y);
        if (r > 1) continue;
        const z = Math.sqrt(1 - r * r),
          n: V = [x, y, z],
          u = (Math.atan2(dot(n, east), dot(n, zero)) / TAU + 0.5) * 1023,
          v = (0.5 - Math.asin(dot(n, pole)) / Math.PI) * 511,
          at = (Math.floor(v) * 1024 + Math.floor(u)) * 4;
        let col = map ? [map.data[at], map.data[at + 1], map.data[at + 2]] : [18, 50, 96];
        if (map && col[2] > col[0] * 1.6) col = [12, 44, 92];
        const light = (0.25 + Math.max(0, z * 0.72 + x * 0.35 + y * 0.3)) * 1.25,
          o = (j * size + i) * 4;
        im.data[o] = col[0] * light;
        im.data[o + 1] = col[1] * light;
        im.data[o + 2] = col[2] * light + 8;
        im.data[o + 3] = 255 * Math.min(1, (1 - r) * R);
      }
    c.putImageData(im, 0, 0);
    c.globalCompositeOperation = 'destination-over';
    const g = c.createRadialGradient(size / 2, size / 2, R * 0.96, size / 2, size / 2, R * 1.35);
    g.addColorStop(0, 'rgba(90,160,255,.6)');
    g.addColorStop(0.3, 'rgba(70,130,240,.16)');
    g.addColorStop(1, 'rgba(60,120,240,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, size, size);
    return cv;
  }
}
