/**
 * 「電波の届き方」の図。動かない景色・電波の強さ・経路・塔と人・ラベル・吹き出し・位置の溝・聞こえる範囲のバーを重ねる。
 * つまみ（DOM のボタン）の位置も、ラベルと重ならないようにここで決めて返す
 */
import { clamp } from '@lib/num/clamp';
import { type Ctx, fitCanvas, trace } from '@lib/radio/canvas';
import { RM } from '@lib/ui/motion';
import { type Backdrop, paintBackdrop } from './backdrop';
import { LABEL_H, LABEL_W } from './contour';
import { FieldMap } from './field-map';
import { boat, person, plane, tower } from './figures';
import { Geometry, type Pt } from './geometry';
import { ContourLayer, Particles, Ramp } from './overlay';
import type { Palette } from './palette';
import { freqText } from './params';
import { type Box, BUBBLE_H, BUBBLE_W, Places, type Space } from './places';
import { ANTENNAS, horizonKm } from './propagation';
import { CELLS, HereCell } from './range-band';
import { CARRIER_MHZ, type Crossing, type Ray } from './reception';
import type { Station } from './scenes';
import type { Sim } from './sim';
import type { View } from './views';
import { WAVE_SPEED, Waves, WaveTrain } from './waves';

/** つまみ。tx・tx2・rx は横の位置、txh・rxh は高さ、rot は向き */
export type GripId = 'tx' | 'tx2' | 'rx' | 'txh' | 'rxh' | 'rot';
export type Grips = Map<GripId, Pt>;

/** いちばん強い経路との差がこれより大きい経路は描かない [dB] */
const FAINT = 25;
/** 地形を替えたときに、前の絵を消していく時間 [ms] */
const FADE_MS = 320;
/** 吹き出しの波の点の数 */
export const BUBBLE_POINTS = 100;
/** 濃淡の凡例に出す電界強度 [dBµV/m]。幅に入るものを、前から順に選ぶ */
const SCALES: readonly (readonly number[])[] = [
  [100, 80, 60, 40, 20, 0],
  [100, 60, 20],
  [100, 20],
];

export interface Frame {
  now: number;
  /** 前の絵からの秒数 */
  dt: number;
  /** 原音を出している */
  raw: boolean;
  /** 測った音の SINAD [dB] */
  sinad: number | null;
  /** 図に重ねて置いた、数値の並びと B 局の設定欄 */
  hud: Box | null;
  tools: Box | null;
  /** 右上に、B 局・飛行機のボタンを重ねている */
  buttons: boolean;
  /** つまみを指で押す画面 */
  coarse: boolean;
}

const lossOf = (over: readonly Crossing[]) => over.reduce((s, o) => s + o.loss, 0);

export class Stage {
  readonly map = new FieldMap();
  readonly train = new WaveTrain();
  /** 吹き出しの波。送った音と、受けた音 */
  readonly sent = new Float32Array(BUBBLE_POINTS);
  readonly heard = new Float32Array(BUBBLE_POINTS);
  /** 番組そのもの（原音のときに描く） */
  readonly source = new Float32Array(BUBBLE_POINTS);
  g!: Geometry;
  view: View = 'wave';

  private c!: Palette;
  private q!: Ctx;
  private backdrop!: Backdrop;
  private waves!: Waves;
  private ramp!: Ramp;
  private readonly shade = document.createElement('canvas');
  private readonly contour = new ContourLayer();
  private readonly particles = new Particles();
  private readonly places = new Places();
  private readonly here = new HereCell();
  private fade: { image: HTMLCanvasElement; from: number } | null = null;

  constructor(private readonly canvas: HTMLCanvasElement) {}

  /** 大きさ・地形・配色が変わったときに、動かない絵から作り直す */
  layout(sim: Sim, c: Palette): void {
    const { q, w, h } = fitCanvas(this.canvas);
    this.q = q;
    this.c = c;
    this.g = new Geometry(w, h, sim.terrain);
    this.backdrop = paintBackdrop(this.g, c);
    this.waves = new Waves(this.g);
    this.ramp = new Ramp(c.dark);
    this.refresh(sim);
  }

