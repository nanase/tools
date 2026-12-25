/** 走行の記録: 発車からの速度・モード・キャリアの列と、自動運転の予定。描くのは fig.ts の RecordView */
import { type Car, type ModeNow, modeOf } from './cars';
import { Drive, type DriveNow } from './drive';

/** 1 列の時間 [s] */
export const REC_DT = 0.04;
/** 横軸の長さ [列]: ふだんは 60 秒。走行か予定が長ければ 120 秒まで伸ばし、超えたら古い列を捨てる */
export const REC_SPAN = 1500,
  REC_CAP = 3000;

/** モード: 正の数は同期の倍率 */
export const STOP = 0,
  ASYNC = -1,
  COAST = -2,
  AIR = -3;
export interface Pt {
  v: number;
  /** STOP・ASYNC・COAST・AIR か、同期の倍率 */
  m: number;
  /** キャリアの周波数 [Hz] */
  fc: number;
  car: Car;
}

const ptOf = (M: ModeNow, r: { v: number; brake: boolean }, car: Car): Pt => ({
  v: r.v,
  m: M.on ? (M.sync ? M.n : ASYNC) : r.v <= 0.1 ? STOP : r.brake ? AIR : COAST,
  fc: M.fc,
  car,
});

/** 自動で停車するまで走らせた予定 */
function runOut(d: Drive): Pt[] {
  const out: Pt[] = [];
  while (out.length < REC_CAP && d.kind !== 'stop') {
    for (let k = 0; k < 4; k++) d.tick(REC_DT / 4);
    out.push(ptOf(modeOf(d.car, d), d, d.car));
  }
  return out;
}
/** 停車から自動で走る予定 */
export function planFromStop(car: Car): Pt[] {
  const d = new Drive(car);
  d.auto();
  return runOut(d);
}
/** 今の状態から続ける予定。fresh は「自動」を押した直後、held は惰行に入ってからの時間 [s] */
export function planFrom(car: Car, s: DriveNow, held: number, fresh: boolean): Pt[] {
  const d = new Drive(car);
  d.resume(s, held);
  /* 押した直後は段がまだ前のままなので、段階は速度だけで決める */
  if (fresh) d.auto();
  return runOut(d);
}

export class Track {
  pts: Pt[] = [];
  /** 自動運転の予定。添字は pts と同じで、pts より先の分だけを使う */
  plan: (Pt | undefined)[] = [];
  /** 捨てた古い列の数 */
  lost = 0;
  /** 緊急停止で終わった記録か */
  cut = false;
  moving = false;
  /** 緊急停止を押したか（止まったと届くまで立てておく） */
  private halting = false;
  /** 記録を消した回数。音の列を持つ側が、消す時を知るのに使う */
  runs = 0;
  /** 前に描いてから変わったか。描いた側が false に戻す */
  changed = true;
  private planKey = '';
  /** まだ列にしていない時間 [s] */
  private rest = 0;
  private held = 0;
  private car: Car | null = null;

  private clear(): void {
    this.pts = [];
    this.plan = [];
    this.planKey = '';
    this.lost = 0;
    this.cut = false;
    this.rest = 0;
    this.halting = false;
    this.runs++;
    this.changed = true;
  }
  /** 左の k 列を捨てる */
  private drop(k: number): void {
    if (k <= 0) return;
    this.pts.splice(0, k);
    this.plan.splice(0, k);
    this.lost += k;
  }
  /** 緊急停止を押したとき・音を止めたとき（運転も止まる）に呼ぶ */
  halt(): void {
    this.halting = this.moving;
  }
  /** 運転の状態が届くたびに、前から dt [s] 進める。発車で記録を始め直す */
  step(s: DriveNow, car: Car, dt: number): void {
    const moving = s.kind !== 'stop';
    if ((moving && !this.moving) || (!moving && this.car !== car)) this.clear();
    const last = this.pts.at(-1),
      /* 「自動」を押すと、惰行の時間は数え直しになる */
      fresh = s.kind === 'auto' && !this.planKey.startsWith('auto');
    if (moving) this.extend(s, car, dt, last?.v ?? s.v);
    else if (this.moving) {
      /* 速度の線を 0 まで下ろす */
      if (last) this.pts.push({ ...last, v: 0 });
      this.cut = this.halting;
      this.halting = false;
      this.changed = true;
    }
    this.held = moving && !fresh && s.lever === 0 ? this.held + dt : 0;
    this.car = car;
    this.moving = moving;
    this.replan(s, car, fresh);
  }
  /** 時間どおりに列を足す。間が空いたら速度を from から直線でつなぐ */
  private extend(s: DriveNow, car: Car, dt: number, from: number): void {
    this.rest += dt;
    const k = Math.floor(this.rest / REC_DT);
    if (!k) return;
    this.rest -= k * REC_DT;
    const p = ptOf(modeOf(car, s), s, car);
    for (let i = 1; i <= k; i++) this.pts.push({ ...p, v: from + ((s.v - from) * i) / k });
    this.drop(this.pts.length - REC_CAP);
    this.changed = true;
  }
  /** 予定: 走る前は発車から、自動では今の続き。手動では出さない */
  private replan(s: DriveNow, car: Car, fresh: boolean): void {
    const n = this.pts.length,
      key = !n ? `idle ${car.id}` : s.kind === 'auto' ? `auto ${car.id}` : '';
    if (key === this.planKey) return;
    if (!key) this.plan = [];
    else if (!n) this.plan = planFromStop(car);
    else {
      const next = planFrom(car, s, this.held, fresh);
      this.drop(n + next.length - REC_CAP);
      this.plan = [...new Array<undefined>(this.pts.length).fill(undefined), ...next];
    }
    this.planKey = key;
    this.changed = true;
  }
}
