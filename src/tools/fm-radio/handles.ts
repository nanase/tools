/**
 * 景色の中のつまみ。塔と人の位置・アンテナの高さと向きを、ドラッグと矢印キーで変える。
 * 塔と人の絵もつかめ、景色の空いた所を押すと、そこへ人が移る
 */
import { clamp } from '@lib/num/clamp';
import { keySteps } from '@lib/radio/keys';
import { $, $$ } from '@lib/ui/dom';
import type { Pt } from './geometry';
import { TX_H } from './params';
import { ANTENNAS } from './propagation';
import type { Setup } from './scenes';
import type { Sim } from './sim';
import type { GripId, Grips, Stage } from './stage';

/** 横に動くもの */
type Mover = 'tx' | 'tx2' | 'rx';
interface Drag {
  /** つかんだ所から先まで [px]。向きでは角度の差 [°]。つかんだ瞬間に跳ばないようにする */
  off: number;
}
interface Hold {
  grab?: (p: Pt) => Drag;
  move: (p: Pt, d: Drag) => void;
  /** 矢印・PageUp・PageDown・Home・End。n は刻みの数に向きを付けたもの（端までは ±∞） */
  key: (n: number) => void;
  range: (s: Setup) => { min: number; max: number; now: number; text: string };
}

export interface HandlesOptions {
  canvas: HTMLCanvasElement;
  sim: Sim;
  stage: Stage;
  /** つかむ直前。途中の動き（場面の切り替えなど）をやめる */
  onGrab: () => void;
  onMove: () => void;
  /** 景色の空いた所を押した。to は人の行き先 [km] */
  onWalk: (to: number) => void;
}

export class Handles {
  private readonly grips = new Map<GripId, HTMLButtonElement>();
  private readonly bodies = new Map<Mover, HTMLButtonElement>();
  private readonly holds: Record<GripId, Hold>;
  private at: Grips = new Map();

  constructor(private readonly o: HandlesOptions) {
    this.holds = this.define();
    for (const el of $$<HTMLButtonElement>('.fr-grip')) this.bind(el, el.dataset.grip as GripId, true);
    for (const el of $$<HTMLButtonElement>('.fr-body')) this.bind(el, el.dataset.grip as Mover, false);
    o.canvas.addEventListener('click', (e) => o.onWalk(o.sim.terrain.clampX(o.stage.g.kmAt(this.point(e).x))));
  }