  /** 今の図を保存し、次の図から薄く消していく */
  leave(now: number): void {
    const image = document.createElement('canvas');
    image.width = this.canvas.width;
    image.height = this.canvas.height;
    image.getContext('2d')?.drawImage(this.canvas, 0, 0);
    this.fade = { image, from: now };
  }

  setView(v: View, sim: Sim): void {
    this.view = v;
    this.refresh(sim);
  }

  private refresh(sim: Sim): void {
    this.map.reset();
    this.contour.forget();
    this.rebuild(sim);
  }

  /** 条件が変わったときに、波紋の濃さを求め直す（ほかの表し方は step が求める） */
  rebuild(sim: Sim): void {
    if (this.view === 'wave') this.waves.rebuild(sim.reception, sim.now);
  }

  /** 1 コマ進める。描き直すものがあれば true */
  step(now: number, dt: number, sim: Sim): boolean {
    const move = !RM.matches;
    if (move) this.train.advance(WAVE_SPEED * dt);
    if (this.view === 'wave' || !this.map.step(now, sim.reception, this.g)) return move;
    if (this.view === 'shade') this.ramp.paint(this.shade, this.g, this.map);
    else if (this.view === 'contour') this.contour.paint(this.g, this.map, this.c);
    return true;
  }

  /* ---------- 1 枚の絵 ---------- */
  draw(sim: Sim, f: Frame): Grips {
    const { q, g, c, places } = this,
      { s, now: o } = sim,
      txTip = g.mastTip(s.tx),
      rxTip = g.poleTip(s.rx),
      solid: Box[] = [];
    if (f.tools) solid.push({ x: f.tools.x - 4, y: f.tools.y - 4, w: f.tools.w + 8, h: f.tools.h + 8, hard: true });
    if (f.buttons) solid.push({ x: g.w - 166, y: 0, w: 166, h: 40, hard: true });
    if (f.hud) solid.push({ x: 0, y: 0, w: f.hud.w + 14, h: 54, hard: true });
    places.clear();
    places.add(...solid);
    const space: Space = {
      w: g.w,
      ground: g.ground,
      tagTop: g.narrow ? 4 : 46,
      bubbleTop: g.narrow ? (s.tx2.on ? 44 : 5) : 58,
      land: (x) => g.land(g.kmAt(x)),
      buildings: (b) =>
        g.terrain.def.buildings.filter(
          (l) => g.x(l.x) > b.x - 8 && g.x(l.x) < b.x + b.w + 8 && b.y + b.h > g.ground - g.up(l.h),
        ).length,
    };

    q.globalAlpha = 1;
    q.drawImage(this.backdrop.back, 0, 0, g.w, g.h);
    this.field(sim, f);
    q.drawImage(this.backdrop.front, 0, 0, g.w, g.h);

    /* つまみの位置は先に決め、ラベルと吹き出しはそこを避ける */
    const grips = this.grips(sim, f, solid);
    const marks = this.rays(sim);
    if (o.b) this.edged(() => tower(q, g, c, s.tx2, c.accent));
    const horizon = this.horizon(sim);
    this.edged(() => tower(q, g, c, s.tx, c.ch2));
    if (g.terrain.wet(s.rx.x)) boat(q, g, c, s.rx.x);
    this.edged(() => person(q, g, c, s.rx, this.view === 'shade' ? this.ramp.css(o.own ? 1 : 0, o.shownE) : c.hud));
    if (s.plane.on) this.plane(s.plane.x);

    places.add(
      { x: txTip.x - 5, y: txTip.y - 6, w: 10, h: 30 },
      { x: rxTip.x - 22, y: rxTip.y - 12, w: 44, h: g.ground - rxTip.y },
    );
    const name = s.tx2.on ? this.placeName(s.tx2, s.rx.x - s.tx2.x, s.tx2.off, space) : null;
    if (horizon) this.tag('hz', `見通しの限界 ${horizon.km} km`, horizon.x, g.ground - 46, c.ch2, space);
    this.bubbles(sim, f, txTip, rxTip, space);
    if (name) this.text(name.text, name.at.x, name.at.y, c.accent, 'left', `600 11px ${c.sans}`);
    this.tags(o.rays[0], marks, space);
    if (this.view === 'contour') this.contourLabels(sim, rxTip);
    this.scale();
    this.rail(sim, grips);
    this.bandRow(sim, f);
    if (this.fade) {
      const a = 1 - (f.now - this.fade.from) / FADE_MS;
      if (a <= 0 || RM.matches) this.fade = null;
      else {
        q.globalAlpha = a * a;
        q.drawImage(this.fade.image, 0, 0, g.w, g.h);
        q.globalAlpha = 1;
      }
    }
    return grips;
  }
  /** 前の絵を消している途中 */
  get fading(): boolean {
    return this.fade !== null;
  }

