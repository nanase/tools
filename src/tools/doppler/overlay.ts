/** 立体図に重ねる線と字: 音の出どころ・聞き手・進む向き・波の間隔・マッハコーン・縮尺 */
import { clamp } from '@lib/num/clamp';
import { nice } from '@lib/ui/scope';
import type { Camera, V3 } from './camera';
import { clearFit, dot, font, lines, text } from './canvas-text';
import { type Heard, topFreq } from './heard';
import { HEAD, type Place } from './layout';
import { CONE, HIGH, INK, INK2, LOW, pitchCss, SKY } from './palette';
import type { SourceId } from './sources';
import type { Viewer } from './viewer';

const LABEL = 12.5;
/** 同じ所に出る字をずらす間隔 */
const ROW = 19;

export interface OverlayScene {
  src: SourceId;
  place: Place;
  heard: Heard[];
  /** 音源の今の速さ [m/s] とマッハ数 */
  v: number;
  mach: number;
  /** すれ違う距離・図の端までの長さ [m] */
  dist: number;
  half: number;
  /** 波面（図の単位）。出た順の新しいほうから */
  waves: readonly { x: number; r: number }[];
  /** 図を隠す濃さ。音源が左へ戻ったときの切り替わりに使う */
  veil: number;
  narrow: boolean;
  /** 左下に操作の案内が出ているか */
  hint: boolean;
}
type Scale = { x: number; y: number; scale: number };

/** 音を出したときの音源の x [図の単位] */
export const heardX = (h: Heard, place: Place, v: number): number => place.car[0] - v * h.e.delay * place.unit;