  private point(e: MouseEvent): Pt {
    const r = this.o.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private define(): Record<GripId, Hold> {
    const { sim, stage } = this.o,
      km = (v: number) => `${v.toFixed(sim.terrain.km < 10 ? 2 : 1)} km`,
      meters = (v: number) => `${Math.round(v)} m`,
      /** 塔は水の上に立てない */
      across = (id: Mover): Hold => ({
        grab: (p) => ({ off: stage.g.x(sim.s[id].x) - p.x }),
        move: (p, d) => {
          const x = sim.terrain.clampX(stage.g.kmAt(p.x + d.off));
          sim.s[id].x = id === 'rx' ? x : sim.terrain.ashore(x);
        },
        key: (n) => {
          const t = sim.terrain,
            d = (n * t.km) / 400;
          let x = t.clampX(sim.s[id].x + d);
          if (id !== 'rx' && !Number.isFinite(n)) x = t.ashore(x);
          else if (id !== 'rx') {
            while (t.wet(x) && t.clampX(x + d) === x + d) x += d;
            if (t.wet(x)) return;
          }
          sim.s[id].x = x;
        },
        range: (s) => ({ min: 0, max: sim.terrain.km, now: s[id].x, text: km(s[id].x) }),
      }),
      /** アンテナの先から見た p の向き [°] */
      angle = (p: Pt) => {
        const tip = stage.g.poleTip(sim.s.rx);
        return (Math.atan2(tip.y - p.y, p.x - tip.x) * 180) / Math.PI;
      },
      /** 地面から y までの長さ [px] */
      length = (x: number, y: number) => stage.g.ground - stage.g.land(x) - y;
    return {
      tx: across('tx'),
      tx2: across('tx2'),
      rx: across('rx'),
      txh: {
        grab: (p) => ({ off: stage.g.mastTip(sim.s.tx).y - p.y }),
        move: (p, d) => {
          const { tx } = sim.s;
          tx.h = clamp(Math.round(stage.g.mastMeters(length(tx.x, p.y + d.off)) / 5) * 5, TX_H.min, TX_H.max);
        },
        key: (n) => {
          sim.s.tx.h = clamp(sim.s.tx.h + n * 5, TX_H.min, TX_H.max);
        },
        range: (s) => ({ min: TX_H.min, max: TX_H.max, now: s.tx.h, text: meters(s.tx.h) }),
      },
      rxh: {
        grab: (p) => ({ off: stage.g.poleTip(sim.s.rx).y - p.y }),
        move: (p, d) => {
          const { rx } = sim.s;
          rx.h = clamp(Math.round(stage.g.poleMeters(length(rx.x, p.y + d.off))), 1, 30);
        },
        key: (n) => {
          sim.s.rx.h = clamp(sim.s.rx.h + n, 1, 30);
        },
        range: (s) => ({ min: 1, max: 30, now: s.rx.h, text: meters(s.rx.h) }),
      },
      rot: {
        grab: (p) => ({ off: sim.s.rx.dir - angle(p) }),
        move: (p, d) => {
          /* −180〜180° に収める */
          const turn = angle(p) + d.off,
            a = turn - 360 * Math.round(turn / 360);
          /* 下へ引いたときは、近いほうの水平に止める */
          sim.s.rx.dir = a < 0 ? (a < -90 ? 180 : 0) : Math.round(a / 5) * 5;
        },
        key: (n) => {
          sim.s.rx.dir = clamp(sim.s.rx.dir + n * 5, 0, 180);
        },
        range: (s) => ({ min: 0, max: 180, now: s.rx.dir, text: `${s.rx.dir}°` }),
      },
    };
  }

  /** 押した位置に最も近いつまみ。範囲が重なっても、見えているつまみは必ずドラッグできる */
  private nearest(p: Pt): GripId | null {
    let min = Number.POSITIVE_INFINITY,
      id: GripId | null = null;
    for (const [k, g] of this.at) {
      const d = Math.hypot(g.x - p.x, g.y - p.y);
      if (d < min) {
        min = d;
        id = k;
      }
    }
    return id;
  }

  private bind(el: HTMLButtonElement, id: GripId, grip: boolean): void {
    if (grip) this.grips.set(id, el);
    else this.bodies.set(id as Mover, el);
    el.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      this.o.onGrab();
      const p = this.point(e),
        to = grip ? (this.nearest(p) ?? id) : id,
        target = (grip && this.grips.get(to)) || el,
        hold = this.holds[to],
        drag = hold.grab?.(p) ?? { off: 0 };
      e.preventDefault();
      target.setPointerCapture(e.pointerId);
      target.classList.add('on');
      if (grip) target.focus({ preventScroll: true });
      const move = (m: PointerEvent) => {
        if (m.pointerId !== e.pointerId) return;
        hold.move(this.point(m), drag);
        this.o.onMove();
      };
      const end = (m: PointerEvent) => {
        if (m.pointerId !== e.pointerId) return;
        target.classList.remove('on');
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
        this.holds[id].key(n);
        this.o.onMove();
      });
  }

  /** 描いた絵に合わせて置く */
  place(at: Grips): void {
    const { stage, sim } = this.o,
      { g } = stage,
      { s } = sim;
    this.at = at;
    for (const [id, { x, y }] of at) {
      const el = this.grips.get(id);
      if (el) el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
    }
    const a = g.mastTip(s.tx),
      r = g.poleTip(s.rx);
    this.body('tx', a.x, a.y + 14, 24);
    this.body('rx', r.x, r.y, 34);
    if (s.tx2.on) {
      const b = g.mastTip(s.tx2);
      this.body('tx2', b.x, b.y, 24);
    }
  }
  private body(id: Mover, x: number, y: number, w: number): void {
    const el = this.bodies.get(id);
    if (!el) return;
    el.style.width = `${w}px`;
    el.style.height = `${Math.max(0, this.o.stage.g.ground - y)}px`;
    el.style.transform = `translate(${(x - w / 2).toFixed(1)}px,${y.toFixed(1)}px)`;
  }

  /** 読み上げの値と、使わないつまみの出し入れ */
  sync(): void {
    const { s } = this.o.sim,
      off = new Set<GripId>();
    if (!s.tx2.on) off.add('tx2');
    if (!ANTENNAS[s.rx.ant].directional) off.add('rot');
    for (const [id, el] of this.grips) {
      const r = this.holds[id].range(s);
      el.hidden = off.has(id);
      el.setAttribute('aria-valuemin', String(r.min));
      el.setAttribute('aria-valuemax', String(r.max));
      el.setAttribute('aria-valuenow', String(Number(r.now.toFixed(1))));
      el.setAttribute('aria-valuetext', r.text);
    }
    $(`.fr-body[data-grip="tx2"]`).hidden = off.has('tx2');
  }
}