  /** 電波の強さ。線と粒は、数値の並びと B 局の設定の裏を避ける */
  private field(sim: Sim, f: Frame): void {
    const { q, g, view } = this;
    if (view === 'wave') {
      this.waves.paint(this.train, this.c);
      q.drawImage(this.waves.canvas, 0, 0, this.waves.canvas.width * 2, this.waves.canvas.height * 2);
      return;
    }
    if (view === 'shade') {
      q.drawImage(this.shade, 0, 0, this.shade.width * 2, this.shade.height * 2);
      return;
    }
    q.save();
    q.beginPath();
    q.rect(0, 0, g.w, g.h);
    for (const b of [f.tools, f.hud]) if (b) q.rect(b.x, b.y, b.w, b.h);
    q.clip('evenodd');
    if (view === 'contour') q.drawImage(this.contour.canvas, 0, 0, g.w, g.h);
    else {
      const { tx, tx2 } = sim.s;
      this.particles.draw(
        q,
        g,
        this.map,
        [g.mastTip(tx), tx2.on ? g.mastTip(tx2) : null],
        RM.matches ? 0 : f.dt,
        this.c,
      );
    }
    q.restore();
  }

  /** 濃淡の上では、縁を付けて色に紛れないようにする */
  private edged(draw: () => void): void {
    if (this.view === 'shade') {
      this.q.save();
      this.q.shadowColor = this.c.halo;
      this.q.shadowBlur = (4 * this.canvas.width) / this.g.w;
      draw();
      draw();
      this.q.restore();
    }
    draw();
  }

  private text(s: string, x: number, y: number, color: string, align: CanvasTextAlign = 'center', font?: string): void {
    const { q, c } = this;
    q.font = font ?? `500 11px ${c.mono}`;
    q.textAlign = align;
    q.lineJoin = 'round';
    q.lineWidth = 3.5;
    q.strokeStyle = c.halo;
    q.strokeText(s, x, y);
    q.fillStyle = color;
    q.fillText(s, x, y);
  }
  private tag(id: string, s: string, x: number, y: number, color: string, space: Space): void {
    this.q.font = `500 11px ${this.c.mono}`;
    const at = this.places.tag(id, this.q.measureText(s).width + 6, x, y, space);
    if (at) this.text(s, at.x, at.y, color);
  }

