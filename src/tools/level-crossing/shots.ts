/** 今の場面と画面の縦横比から、映す視点を決める */
import type { Mech, Pick, View } from './catalog';
import { DIM, START, TRAIN } from './dims';
import type { Cam } from './gfx';
import { apply, clamp, FLIP, type V3 } from './math';
import { DEVICES, type Dev, trackAt } from './places';
import type { Sim, Train } from './sim';

export interface Want {
  /** 視点の名前。変わると、カメラが次の視点へ移る */
  key: string;
  cam: Cam;
  /** 運転台から見ている列車の番号。ほかの視点では -1 */
  train: number;
}
export class Shots {
  view: View = 'front';
  mech: 'auto' | Mech = 'auto';
  /** 「もしも」の場面の視点 */
  tale: 'auto' | View = 'auto';
  xray = false;
  sel: Dev | null = null;
  /** 映像の大きさ [px] */
  w = 1;
  h = 1;
  /** 運転台の視点で乗っている列車 */
  private ride: Train | null = null;
  /** 列車に乗った回数。乗り換えたときに視点を切り替えるため、視点の名前に入れる */
  private rides = 0;
  /** 「もしも」の今の段階と、それが始まった時刻 */
  private step = -1;
  private at = 0;

  constructor(private readonly sim: Sim) {}

  /** 今の段階に入ってからの時間 */
  get since(): number {
    return this.sim.st - this.at;
  }
  /** 「もしも」を始める */
  begin(): void {
    this.tale = 'auto';
    this.step = -1;
  }
  /** メニューで選んだ視点にする */
  choose(v: Pick): void {
    if (this.sim.story) this.tale = v as 'auto' | View;
    else if (this.xray) this.mech = v as 'auto' | Mech;
    else this.view = v as View;
    this.ride = null;
  }
  /** メニューで選んでいる視点 */
  get picked(): Pick {
    return this.sim.story ? this.tale : this.xray ? this.mech : this.view;
  }
  /** 縦長の画面か */
  private get tall(): boolean {
    return this.h > this.w * 1.05;
  }
  /** 縦長の画面では画角を広げる。max は広げる倍率の上限 */
  private cam(eye: V3, at: V3, fov = 0.72, max = 1.9): Cam {
    return { eye, at, fov: widen(fov, clamp((1.45 * this.h) / this.w, 1, max)) };
  }
  /** 乗る列車。踏切に近づく列車がいなければ -1 */
  driven(): number {
    const { trains } = this.sim,
      i = this.ride ? trains.indexOf(this.ride) : -1;
    if (i >= 0) return i;
    const j = trains.findIndex((q) => q.s < -40);
    this.ride = trains[j] ?? null;
    if (this.ride) this.rides++;
    return j;
  }
  want(): Want {
    const { sim } = this;
    if (sim.step !== this.step) {
      this.step = sim.step;
      this.at = sim.st;
    }
    if (this.sel) {
      const { eye, look } = DEVICES[this.sel];
      return this.still(
        `sel-${this.sel}`,
        this.cam(eye, this.tall ? [look[0], look[1], look[2] - 0.35] : look, 0.62, 1.35),
      );
    }
    if (sim.story) return this.tale === 'auto' ? this.story() : this.fixed(this.tale);
    return this.xray ? this.mechanism() : this.fixed(this.view);
  }
  private readonly still = (key: string, cam: Cam): Want => ({ key, cam, train: -1 });

