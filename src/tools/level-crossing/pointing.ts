/** 映像の中の設備を、押して選ぶ・重ねて名前を出す */
import type { Camera } from './camera';
import { infoOf } from './catalog';
import type { Gfx } from './gfx';
import { clamp, type V3 } from './math';
import { DEVICES, type Dev } from './places';
import type { Sim } from './sim';
import type { Stage } from './stage';

interface Spot {
  id: Dev;
  x: number;
  y: number;
}
/** 遮断かんの上で選べる点の、根元からの距離 [m] */
const ALONG = [1.6, 2.6, 3.6, 4.6, 5.6, 6.6, 7.6];
/** 押したときに動かしてよい距離 [px]。超えたら向きを変える操作とみなす */
const SLACK = 7;

export class Pointing {
  private down: readonly [number, number] | null = null;

  constructor(
    private readonly cv: HTMLCanvasElement,
    private readonly tip: HTMLElement,
    private readonly o: {
      sim: Sim;
      st: Stage;
      gfx: Gfx;
      cam: Camera;
      get: () => Dev | null;
      set: (d: Dev | null) => void;
    },
  ) {
    cv.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      this.down = this.at(e);
      tip.hidden = true;
    });
    cv.addEventListener('pointerup', (e) => this.up(e));
    cv.addEventListener('pointermove', (e) => this.hover(e));
    cv.addEventListener('pointerleave', () => {
      tip.hidden = true;
    });
  }
  private at(e: PointerEvent): readonly [number, number] {
    const r = this.cv.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }
  private up(e: PointerEvent): void {
    const [x, y] = this.at(e),
      { down } = this;
    this.down = null;
    if (!down || Math.hypot(x - down[0], y - down[1]) >= SLACK) return;
    const hit = this.find(x, y, e.pointerType === 'touch');
    if (hit) this.o.set(hit.id);
    else if (this.o.get()) this.o.set(null);
  }
  private hover(e: PointerEvent): void {
    if (e.pointerType === 'touch' || e.buttons) return;
    const hit = this.find(...this.at(e), false),
      { tip } = this;
    tip.hidden = !hit || hit.id === this.o.get();
    this.cv.style.cursor = hit ? 'pointer' : '';
    if (!hit || tip.hidden) return;
    tip.textContent = infoOf(hit.id).name;
    const w = tip.offsetWidth;
    tip.style.transform = `translate(${clamp(hit.x - w / 2, 6, this.o.gfx.w - w - 6)}px,${Math.max(8, hit.y - 46)}px)`;
  }
  /** 選べる位置を、近い順に 1 つ返す。遠くの設備も押せるよう、選べる範囲は画面の上の大きさに下限を置く */
  private find(x: number, y: number, touch: boolean): Spot | null {
    const { sim, st, gfx, cam } = this.o;
    if (sim.story) return null;
    let best: Spot | null = null,
      near = 1;
    const test = (id: Dev, p: V3, r: number): void => {
      const q = gfx.project(p);
      if (!q || q[2] > 85) return;
      const rad = clamp((r * gfx.h) / q[2] / (2 * Math.tan(cam.cam.fov / 2)), touch ? 24 : 17, 70),
        d = Math.hypot(q[0] - x, q[1] - y) / rad;
      if (d < near) [near, best] = [d, { id, x: q[0], y: q[1] }];
    };
    for (const [id, d] of Object.entries(DEVICES)) for (const p of d.at) test(id as Dev, p, d.r);
    for (const side of [0, 1] as const) for (const k of ALONG) test('pole', st.poleAt(sim, side, k), DEVICES.pole.r);
    return best;
  }
}