  /* ---------- つまみ ---------- */
  private grips(sim: Sim, f: Frame, solid: readonly Box[]): Grips {
    const { g } = this,
      { s } = sim,
      out: Grips = new Map(),
      gap = f.coarse ? 32 : 27,
      railY = g.ground + 15,
      row: { id: GripId; x: number }[] = [
        { id: 'tx' as const, x: g.x(s.tx.x) },
        { id: 'rx' as const, x: g.x(s.rx.x) },
        ...(s.tx2.on ? [{ id: 'tx2' as const, x: g.x(s.tx2.x) }] : []),
      ].sort((a, b) => a.x - b.x);
    /* 溝の上のつまみは、重ならないように左右へずらす */
    for (let i = 0; i < row.length; i++) row[i].x = Math.max(row[i].x, i ? row[i - 1].x + gap : 13);
    for (let i = row.length - 1; i >= 0; i--)
      row[i].x = Math.min(row[i].x, i < row.length - 1 ? row[i + 1].x - gap : g.w - 13);
    for (const { id, x } of row) out.set(id, { x, y: railY });

    /** 候補のうち、ほかのつまみから離れた初めの所に置く。どれも絵の外に出るときは、絵の中へ寄せる */
    const put = (id: GripId, at: readonly (readonly [number, number])[]) => {
      const inside = at.filter(([x, y]) => x >= 10 && x <= g.w - 10 && y >= 10),
        list = inside.length ? inside : at.map(([x, y]) => [clamp(x, 12, g.w - 12), Math.max(12, y)] as const);
      let room = Number.NEGATIVE_INFINITY,
        best: Pt = { x: list[0][0], y: list[0][1] };
      for (const [x, y] of list) {
        let m = 99;
        for (const p of out.values()) m = Math.min(m, Math.hypot(p.x - x, p.y - y));
        for (const b of solid) if (x > b.x - 9 && x < b.x + b.w + 9 && y < b.y + b.h + 9) m -= 60;
        if (m > room) {
          room = m;
          best = { x, y };
        }
        if (m >= 24) break;
      }
      out.set(id, best);
      this.places.add({ x: best.x - 12, y: best.y - 12, w: 24, h: 24, hard: true });
    };
    const tx = g.mastTip(s.tx),
      rx = g.poleTip(s.rx),
      turns = ANTENNAS[s.rx.ant].directional;
    put(
      'txh',
      [4, 28, 52, 76, 100].flatMap((d) => [[tx.x - 15, tx.y + d] as const, [tx.x + 15, tx.y + d] as const]),
    );
    if (turns) {
      /* 人が端にいて、向けた先が絵の外に出るときは、真上の側へ回した所に置く */
      const a = (s.rx.dir * Math.PI) / 180,
        up = a > Math.PI / 2 ? -1 : 1,
        around = (turns: readonly number[]) =>
          [52, 70, 88, 106].flatMap((r) =>
            turns.map((d) => [rx.x + r * Math.cos(a + d), rx.y - r * Math.sin(a + d)] as const),
          );
      put('rot', [...around([0, 0.5, -0.5]), ...around([up, 1.4 * up, 1.8 * up])]);
    }
    const y = Math.min(g.ground - 11, rx.y + (turns ? 19 : 6));
    put(
      'rxh',
      [0, 26, 52, -26, -52].flatMap((d) => [25, -27, 49, -51].map((dx) => [rx.x + dx, y - d] as const)),
    );
    return out;
  }

  /* ---------- 経路 ---------- */
  private top({ edge }: Crossing): Pt {
    return { x: this.g.x(edge.x), y: this.g.ground - this.g.up(edge.h) - 2 };
  }

  private ray(pts: readonly Pt[], color: string, alpha: number, width: number, dash: number[] = []): void {
    const { q } = this;
    this.places.addRay(pts, alpha);
    q.save();
    q.lineJoin = 'round';
    trace(
      q,
      pts.flatMap((p) => [p.x, p.y]),
    );
    let w = width,
      a = alpha;
    if (this.view === 'shade') {
      w = Math.max(2, w);
      a = Math.max(0.5, a);
      q.globalAlpha = a * 0.8;
      q.strokeStyle = this.c.sky0;
      q.lineWidth = w + 3;
      q.stroke();
    }
    q.globalAlpha = a;
    q.strokeStyle = color;
    q.lineWidth = w;
    q.setLineDash(dash);
    q.stroke();
    q.restore();
  }