  private front(): Cam {
    return this.tall
      ? this.cam([-9.2, -19.5, 4.6], [0.1, -0.6, 2.3], 0.7, 1.5)
      : this.cam([-10.6, -16.6, 3.9], [0.7, -0.4, 1.75], 0.7);
  }
  private fixed(v: View): Want {
    if (v === 'driver') {
      const i = this.driven();
      if (i >= 0) return this.driver(`driver-${this.rides}`, i);
    }
    if (v === 'top') return this.still(v, this.cam([-13, -19, 25], [0.5, 0.6, 0], 0.6));
    if (v === 'gate') return this.still(v, this.cam([-8.6, -9.6, 1.75], [-2.2, -3.9, 1.7], 0.95, 1.5));
    return this.still('front', this.front());
  }
  private driver(key: string, i: number): Want {
    const q = this.sim.trains[i],
      m = trackAt(q.d, q.s);
    return {
      key,
      cam: {
        eye: apply(m, [-1.2, 0.45, 2.52]),
        at: apply(m, [40, 0.3, 1.3]),
        fov: widen(0.76, clamp((1.2 * this.h) / this.w, 1, 1.35)),
        near: 0.12,
      },
      train: i,
    };
  }
  /** 「しくみ」の視点。おまかせでは、列車が警報開始点を通る間だけそこを映す */
  private mechanism(): Want {
    const { sim } = this,
      q = sim.trains.find((k) => k.s < -START + TRAIN.v * 3.4 && k.s > -START - 70),
      near = this.mech === 'auto' && sim.power && !!q && sim.trains.length === 1;
    if (this.mech !== 'detect' && !near)
      return this.still(
        'all',
        this.tall
          ? this.cam([-9.5, -20, 7], [-0.2, -1, -2.6], 0.7, 1.7)
          : this.cam([-9.5, -18, 6.4], [2.9, -0.6, 0.35], 0.76),
      );
    const d = (q ?? sim.trains[0])?.d ?? -1,
      c = this.cam([START - 7.4, -8, 2.7], [START + 0.6, -1.9, 0.35], 0.62, 1.4);
    return this.still(`detect${d}`, d < 0 ? c : { ...c, eye: apply(FLIP, c.eye), at: apply(FLIP, c.at) });
  }
  private story(): Want {
    const { sim, still, tall } = this,
      { step, st, cut } = sim,
      t = this.since;
    if (sim.story === 'escape') {
      if (step <= 2) return still('inside', this.cam([-11.5, 1.2, 3.4], [-0.2, 3, 1.1], 0.66, 1.7));
      if (step === 3 || (step === 4 && t < 2.6))
        return still(
          'push',
          tall
            ? this.cam([1.1, 16.6, 3.3], [1, 5.2, 0.1], 0.62, 2.3)
            : this.cam([1.5, 14.2, 2.7], [0.9, 5.2, 0.95], 0.62),
        );
      return still('out', this.front());
    }
    if ((step === 2 && st > 9.1) || (step === 3 && t < 2.8))
      return still('press', this.cam([-2.6, -8.7, 1.85], [-4.75, -6.35, 1.42], 0.66, 1.4));
    if (step <= 2) return still('stuck', this.cam([6.2, -12.2, 3.4], [-2.2, -3.4, 1], tall ? 0.56 : 0.7));
    if (step === 3) return still('flash', this.cam([-53.5, 7.4, 3], [-44, 4.2, 3.2], 0.6, 1.4));
    if (step === 4 && !cut) return this.driver('brake', 0);
    if (step <= 5) return still('halt', this.cam([-375.5, 9.5, 4.2], [-351.5, 1.7, 1.9], 0.62, 2));
    if (step === 6) return still('crew', this.cam([-10, -5.5, 4], tall ? [-0.2, 4.7, 1] : [-1, 5.5, 1], 0.7));
    if (step === 7 && cut < 3) return still('start', this.cam([-337, 8.2, 2.3], [-366, 1.9, 2], 0.62, 1.5));
    return still(
      'talk',
      tall ? this.cam([7.6, 25.4, 3.5], [-3.1, 17.1, 1.3], 0.7, 2.05) : this.cam([7, 24.6, 3.2], [-3, 14, 1.5], 0.72),
    );
  }
}
/** 画角を k 倍に広げる */
const widen = (fov: number, k: number): number => 2 * Math.atan(Math.tan(fov / 2) * k);
/** 発光機の拡大図の視点と、遮断機の中の拡大図の視点 */
export const LAMP_CAM: Cam = {
  eye: [-DIM.flashX - 6.5, DIM.flashY - 0.9, 3.35],
  at: [-DIM.flashX, DIM.flashY, 3.35],
  fov: 0.3,
};
export const INNER_CAM = (thin: boolean): Cam => ({
  eye: [-5.45, -7.55, 1.08],
  at: [-4.7, -5.2, 0.72],
  fov: thin ? 0.56 : 0.64,
});
