/**
 * 景色の中のつまみ。A・B・C 局と受信する人の位置を、ドラッグと矢印キーで変える。
 * 塔と人の絵もつかめ、景色の空いた所を押すと、そこへ人が歩く（FM ラジオの handles.ts と同じ動き）
 */
import { clamp } from '@lib/num/clamp';
import { keySteps } from '@lib/radio/keys';
import { $$ } from '@lib/ui/dom';
import type { DistScale } from './coverage';
import { ashore, groundSpans, MAX_KM, roundPos, type Setup, shore, spanAt } from './setup';
import type { GripId, Placed, Stage } from './stage';

/** 矢印キー 1 回で動かす幅 [px]。PageUp・PageDown（Shift と矢印）は大きく */
const KEY_PX = 6,
  KEY_BIG_PX = 40;

const posOf = (s: Setup, k: GripId): number => (k === 'l' ? s.pl : k === 'a' ? s.pa : s[k].p);
function setPos(s: Setup, k: GripId, v: number): void {
  if (k === 'l') s.pl = v;
  else if (k === 'a') s.pa = v;
  else s[k].p = v;
}

export interface HandlesOptions {
  sky: HTMLElement;
  canvas: HTMLCanvasElement;
  st: () => Setup;
  stage: Stage;
  /** つかむ直前。途中の動き（場面の切り替えなど）をやめる */
  onGrab: () => void;
  onMove: () => void;
  /** 景色の空いた所を押した。to は人の行き先 [km] */
  onWalk: (to: number) => void;
}

/** キーで px [px] 動かした位置 [km]。丸めて押した向きへ進まなければ、その向きの次の刻みへ（20 km から先は刻みが粗く、6 px では戻ってしまう） */
export function keyPos(now: number, px: number, sc: Pick<DistScale, 'X' | 'Dof'>): number {
  const v = roundPos(sc.Dof(sc.X(now) + px));
  return (px > 0 ? v > now : v < now) ? clamp(v, 0, MAX_KM) : nextPos(now, px);
}

/** now [km] から dir の向きの次の刻み（roundPos と同じ刻み: 20 km までは 1、200 km までは 5、その先は 10） */
export function nextPos(now: number, dir: number): number {
  if (dir > 0) {
    const g = now < 20 ? 1 : now < 200 ? 5 : 10;
    return Math.min(MAX_KM, Math.floor(now / g + 1e-9) * g + g);
  }
  const g = now <= 20 ? 1 : now <= 200 ? 5 : 10;
  return Math.max(0, Math.ceil(now / g - 1e-9) * g - g);
}

export class Handles {
  private readonly grips = new Map<GripId, HTMLButtonElement>();
  private readonly bodies = new Map<GripId, HTMLButtonElement>();
  private at: Placed['grips'] = new Map();

  constructor(private readonly o: HandlesOptions) {
    for (const el of $$<HTMLButtonElement>('.am-grip', o.sky)) this.bind(el, el.dataset.g as GripId, true);
    for (const el of $$<HTMLButtonElement>('.am-body', o.sky)) this.bind(el, el.dataset.g as GripId, false);
    o.canvas.addEventListener('click', (e) => o.onWalk(roundPos(o.stage.g.sc.Dof(this.x(e)))));
  }

  private x(e: MouseEvent): number {
    return e.clientX - this.o.sky.getBoundingClientRect().left;
  }

  /** 塔を v [km] へ動かす。塔は海の上に立てない。変わらなければ false */
  private moveTo(k: GripId, v: number): boolean {
    const s = this.o.st();
    v = clamp(v, 0, MAX_KM);
    if (k !== 'l') v = ashore(s, v);
    if (v === posOf(s, k)) return false;
    setPos(s, k, v);
    return true;
  }

  /** 押した所にいちばん近い、見えているつまみ。当たりの範囲が重なっても、押した点に近いつまみを動かす */
  private nearest(x: number, y: number): GripId | null {
    let min = Number.POSITIVE_INFINITY,
      id: GripId | null = null;
    for (const [k, g] of this.at) {
      if (!g.on) continue;
      const d = Math.hypot(g.x - x, g.y - y);
      if (d < min) {
        min = d;
        id = k;
      }
    }
    return id;
  }