  /** 反射波・直接波・B 局の電波の経路。描いた反射の場所を、強い順に返す */
  private rays(sim: Sim): { ray: Ray; at: Pt }[] {
    const { g, c } = this,
      { s, now: o } = sim,
      from = g.mastTip(s.tx),
      to = g.poleTip(s.rx),
      alpha = (R: number) => clamp(0.25 + (R - o.best.R + 25) / 32, 0.14, 0.95),
      width = (R: number) => clamp(1 + (R - o.best.R + 22) / 14, 0.8, 2.6),
      /* 越える頂の上を通す。深く陰になる経路は破線にする */
      over = (list: readonly Crossing[], loss: number) => (loss > 1 ? list.map((p) => this.top(p)) : []),
      dash = (loss: number) => (loss > 6 ? [6, 5] : []),
      direct = o.rays[0];
    const marks = o.rays
      .filter((p) => p !== direct && p.R >= o.best.R - FAINT)
      .sort((a, b) => b.R - a.R)
      .slice(0, 6)
      .map((ray) => {
        const wall = ray.building ? (Math.sign(s.rx.x - ray.x) * ray.building.px * g.sx) / 2 : 0;
        return { ray, at: { x: g.x(ray.x) + wall, y: g.ground - g.up(ray.h) } };
      });
    for (const { ray, at } of marks)
      this.ray(
        [from, ...ray.over1.map((p) => this.top(p)), at, ...ray.over2.map((p) => this.top(p)), to],
        c.ch1,
        alpha(ray.R),
        width(ray.R),
      );
    const loss = lossOf(direct.over1);
    this.ray(
      [from, ...over(direct.over1, loss), to],
      c.ch2,
      Math.max(0.35, alpha(direct.R)),
      Math.max(1.2, width(direct.R)),
      dash(loss),
    );
    if (o.b)
      this.ray(
        [g.mastTip(s.tx2), ...over(o.b.over, o.b.loss), to],
        c.accent,
        alpha(o.b.R),
        width(o.b.R),
        dash(o.b.loss),
      );
    return marks;
  }

  /** 地球の丸みで見通せなくなる所の線 */
  private horizon(sim: Sim): { x: number; km: number } | null {
    const { q, g, c } = this,
      { s, now } = sim;
    if (!g.terrain.def.horizon) return null;
    const reach = horizonKm(sim.reception.mast(s.tx).top, Math.max(1, now.top)),
      km = s.tx.x + (s.rx.x < s.tx.x ? -reach : reach);
    if (km <= 0 || km >= g.km) return null;
    const x = g.x(km);
    q.strokeStyle = c.ch2;
    q.lineWidth = 1.2;
    q.globalAlpha = 0.85;
    q.setLineDash([3, 3]);
    q.beginPath();
    q.moveTo(x, g.ground - 40);
    q.lineTo(x, g.ground + 28);
    q.stroke();
    q.setLineDash([]);
    q.globalAlpha = 1;
    return { x, km: Math.round(reach) };
  }

  private plane(km: number): void {
    const { g } = this,
      h = g.terrain.planeHeight(km),
      [, low, high] = g.terrain.def.plane,
      x = g.x(km),
      y = g.ground - g.up(h);
    plane(this.q, this.c, x, y, h > low && h < high);
    this.places.add({ x: x - 16, y: y - 10, w: 32, h: 20 });
  }

  /* ---------- ラベルと吹き出し ---------- */
  private placeName(t: Station, away: number, off: number, space: Space): { text: string; at: Pt } {
    const { q, g, c } = this,
      tip = g.mastTip(t),
      text = `B 局 ${freqText(off)}`;
    q.font = `600 11px ${c.sans}`;
    const w = q.measureText(text).width;
    this.places.add({ x: tip.x - 5, y: tip.y - 6, w: 10, h: 30 });
    return { text, at: this.places.name(w, tip, away, space) };
  }

  /** 越える頂の陰と、反射波の遅れ */
  private tags(direct: Ray, marks: readonly { ray: Ray; at: Pt }[], space: Space): void {
    const { g, c } = this;
    for (const { edge, loss } of [...direct.over1].sort((a, b) => b.loss - a.loss))
      if (loss > (g.narrow ? 10 : 3))
        this.tag(
          `s${edge.name}`,
          `${edge.name}の陰 −${loss.toFixed(0)} dB`,
          g.x(edge.x),
          g.ground - g.up(edge.h) - 8,
          c.ch2,
          space,
        );
    for (const { ray, at } of marks.slice(0, 3))
      this.tag(
        ray.kind === 'plane' ? 'plane' : `${ray.kind}${ray.x.toFixed(1)}`,
        `反射 +${ray.us.toFixed(1)} µs`,
        at.x,
        ray.building ? g.ground - g.up(ray.building.h) - 7 : at.y - 12,
        c.ch1,
        space,
      );
  }

