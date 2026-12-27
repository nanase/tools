/** 1 本の送電（交流か直流）の画面: 3D モデルと、風車・電線・家の値、電線の途中の値 */
import { $, setText } from '@lib/ui/dom';
import { Toggle } from '@lib/ui/toggle';
import type { Pad } from './camera';
import { type Cond, HIGH, HOME, type Line, LOW, solve } from './grid';
import { Lane } from './lane';
import type { V3 } from './math';
import type { Mode } from './params';
import { amp, dist, percent, tint, volt, watt } from './show';
import type { Stage } from './stage';
import { BLADE, HUB } from './things';
import type { WorldOptions } from './world';

export interface Host {
  /** 装置を付けたか外した */
  onDevice(): void;
  /** 途中の値を出す・消す。u を渡すと、電線のその位置へ動かす */
  pick(open: boolean, u?: number): void;
  /** 向きを変えた。交流と直流で同じ向きにする */
  rotate(turn: number, tilt: number): void;
}
/** 途中の値を出しているかと、その位置（0 が風車、1 が家） */
export interface Probe {
  open: boolean;
  u: number;
}
/** 電線の近くとみなす距離 [px] */
const HIT = 16;
/** 押したのではなく引いたとみなす距離 [px] */
const DRAG = 5;
/** 電線の途中の値を動かすキー */
const STEP: Readonly<Record<string, number>> = { ArrowLeft: -1, ArrowRight: 1 };

/** 3D モデルの長さと、途中を省いた切れ目の数 */
const sizeOf = (km: number, slim: boolean): Pick<WorldOptions, 'size' | 'cuts'> => ({
  size: km < 0.35 ? 0 : km >= 8 ? 3 : slim ? 1 : 2,
  cuts: km < 8 ? 0 : km < 40 ? 1 : km < 350 ? 2 : 3,
});

/**
 * 要素を図の点 (x, y) の近くへ置き、上の端の y を返す。ax・ay は要素のどこを点に合わせるか（0〜1）。
 * 図の縁から m px 離す。from を渡すと、入る限り、左の端を from より右にする
 */
function put(
  el: HTMLElement,
  box: Lane,
  [x, y]: readonly [number, number],
  ax: number,
  ay: number,
  m: number,
  from = 0,
): number {
  const X = Math.max(m, Math.min(box.w - el.offsetWidth - m, Math.max(from, x - el.offsetWidth * ax))),
    Y = Math.max(m, Math.min(box.h - el.offsetHeight - m, y - el.offsetHeight * ay));
  el.style.transform = `translate(${Math.round(X)}px,${Math.round(Y)}px)`;
  return Y;
}

export class View {
  readonly lane: Lane;
  readonly device: Toggle;
  line: Line | null = null;
  /** 文字の置き場所を決め直す */
  stale = true;
  /** 途中の値の位置 */
  private at = 0.5;
  private readonly deviceBtn: HTMLElement;
  private readonly pin: HTMLButtonElement;
  private readonly card: HTMLElement;
  private readonly lead: HTMLElement;
  private readonly far: HTMLElement;
  private readonly gen: HTMLElement;
  private readonly loss: HTMLElement;
  private readonly home: HTMLElement;

  constructor(
    readonly root: HTMLElement,
    stage: Stage,
    readonly dc: boolean,
    private readonly host: Host,
  ) {
    this.lane = new Lane($<HTMLCanvasElement>('canvas', root), stage, dc);
    this.deviceBtn = $('.pwr-dev', root);
    this.pin = $<HTMLButtonElement>('.pwr-pin', root);
    this.card = $('.pwr-card', root);
    this.lead = $('.pwr-ld', root);
    this.far = $('.pwr-km', root);
    this.gen = $('[data-b=gen]', root);
    this.loss = $('[data-b=line]', root);
    this.home = $('[data-b=home]', root);
    this.device = new Toggle(this.deviceBtn, { onChange: () => host.onDevice() });
    $('.pwr-x', root).addEventListener('click', () => {
      host.pick(false);
      this.pin.focus({ preventScroll: true });
    });
    this.bindPin();
    this.bindCanvas();
  }
  get on(): boolean {
    return !this.root.hidden;
  }