  private bind(el: HTMLButtonElement, id: GripId, grip: boolean): void {
    (grip ? this.grips : this.bodies).set(id, el);
    el.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      this.o.onGrab();
      e.preventDefault();
      const box = this.o.sky.getBoundingClientRect(),
        k = grip ? (this.nearest(e.clientX - box.left, e.clientY - box.top) ?? id) : id,
        knob = this.grips.get(k),
        target = (grip && knob) || el,
        { stage } = this.o,
        off = stage.g.sc.X(posOf(this.o.st(), k)) - (e.clientX - box.left);
      target.setPointerCapture(e.pointerId);
      knob?.classList.add('on');
      if (grip) knob?.focus({ preventScroll: true });
      const move = (m: PointerEvent) => {
        if (m.pointerId !== e.pointerId) return;
        if (this.moveTo(k, roundPos(stage.g.sc.Dof(m.clientX - box.left + off)))) this.o.onMove();
      };
      const end = (m: PointerEvent) => {
        if (m.pointerId !== e.pointerId) return;
        knob?.classList.remove('on');
        target.removeEventListener('pointermove', move);
        target.removeEventListener('pointerup', end);
        target.removeEventListener('pointercancel', end);
      };
      target.addEventListener('pointermove', move);
      target.addEventListener('pointerup', end);
      target.addEventListener('pointercancel', end);
    });
    if (grip)
      el.addEventListener('keydown', (e) => {
        const n = keySteps(e);
        if (!n) return;
        e.preventDefault();
        this.o.onGrab();
        if (this.key(id, n)) this.o.onMove();
      });
  }

  /** キーで動かす。n は刻みの数に向きを付けたもの（端までは ±∞） */
  private key(k: GripId, n: number): boolean {
    const s = this.o.st(),
      { sc } = this.o.stage.g;
    if (!Number.isFinite(n)) return this.moveTo(k, n > 0 ? MAX_KM : 0);
    const px = Math.abs(n) === 1 ? KEY_PX * n : Math.sign(n) * KEY_BIG_PX,
      now = posOf(s, k);
    let v = keyPos(now, px, sc);
    /* 塔は矢印キーでは海を跳び越えて向こうの岸へ（FM と同じ）。岸のない海（大地「海」）では跳ばない */
    const span = spanAt(groundSpans(s), v);
    if (k !== 'l' && span[2] === 'sea' && Number.isFinite(span[1])) {
      v = shore(span, px);
      if (v === now) return false;
    }
    return this.moveTo(k, v);
  }

  /** 描いた絵に合わせて置く */
  place({ grips, bodies }: Placed): void {
    this.at = grips;
    for (const [k, g] of grips) {
      const el = this.grips.get(k);
      if (el) el.style.transform = `translate(${g.x.toFixed(1)}px,${g.y.toFixed(1)}px)`;
    }
    for (const [k, b] of bodies) {
      const el = this.bodies.get(k);
      if (!el) continue;
      el.style.width = `${b.w}px`;
      el.style.height = `${b.h}px`;
      el.style.transform = `translate(${b.x.toFixed(1)}px,${b.y.toFixed(1)}px)`;
    }
  }

  /** 読み上げの値と、切った局のつまみの出し入れ */
  sync(): void {
    const s = this.o.st();
    for (const [k, el] of this.grips) {
      const p = posOf(s, k),
        d = k === 'l' || k === 'a' ? s.d : s[k].d,
        hide = (k === 'b' || k === 'c') && !s[k].on;
      el.hidden = hide;
      const body = this.bodies.get(k);
      if (body) body.hidden = hide;
      el.setAttribute('aria-valuenow', String(Math.round(p)));
      el.setAttribute(
        'aria-valuetext',
        `左端から ${Math.round(p)} km、${k === 'l' ? 'A 局' : '受信する人'}まで ${Math.round(d)} km`,
      );
    }
  }
}