  /** 送った音と、受けた音の吹き出し */
  private bubbles(sim: Sim, f: Frame, txTip: Pt, rxTip: Pt, space: Space): void {
    const { c } = this,
      { s, now: o } = sim,
      pole = ANTENNAS[s.rx.ant].directional,
      still = RM.matches;
    const a = this.places.bubble('t', { tip: txTip, gap: 14, stay: 0.12, avoid: false, still }, space);
    this.bubble(a, txTip, `A 局 ${CARRIER_MHZ.toFixed(1)} MHz`, c.ch2, this.sent, null);
    const tip = { x: rxTip.x, y: rxTip.y - (pole ? 16 : 4) },
      b = this.places.bubble('r', { tip, gap: 40, stay: 0.035, avoid: true, still }, space);
    if (f.raw) this.bubble(b, tip, '聞こえる音 原音', c.ch2, this.source, null);
    else
      this.bubble(
        b,
        tip,
        s.tx2.on && !o.lost ? `聞こえる音 ${o.own ? 'B' : 'A'} 局` : '聞こえる音',
        o.own ? c.accent : c.ch1,
        this.heard,
        o.own ? null : this.sent,
      );
  }

  private bubble(at: Pt, tip: Pt, label: string, color: string, wave: Float32Array, ghost: Float32Array | null): void {
    const { q, c } = this,
      { x, y } = at,
      mid = y + 29;
    q.strokeStyle = color;
    q.lineWidth = 1;
    q.globalAlpha = 0.8;
    q.beginPath();
    q.moveTo(clamp(tip.x, x + 8, x + BUBBLE_W - 8), clamp(tip.y, y + 8, y + BUBBLE_H));
    q.lineTo(tip.x, tip.y - 5);
    q.stroke();
    q.globalAlpha = 1;
    q.fillStyle = c.hud;
    q.lineWidth = 1.2;
    q.beginPath();
    q.roundRect(x, y, BUBBLE_W, BUBBLE_H, 7);
    q.fill();
    q.stroke();
    q.font = `600 11px ${c.sans}`;
    q.textAlign = 'left';
    q.fillStyle = c.ink2;
    q.fillText(label, x + 8, y + 13);
    const line = (v: Float32Array, stroke: string, width: number, alpha: number) => {
      q.save();
      q.beginPath();
      q.rect(x + 2, y + 14, BUBBLE_W - 4, BUBBLE_H - 15);
      q.clip();
      q.globalAlpha = alpha;
      q.strokeStyle = stroke;
      q.lineWidth = width;
      q.lineJoin = 'round';
      q.beginPath();
      for (let i = 0; i < v.length; i++)
        q.lineTo(x + 7 + (i / (v.length - 1)) * (BUBBLE_W - 14), mid - clamp(v[i] * 17, -14, 14));
      q.stroke();
      q.restore();
    };
    if (ghost) line(ghost, c.ink3, 1, 0.75);
    line(wave, color, 1.5, 1);
  }

  /** 等高線の値 */
  private contourLabels(sim: Sim, tip: Pt): void {
    const { g, c, places } = this,
      two = sim.s.tx2.on,
      labels = this.contour.place({
        w: g.w,
        ground: g.ground,
        tip,
        landY: (x) => g.ground - g.land(g.kmAt(x)),
        blocked: (x, y, w, h) => places.hit({ x, y, w, h }),
        skip: (l) => g.narrow && two && l.level % 20 !== 0,
      });
    for (const l of labels)
      this.text(String(l.level), l.x, l.y + 4, l.station ? c.accent : c.ch2, 'center', `700 11px ${c.mono}`);
    places.add(...labels.map((l) => ({ x: l.x - LABEL_W / 2, y: l.y - LABEL_H / 2, w: LABEL_W, h: LABEL_H })));
  }