  /** 電線のマーク。押すと途中の値を出し、ドラッグすると電線に沿って動く */
  private bindPin(): void {
    const { pin, host } = this;
    let from: number | null = null,
      moved = false;
    pin.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      from = e.clientX;
      moved = false;
      pin.setPointerCapture(e.pointerId);
    });
    pin.addEventListener('pointermove', (e) => {
      if (from === null || (!moved && Math.abs(e.clientX - from) < DRAG)) return;
      moved = true;
      host.pick(true, this.near(e).u);
    });
    for (const k of ['pointerup', 'pointercancel'] as const)
      pin.addEventListener(k, () => {
        from = null;
      });
    pin.addEventListener('click', () => {
      if (moved) moved = false;
      else host.pick(!!this.card.hidden);
    });
    pin.addEventListener('keydown', (e) => {
      const d = STEP[e.key];
      if (!d) return;
      e.preventDefault();
      host.pick(true, this.at + d * 0.05);
    });
  }
  /** 図そのもの。電線を押すと途中の値を出し、引くと向きを変える */
  private bindCanvas(): void {
    const { host } = this,
      { cv } = this.lane;
    let last: [x: number, y: number] | null = null,
      moved = false;
    cv.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      last = [e.clientX, e.clientY];
      moved = false;
      cv.setPointerCapture(e.pointerId);
    });
    cv.addEventListener('pointermove', (e) => {
      if (!last) {
        cv.classList.toggle('pwr-hit', this.near(e).d < HIT);
        return;
      }
      const dx = e.clientX - last[0],
        dy = e.clientY - last[1];
      if (!moved && Math.hypot(dx, dy) < DRAG) return;
      moved = true;
      last = [e.clientX, e.clientY];
      /* 指の縦の動きは、ページのスクロールに使う */
      host.rotate(-dx * 0.005, e.pointerType === 'touch' ? 0 : dy * 0.004);
    });
    cv.addEventListener('pointerup', (e) => {
      if (last && !moved) {
        const { u, d } = this.near(e);
        if (d < HIT) host.pick(true, u);
        else host.pick(false);
      }
      last = null;
    });
    cv.addEventListener('pointercancel', () => {
      last = null;
    });
    cv.addEventListener('keydown', (e) => {
      const d = STEP[e.key];
      if (!d) return;
      e.preventDefault();
      host.rotate(d * 0.08, 0);
    });
  }
  /** 画面の点にいちばん近い、電線の位置 u と距離 d [px] */
  private near(e: MouseEvent): { u: number; d: number } {
    const { lane } = this,
      p = lane.wires[0],
      box = lane.cv.getBoundingClientRect(),
      best = { u: 0.5, d: Number.POSITIVE_INFINITY };
    if (!p) return best;
    for (let i = 0; i <= 100; i++) {
      const [x, y] = lane.cam.project(p.at((p.len * i) / 100)),
        d = Math.hypot(x - e.clientX + box.left, y - e.clientY + box.top);
      if (d < best.d) Object.assign(best, { u: i / 100, d });
    }
    return best;
  }

  private text(key: string, s: string): void {
    setText($(`[data-o=${key}]`, this.root), s);
  }
  /** 条件が変わったので、計算し直して値を出す */
  set(c: Cond, slim: boolean): void {
    const dev = this.device.on,
      r = solve(c, dev, !this.dc);
    this.line = r;
    this.stale = true;
    this.lane.shape({
      ...sizeOf(c.km, slim),
      dev,
      thick: Math.max(0.6, Math.min(2.1, Math.sqrt(0.5 / c.ohm))),
    });
    this.lane.set(r);
    this.text('at', `${volt(r.v0)} V で送電`);
    this.text('km', dist(c.km));
    this.text('vg', volt(r.vg));
    this.text('ig', amp(r.ig));
    this.text('vh', volt(r.vh));
    this.text('ih', amp(r.ih));
    this.text('lost', percent(r.lost));
    this.text('w', watt(r.loss));
    this.text('i', this.current(r, slim));
    const n = (v: number): string => Math.round(v).toLocaleString('ja-JP');
    this.text('ph', r.enough || slim ? watt(r.got) : `${n(r.got)} / ${n(c.p)} W`);
    this.root.style.setProperty('--pwr-lost', tint(r.enough ? r.lost : 1));
    const state = $('[data-o=st]', this.root),
      say = this.state(r, slim);
    setText(state, say);
    state.hidden = !say;
  }
  /** 電線の電流。長い交流の電線では両端で違うので、2 つ出す */
  private current(r: Line, slim: boolean): string {
    if (Math.abs(r.i0 / r.i1 - 1) <= 0.08) return `電流 ${amp(r.i0)} A`;
    return slim ? `風車側 ${amp(r.i0)} A\n家側 ${amp(r.i1)} A` : `電流 風車側 ${amp(r.i0)}・家側 ${amp(r.i1)} A`;
  }
  /** 家の様子を伝える文。何もなければ空 */
  private state(r: Line, slim: boolean): string {
    if (!r.enough) return slim ? '電力不足' : '電力が足りない';
    /* 装置を外したら、発電機の電圧に合う家電を使うものとして比べる */
    const base = this.device.on ? HOME : r.vg,
      v = (r.vh / base) * HOME,
      odd = base > HIGH,
      off = v > HIGH ? '高い' : v < LOW ? '低い' : '';
    if (slim || !odd) return off ? `電圧が${off}` : odd ? '電圧が高い' : '';
    return off ? `${volt(base)} V 用には${off}` : `${volt(base)} V 用の家電が必要`;
  }

  /** 途中の値を出す・消す */
  pick({ open, u }: Probe, km: number): void {
    this.at = u;
    this.stale = true;
    this.pin.setAttribute('aria-expanded', String(open));
    this.card.hidden = !open;
    if (!open || !this.line) return;
    const p = this.line.at(u);
    this.text('cd', `${dist(km * u)} の地点`);
    this.text('cv', volt(p.v));
    this.text('ci', `${amp(p.i)} A`);
    this.text('cl', `${percent(p.lost)} %`);
  }

  /** 図のまわりに空ける幅。上には値の表示が入る */
  private padFor(mode: Mode, slim: boolean): Pad {
    if (slim) return mode === 'both' ? [26, 4, 14, 4] : [46, 4, 20, 4];
    return this.lane.h < 330 ? [44, 8, 20, 8] : [78, 10, 26, 10];
  }
  /** 文字を図に合わせて置く。draw のあとに呼ぶ */
  place(mode: Mode, slim: boolean): void {
    const { lane } = this,
      { world, cam } = lane,
      wire = lane.wires[0];
    if (!world || !wire || !lane.w || !this.stale) return;
    const pad = this.padFor(mode, slim);
    if (pad.join() !== cam.pad.join()) {
      cam.pad = pad;
      lane.dirty = true;
      return;
    }
    this.stale = false;
    const to = (p: V3): [number, number] => cam.project(p),
      spot = to(wire.at(wire.len * this.at)),
      mid = to(wire.at(wire.len * 0.5)),
      [fx, fy] = to([0, -1.2, 8.4]);
    put(this.pin, lane, spot, 0.5, 0.5, 2);
    put(this.far, lane, [fx, fy + 20], 0.5, 1, 4);
    if (slim) {
      /* 狭い画面では、値を図の下に並べ、ボタンを右上に置く（CSS） */
      for (const el of [this.deviceBtn, this.gen, this.loss, this.home, this.card]) el.style.transform = '';
      return;
    }
    const low = lane.h < 330,
      [sx, , sz] = world.sender,
      [ux, uy] = to([sx, 0, sz + 1.8]),
      [gx, gy] = to([world.px + HUB[0], low ? 3.6 : 4.4, 1]);
    put(this.deviceBtn, lane, [ux, uy + 4], 0.5, 0, 8);
    put(this.gen, lane, [gx - 26, gy], 1, 0.5, 8);
    if (low) put(this.home, lane, to([world.hx + 7.5, 4, 0]), 0, 0.5, 8);
    else {
      const [hx, hy] = to([world.hx + 0.6, 5.8, 0]);
      put(this.home, lane, [hx, hy - 8], 0.4, 1, 8);
    }
    const open = !this.card.hidden;
    /* 上に並べる値は、風車の羽根に重ねない */
    const [blade] = to([world.px + HUB[0] + BLADE, HUB[1], HUB[2]]);
    let y = put(this.loss, lane, [mid[0], 8], 0.5, 0, 8, blade) + this.loss.offsetHeight;
    if (open) y = put(this.card, lane, [spot[0], y + 5], 0.5, 0, 8, blade) + this.card.offsetHeight;
    /* 値から電線への引き出し線。マークと重なるときは、マークの上で止める */
    const [x, end] = open ? spot : mid,
      gap = open || Math.abs(spot[0] - mid[0]) < 30 ? 13 : 2;
    this.lead.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px)`;
    this.lead.style.height = `${Math.max(0, end - gap - y)}px`;
  }
}
