/** 1 回分の操作と時間の流れ。着火前・室内から始め、初めの操作までは時計を止める（DOM に依存しない） */
import { FULL, Iron, PLACES, type Place, Warmer } from './sim';

/** 温度の記録。T は触媒、Tb は本体、D は使い捨てカイロ [℃] */
export interface Sample {
  t: number;
  T: number;
  Tb: number;
  D: number;
}
/** 操作の記録。only は、その種類のカイロにだけ関わる操作 */
export interface Mark {
  t: number;
  name: string;
  only?: 'pt';
}
export interface Status {
  text: string;
  on: boolean;
}
/** 今の状態から元に戻す操作をしたときの見込み。tone は、続く（go）かあぶり直し（ng）か */
export interface Outlook {
  lead: string;
  key?: string;
  tone?: 'go' | 'ng';
  tail?: string;
}

/** 記録の数の上限。超えたら古い方を 1 つおきに間引く */
const KEEP = 9000;

export class Session {
  w = new Warmer();
  iron = new Iron();
  hist: Sample[] = [];
  marks: Mark[] = [];
  /** 袋に残す空気 [L] */
  V = 0.25;
  /** 早送りの倍率。あぶっている間は等速 */
  speed = 10;
  run = false;
  /** 一度でもあぶったか */
  used = false;
  flame = false;
  /** あぶっている秒数 */
  flameT = 0;
  private last = 0;

  constructor() {
    this.put();
  }

  /** 着火前に戻す。袋の空気と速さは変えない */
  reset(): void {
    this.w = new Warmer();
    this.iron = new Iron();
    this.hist = [];
    this.marks = [];
    this.run = this.used = this.flame = false;
    this.put();
  }

  private put(): void {
    const { t, T, Tb } = this.w;
    this.hist.push({ t, T, Tb, D: this.iron.T });
    this.last = t;
    if (this.hist.length > KEEP) this.hist = this.hist.filter((_, i) => i % 2 || i > KEEP * 0.65);
  }
  private mark(name: string, only?: 'pt'): void {
    this.marks.push({ t: this.w.t, name, only });
  }
  private advance(dt: number, flame = false): void {
    this.w.step(dt, flame);
    this.iron.step(dt);
    if (this.w.t - this.last >= Math.max(0.5, this.speed * 0.12)) this.put();
  }

  /** 実時間で real 秒たったぶんを進める */
  tick(real: number): void {
    if (this.flame) {
      this.flameT += real;
      this.advance(real, true);
    } else if (this.run) for (let left = real * this.speed; left > 0; left -= 20) this.advance(Math.min(20, left));
  }

  /** あぶる・やめる。袋の中ではあぶれず、ポケットの中なら室内へ移してからあぶる */
  light(on: boolean): void {
    if (on === this.flame || (on && this.w.bag)) return;
    if (on && this.w.place === 'pocket') this.move('room');
    this.flame = on;
    if (!on) return;
    this.used = this.run = true;
    this.flameT = 0;
    this.mark('あぶる', 'pt');
  }
  toggleBag(): void {
    this.light(false);
    this.run = true;
    const on = !this.w.bag;
    for (const k of [this.w, this.iron]) {
      if (on) k.putIn(this.V);
      else k.takeOut();
    }
    this.mark(on ? '袋に入れる' : '袋から出す');
  }
  move(place: Place): void {
    if (place === this.w.place) return;
    this.light(false);
    this.run = true;
    this.w.place = this.iron.place = place;
    this.mark(PLACES[place].name);
  }
  refuel(): void {
    this.w.refuel();
    this.mark('給油', 'pt');
  }
  /** 給油できない理由。できるときは空 */
  get noRefuel(): string {
    const w = this.w;
    return w.bag ? '袋の中は不可' : w.on || this.flame ? '反応中は不可' : w.fuel > FULL - 0.5 ? '満タン' : '';
  }

  /** 発熱はしているが、このままだと冷めて止まるか。ベンジンが切れる間際は数えない */
  private get fading(): boolean {
    const w = this.w;
    return w.on && !w.bag && w.fuel > 0.35 && !w.revives();
  }

  /** 温度のグラフに出す長さ [s] */
  get window(): number {
    return this.speed >= 600 ? 93600 : this.speed >= 60 ? 7200 : this.speed >= 10 ? 4200 : 600;
  }

  get status(): Status {
    const w = this.w;
    if (this.flame) return { text: 'あぶっている', on: true };
    if (w.on && !this.fading) return { text: '反応中', on: true };
    const text = !this.used
      ? '着火前'
      : w.fuel < 0.006
        ? 'ベンジン切れ'
        : w.bag && w.x < 0.09
          ? '酸素切れ'
          : w.on || w.T > w.Tb + 25
            ? '冷めていく途中'
            : '停止';
    return { text, on: false };
  }

  get outlook(): Outlook {
    const w = this.w;
    if (this.flame) return { lead: '触媒の温度を上げている' };
    const snow = w.place === 'snow';
    if (!this.used) {
      if (w.bag) return { lead: '袋から出して', key: 'あぶる', tail: 'と反応が始まる' };
      /* 雪の上では、あぶっても冷えて止まる */
      if (snow) return { lead: '室内に移して', key: 'あぶる', tail: 'と反応が続く' };
      const to = w.place === 'pocket' ? '室内に出して反応を始める' : '反応が始まる';
      return { lead: '', key: 'あぶる', tail: `ボタンを 3 秒ほど長押しすると${to}` };
    }
    if (w.fuel < 0.006) return { lead: w.bag ? '袋から出して' : '', key: '給油してあぶり直す', tail: 'と再開' };
    const ok = w.revives(snow ? 'pocket' : w.place);
    if (w.bag || snow) {
      const [go, ng] = !w.bag
        ? ['ポケットに入れると', 'ポケットに入れても']
        : snow
          ? ['袋から出してポケットに入れると', '袋から出してポケットに入れても']
          : ['袋から出すと', '袋から出しても'];
      return ok
        ? { lead: `今、${go}`, key: '反応が続く見込み', tone: 'go' }
        : { lead: `今、${ng}`, key: 'あぶり直しが必要な見込み', tone: 'ng' };
    }
    if (this.fading) return { lead: 'このままだと', key: '反応が止まる見込み', tone: 'ng' };
    if (w.on) return { lead: '反応の熱だけで続いている' };
    return ok ? { lead: '反応が再び強まっている途中' } : { lead: '', key: 'あぶる', tail: 'と反応が始まる' };
  }

  get ironStatus(): Status {
    const w = this.iron;
    return { text: w.on ? '発熱中' : w.spent ? '発熱終了' : '酸素切れ', on: w.on };
  }
  get ironOutlook(): Outlook {
    const w = this.iron;
    if (w.on) return { lead: 'あぶらなくても発熱が続く' };
    return w.spent
      ? { lead: '鉄がさびきると元には戻らない' }
      : { lead: '今、袋から出すと', key: '発熱が戻る見込み', tone: 'go' };
  }
}