  /** 濃淡・等高線の値の凡例。聞こえる範囲のバーの凡例と同じ行の右端に置き、重ならない数だけ値を表示する */
  private scale(): void {
    const { q, g, c, view } = this,
      y = g.h - 4,
      small = g.narrow;
    if (view !== 'shade' && view !== 'contour') return;
    q.font = `500 11px ${c.sans}`;
    q.textAlign = 'right';
    q.fillStyle = c.ink2;
    if (view === 'contour') {
      q.fillText(small ? 'dBµV/m・10 dB 間隔' : '電界強度 dBµV/m・10 dB 間隔', g.w - 8, y);
      return;
    }
    const unit = 'dBµV/m',
      two = this.map.b !== null;
    q.fillText(unit, g.w - 8, y);
    let x = g.w - 16 - q.measureText(unit).width;
    q.font = `500 11px ${c.mono}`;
    const gap = small ? 8 : 22,
      long = (list: readonly number[]) => list.reduce((w, v) => w + q.measureText(String(v)).width + 15 + gap, -gap),
      room = x - this.backdrop.legendEnd - 10,
      sets = small ? SCALES.slice(1) : SCALES;
    for (const v of sets.find((list) => long(list) <= room) ?? []) {
      q.fillStyle = c.ink2;
      q.fillText(String(v), x, y);
      x -= q.measureText(String(v)).width + 3;
      q.fillStyle = this.ramp.css(0, v);
      q.fillRect(x - 12, y - 8.5, 12, two ? 4.5 : 9);
      if (two) {
        q.fillStyle = this.ramp.css(1, v);
        q.fillRect(x - 12, y - 4, 12, 4.5);
      }
      q.strokeStyle = c.line2;
      q.lineWidth = 1;
      q.strokeRect(x - 12.5, y - 9, 13, 10);
      x -= 12 + gap;
    }
    if (small) return;
    q.font = `500 11px ${c.sans}`;
    q.fillStyle = c.ink2;
    q.fillText('電界強度', x, y);
  }

  /* ---------- 地面の下 ---------- */
  /** 位置の溝と、A 局からの距離 */
  private rail(sim: Sim, grips: Grips): void {
    const { q, g, c } = this,
      { s, now } = sim,
      y = g.ground + 15,
      a = g.x(s.tx.x),
      b = g.x(s.rx.x),
      line = (from: number, to: number, color: string) => {
        q.strokeStyle = color;
        q.beginPath();
        q.moveTo(from, y);
        q.lineTo(to, y);
        q.stroke();
      };
    q.lineWidth = 2;
    q.lineCap = 'round';
    line(8, g.w - 8, c.line2);
    line(a, b, c.ink2);
    q.lineWidth = 1;
    q.setLineDash([2, 3]);
    q.beginPath();
    for (const [id, t] of [['tx', s.tx] as const, ['rx', s.rx] as const, ['tx2', s.tx2] as const]) {
      const to = grips.get(id);
      if (!to) continue;
      const x = g.x(t.x);
      q.moveTo(x, g.ground - g.land(t.x) + 2);
      q.lineTo(x, g.ground + 1);
      q.lineTo(to.x, y);
    }
    q.stroke();
    q.setLineDash([]);
    if (Math.abs(b - a) <= 96) return;
    const text = `${(now.d / 1000).toFixed(g.km < 10 ? 2 : 1)} km`,
      mid = (a + b) / 2;
    q.font = `700 12px ${c.mono}`;
    const w = q.measureText(text).width + 12;
    q.fillStyle = g.terrain.wet(g.kmAt(mid)) ? c.sea : c.soil2;
    q.fillRect(mid - w / 2, y - 8, w, 16);
    q.textAlign = 'center';
    q.fillStyle = c.ink;
    q.fillText(text, mid, y + 4);
  }

  /** 聞こえる範囲のバー。人のいる 1 マスだけは、測った値で塗る */
  private bandRow(sim: Sim, f: Frame): void {
    const { q, g, c } = this,
      w = (g.w - 12) / CELLS,
      here = this.here.step(sim.s.rx.x, g.km, f.sinad, RM.matches ? Number.POSITIVE_INFINITY : f.dt);
    sim.band.forEach((cell, i) => {
      const v = i === here?.cell ? here.v : cell.v;
      q.globalAlpha = 0.14 + 0.86 * v;
      q.fillStyle = v ? (cell.b ? c.accent : c.ch2) : c.ink3;
      q.fillRect(6 + i * w, g.ground + 30, w + 0.4, 5);
    });
    q.globalAlpha = 1;
  }
}
