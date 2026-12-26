/** 図を動かす元。止まっている間は一定の高さの音、再生中は鳴っている音、ユニットではゆっくりの電流と電池も使う */
import type { Feed } from './labels';
import { type Box, boxOf, PEAK } from './model';
import { boostOf, Cell, Clip, type Now, REST, slowOf, Tone } from './motion';
import type { Sound } from './sound';

const TAU = 2 * Math.PI;
/** ゆっくりの電流 [Hz]。共振よりずっと低く、コーンが電流に付いて動く */
const CRAWL = 5,
  /** 電池の電圧 [V] */
  BATTERY = 3,
  /** 曲を映すときの、部分の端で動きをなめらかに始めて終える長さ [s] */
  EDGE = 0.006,
  /** 部分の初めから空けておく長さ [s]。離れた所の空気に、少し前の動きを使うため */
  HEAD = 0.004;

export interface Motion {
  /** 遅れ [s] ごとの動き */
  at: (late: number) => Now;
  /** 実際の何分の 1 の速さか */
  slow: number;
  /** 動きの倍率 */
  boost: number;
}
/** 何を映すか */
export interface Course {
  /** ユニットに流す電流。エンクロージャを見ているときは null */
  feed: Feed | null;
  /** 鳴っている音に合わせるか */
  live: boolean;
  /** 断面を見ているか */
  cut: boolean;
}
/**
 * 動きの倍率は、箱どうしの動きを比べられるように、箱を替えても変えない（箱に入れないユニットに合わせる）。
 * 外観では動きが分かりにくいので大きくする。断面で同じにすると、コイルが後ろの板に当たって見える
 */
interface Size {
  /** 一定の高さの音で、見える振幅の目安 [mm] */
  mm: number;
  /** ゆっくりの電流と電池・曲での倍率 */
  slow: number;
  live: number;
}
const CUT: Size = { mm: 11, slow: 2, live: 8 },
  OUT: Size = { mm: 17, slow: 3, live: 12 },
  PHONE: Size = { mm: 0.35, slow: 1, live: 5 };

export class Mover {
  private phase = 0;
  private tone: Tone;
  private readonly crawl = new Tone(boxOf('bare'), CRAWL);
  private readonly cell = new Cell();
  private clip: Clip | null = null;
  /** 部分の中のいまの時刻 [s] */
  private t = 0;
  private cut = false;
  constructor(
    private readonly sound: Sound,
    private box: Box,
    private hz: number,
  ) {
    this.tone = new Tone(box, hz);
  }
  /** 箱か音の高さを替える */
  tune(box: Box, hz: number): void {
    this.tone = new Tone(box, hz);
    if (box !== this.box) this.clip = null;
    this.box = box;
    this.hz = hz;
  }
  /** 位相 [rad] を決めて始め直す */
  restart(phase: number): void {
    this.phase = phase;
    this.cell.reset();
  }
  private get size(): Size {
    return this.box.id === 'phone' ? PHONE : this.cut ? CUT : OUT;
  }
  /** 実際の時間で dt [s] 進めたときの動き。dt が 0 なら止まった図 */
  step(dt: number, { feed, live, cut }: Course): Motion {
    this.cut = cut;
    if (feed === 'plus' || feed === 'minus') {
      const slow = 20,
        now = this.cell.step(feed === 'plus' ? BATTERY : -BATTERY, dt / slow);
      return { at: () => now, slow, boost: this.size.slow };
    }
    if (live) return this.follow(dt);
    this.clip = null;
    const m = this.steady(feed);
    this.phase += (TAU * (feed === 'slow' ? CRAWL : this.hz) * dt) / m.slow;
    return m;
  }
  /** ago 秒前から同じ電流が続いていたとみなした、その時刻の動き */
  before(ago: number, feed: Feed): { now: Now; boost: number } {
    const { slow, boost } = this.steady(feed),
      a = this.phase - (TAU * (feed === 'slow' ? CRAWL : this.hz) * ago) / slow;
    return { now: feed === 'slow' ? this.slowly(a) : this.tone.at(a), boost };
  }
  private slowly(a: number): Now {
    const n = this.crawl.at(a);
    /* 遅い動きでは音がほとんど出ないので、色はコーンの位置に合わせる */
    return { ...n, front: n.x * 150 };
  }
  private steady(feed: Feed | null): Motion {
    if (feed === 'slow') return { at: () => this.slowly(this.phase), slow: 8, boost: this.size.slow };
    return {
      at: (late) => this.tone.at(this.phase, late),
      slow: slowOf(this.hz),
      boost: boostOf(this.hz, this.box.id === 'phone' ? this.box : boxOf('bare'), this.size.mm),
    };
  }
  /** 鳴っている音の短い部分を取り、遅くして見せる。終わったら次の部分を取る */
  private follow(dt: number): Motion {
    const { box } = this,
      boost = this.size.live,
      slow = 40;
    if (!this.clip || this.t > this.clip.span - HEAD) {
      const s = this.sound.ripe() ? this.sound.snap(box) : null;
      if (s) {
        this.clip = new Clip(s, box, box.id === 'phone' ? 1.4e-4 : 4.5e-4);
        this.t = HEAD;
      }
    }
    const { clip } = this;
    if (!clip) return { at: () => REST, slow, boost };
    this.t += dt / slow;
    const { t } = this,
      z = Math.max(0, Math.min(1, (t - HEAD) / EDGE, (clip.span - t) / EDGE)),
      /* 電流は、部分の中のいちばん大きな値を振幅にそろえる */
      amp = clip.gain * PEAK;
    return {
      at: (late) => {
        const n = clip.at(t, late);
        return { x: n.x * z, port: n.port * z, i: n.i * z * amp, front: n.front * z, flow: n.flow * z, p: n.p * z };
      },
      slow,
      boost,
    };
  }
}