export class Overlay {
  private g!: CanvasRenderingContext2D;
  private w = 0;
  private h = 0;
  private s!: OverlayScene;
  /** 置いた字の中央と幅の半分。重なりを避けるのに使う */
  private taken: { x: number; y: number; w: number }[] = [];

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly cam: Camera,
    private readonly viewer: Viewer,
  ) {}

  draw(s: OverlayScene): void {
    const fit = clearFit(this.canvas);
    if (!fit) return;
    Object.assign(this, fit);
    this.s = s;
    this.taken = [];
    const { g } = this;
    if (s.veil > 0) {
      g.globalAlpha = s.veil;
      g.fillStyle = SKY;
      g.fillRect(0, 0, this.w, this.h);
      g.globalAlpha = 1;
    }
    this.paths();
    this.listener();
    s.heard.forEach((h, i) => {
      this.origin(h, i);
    });
    if (s.v) {
      this.heading();
      if (s.mach < 1) this.spacing();
    }
    if (s.mach > 1) this.cone();
    if (this.viewer.el > 75 && this.viewer.inEye < 0.1) this.scale();
  }

  /**
   * 字を中央そろえで置く。ほかの字と重なれば up の向きへずらし、左下の案内からは上へ逃がす。
   * 左上の読み取りと右上の凡例に重なれば出さない
   */
  private label(s: string, x0: number, y0: number, color: string, up: 1 | -1 = -1): void {
    const { g, taken } = this,
      n = this.s.narrow,
      f = font(LABEL, 600);
    g.font = f;
    const w = g.measureText(s).width / 2 + 5,
      x = Math.max(w + 6, Math.min(this.w - w - 6, x0));
    let y = y0;
    for (let i = 0; i < 6; i++) {
      if (!taken.some((q) => Math.abs(q.x - x) < q.w + w && Math.abs(q.y - y) < ROW)) break;
      y += up * ROW;
    }
    if (this.s.hint && x - w < 190 && y > this.h - 48) y = this.h - 54;
    taken.push({ x, y, w });
    const onRead = x - w < (n ? 175 : 235) && y < (n ? 88 : 118),
      onLegend = !n && x + w > this.w - 165 && y < 72;
    if (onRead || onLegend || y <= 12 || y >= this.h - 4) return;
    text(g, s, x, y, color, { align: 'center', font: f, halo: SKY });
  }

  private carAt(x: number, z: number): Scale {
    return this.cam.project([x, 0, z * this.s.place.carK]);
  }
  /** 人の体を見ていて、線の行き先にできるか */
  private get outside(): boolean {
    return this.viewer.inEye < 0.7;
  }

  /** 音の出どころから聞き手への線 */
  private paths(): void {
    const { g, s, cam } = this,
      { man, manK } = s.place,
      ear = cam.project([man[0], man[1], manK * HEAD]);
    for (const h of s.heard) {
      const p = this.carAt(heardX(h, s.place, s.v), 1.5),
        color = pitchCss(h.sign);
      if (!p.scale) continue;
      g.lineWidth = 2;
      g.strokeStyle = color;
      if (ear.scale && this.outside) {
        g.setLineDash([6, 5]);
        lines(g, [
          [p.x, p.y],
          [ear.x, ear.y],
        ]);
        g.setLineDash([]);
      }
      dot(g, p.x, p.y, 4.5, color, SKY);
    }
  }

  private listener(): void {
    const { cam, s } = this,
      { man, manK } = s.place,
      foot = cam.project([man[0], man[1], 0]),
      ear = cam.project([man[0], man[1], manK * HEAD]);
    if (!foot.scale || !this.outside) return;
    const d = Math.round(s.dist * 2) / 2;
    this.label(`聞き手（すれ違う距離 ${d} m）`, foot.x, Math.max(foot.y, ear.y + 14) + 24, INK, 1);
  }

  /** いつどこで出た音か。出た所が図の外なら、その向きの端に書く */
  private origin(h: Heard, i: number): void {
    const { g, s, cam } = this,
      x = heardX(h, s.place, s.v),
      o = this.carAt(x, 1.5),
      color = pitchCss(h.sign),
      ago = h.e.delay.toFixed(h.e.delay < 0.1 ? 3 : 2),
      hz = `${topFreq(h)} Hz`;
    if (!o.scale || o.x < 0 || o.x > this.w || o.y > this.h) {
      const { side, ahead } = cam.bearing([x, 0, 0]),
        behind = ahead < 0 && Math.abs(side) < -ahead;
      if (behind || (o.scale && o.x >= 0 && o.x <= this.w))
        this.label(
          `↓ ${hz} は ${ago} 秒前に${behind ? '後ろ' : '手前'}で出た`,
          behind ? this.w / 2 : o.x,
          this.h - 14 - i * 20,
          color,
        );
      else if (side > 0) this.label(`${hz} は ${ago} 秒前に右で出た →`, this.w, this.h * 0.56 + i * 20, color, 1);
      else this.label(`← ${hz} は ${ago} 秒前に左で出た`, 0, this.h * 0.56 + i * 20, color, 1);
      return;
    }
    /* 上から見るほど車の屋根が大きく見えるので、字を離す */
    const top = this.carAt(x, 4.4),
      tilt = Math.max(0, Math.sin((this.viewer.el * Math.PI) / 180) - 0.5) * 5 * s.place.carK * top.scale,
      above = Math.min(top.scale ? top.y - 10 - tilt : o.y - 60, o.y - 34),
      ceil = s.narrow ? 108 : 136,
      /* 上に読み取りの欄があって入らなければ、下に書く */
      y = above >= ceil ? above : Math.max(ceil, o.y + 36);
    if (o.y - y > 24) {
      g.strokeStyle = color;
      g.lineWidth = 1.2;
      lines(g, [
        [o.x, o.y - 5],
        [o.x, y + 5],
      ]);
    }
    const what = s.heard[1] ? `${hz} は` : 'いま聞こえる音は';
    this.label(`${what} ${ago} 秒前にここで出た`, clamp(o.x, 100, this.w - 100), y, color);
  }

  /** 音源の前に描く、進む向きの矢印 */
  private heading(): void {
    const { g, s } = this,
      { car, carK } = s.place,
      at = (x: number, y: number): Scale => this.cam.project([car[0] + x * carK, y * carK, 0.05]),
      x = s.src === 'horn' ? 3.4 : s.src === 'siren' ? 3.6 : 2,
      [tail, tip, a, b] = [at(x, 0), at(x + 2.6, 0), at(x + 1.7, 0.7), at(x + 1.7, -0.7)];
    if (![tail, tip, a, b].every((p) => p.scale)) return;
    g.strokeStyle = INK;
    g.lineWidth = 2.2;
    g.lineCap = g.lineJoin = 'round';
    lines(g, [[tail.x, tail.y], [tip.x, tip.y], null, [a.x, a.y], [tip.x, tip.y], [b.x, b.y]]);
    g.lineCap = 'butt';
  }

  /** 真上と真横で、前と後ろの波の間隔を静止時と比べる */
  private spacing(): void {
    const { g, s, cam } = this,
      { key } = this.viewer;
    if (key !== 'top' && key !== 'side') return;
    const i = s.narrow ? 1 : 2,
      [a, b] = [s.waves[i], s.waves[i + 1]];
    if (!a || !b) return;
    const side = key === 'side';
    for (const k of [1, -1] as const) {
      const p = cam.project([a.x + k * a.r, 0, 0.1]),
        q = cam.project([b.x + k * b.r, 0, 0.1]),
        y = p.y + (side ? 44 : 0),
        color = k > 0 ? HIGH : LOW;
      if (Math.min(p.x, q.x) < 24 || Math.max(p.x, q.x) > this.w - 24) continue;
      g.strokeStyle = color;
      g.lineWidth = 1.6;
      lines(g, [[p.x, y - 5], [p.x, y + 5], null, [p.x, y], [q.x, y], null, [q.x, y - 5], [q.x, y + 5]]);
      if (side) {
        g.globalAlpha = 0.5;
        g.lineWidth = 1;
        lines(g, [[p.x, p.y], [p.x, y], null, [q.x, q.y], [q.x, y]]);
        g.globalAlpha = 1;
      }
      this.label(`波の間隔は静止時の ${(1 - k * s.mach).toFixed(2)} 倍`, (p.x + q.x) / 2, y + 20, color, 1);
    }
  }

  private cone(): void {
    const { s, cam } = this,
      back = 26,
      rise = back * Math.tan(Math.asin(1 / s.mach)),
      x = s.place.car[0] - back,
      at: V3 = this.viewer.el > 60 ? [x, rise, 0] : [x, 0, rise],
      p = cam.project(at);
    if (p.scale) this.label('マッハコーン（外は無音）', p.x, p.y - 12, CONE);
  }

  private scale(): void {
    const { g, s } = this,
      m = nice(s.half / (s.narrow ? 5 : 3)),
      len = this.cam.project([0, 0, 0]).scale * s.place.unit * m,
      x = this.w - 18 - len,
      y = this.h - 16;
    g.strokeStyle = INK2;
    g.lineWidth = 1.4;
    lines(g, [
      [x, y - 5],
      [x, y],
      [x + len, y],
      [x + len, y - 5],
    ]);
    text(g, `${m} m`, x + len / 2, y - 7, INK2, { align: 'center', halo: SKY });
  }
}
