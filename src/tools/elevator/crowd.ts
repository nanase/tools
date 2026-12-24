/** 人の流れ。来る時刻と乗る階・降りる階を、種の決まった乱数で作る。階は 0 が 1 階 */
import { mulberry32 } from '@lib/num/rng';

/** 決まった間隔でまとまって来る人 */
export interface Wave {
  /** 来る人のうち、まとまって来る人の割合 */
  share: number;
  /** 来る間隔と、来はじめてから来終わるまで [s] */
  every: number;
  within: number;
  /** 出発する階（1 階より上の階のうち、下からの割合）。1 階から来るなら null */
  from: number | null;
}
export interface Flow {
  /** 1 階から上へ・上から 1 階へ・上の階どうし の割合（足して 1） */
  mix: readonly [up: number, down: number, inter: number];
  /** 1 時間に来る人数 */
  perHour: number;
  /** 上の階どうしの移動は、すべて最上階との行き来にする */
  top?: boolean;
  wave?: Wave;
}
export interface Arrival {
  id: number;
  t: number;
  from: number;
  to: number;
  you?: boolean;
}

/** まとまって来る人が初めに来る時刻 [s]。ページを開いた時刻（world.ts の WARM）の少し後にも来るように決めた */
const FIRST = 300;
/** 自分で足した人の番号の初め */
const YOU = 1e6;

export class Crowd {
  readonly list: Arrival[] = [];
  /** ばらばらに来る人とまとまって来る人の、次の時刻 */
  private readonly next: [steady: number, wave: number] = [0, 0];
  /** まとまって来る人の、来ている間だけ進む時刻 */
  private inWave = 0;
  private readonly rnd: () => number;
  private added = 0;

  constructor(
    private readonly floors: number,
    private readonly flow: Flow,
    seed: number,
  ) {
    this.rnd = mulberry32(seed);
    this.draw(0);
    this.draw(1);
  }

  /** 流れ i の、次に来る時刻を決める */
  private draw(i: 0 | 1): void {
    const { wave, perHour } = this.flow,
      share = wave?.share ?? 0,
      rate = ((i ? share : 1 - share) * perHour) / 3600;
    if (rate <= 0) {
      this.next[i] = Infinity;
      return;
    }
    const wait = -Math.log(1 - this.rnd()) / rate;
    if (!i || !wave) {
      this.next[i] += wait;
      return;
    }
    this.inWave += wait;
    const k = Math.floor(this.inWave / wave.every);
    this.next[1] = FIRST + k * wave.every + (this.inWave / wave.every - k) * wave.within;
  }

  /** 乗る階と降りる階 */
  private route(wave: Wave | undefined): [from: number, to: number] {
    const { floors, rnd, flow } = this,
      upper = (): number => 1 + Math.floor(rnd() * floors),
      other = (a: number): number => {
        const b = 1 + Math.floor(rnd() * (floors - 1));
        return b >= a ? b + 1 : b;
      };
    if (wave) {
      if (wave.from === null) return [0, upper()];
      const from = Math.max(1, Math.round(floors * wave.from));
      return [from, other(from)];
    }
    const k = rnd(),
      [up, down] = flow.mix;
    if (k < up) return [0, upper()];
    if (k < up + down) return [upper(), 0];
    if (!flow.top) {
      const a = upper();
      return [a, other(a)];
    }
    const a = 1 + Math.floor(rnd() * (floors - 1));
    return rnd() < 0.5 ? [a, floors] : [floors, a];
  }

  /** 時刻 t までの人を用意する */
  upto(t: number): void {
    for (;;) {
      const i = this.next[0] <= this.next[1] ? 0 : 1,
        at = this.next[i];
      if (at > t) return;
      const [from, to] = this.route(i ? this.flow.wave : undefined);
      this.insert({ id: this.list.length - this.added, t: at, from, to });
      this.draw(i);
    }
  }

  /** 自分で足す人 */
  add(p: { t: number; from: number; to: number }): Arrival {
    const a: Arrival = { ...p, id: YOU + this.added++, you: true };
    this.insert(a);
    return a;
  }

  private insert(a: Arrival): void {
    let i = this.list.length;
    while (i && this.list[i - 1].t > a.t) i--;
    this.list.splice(i, 0, a);
  }
}
