/** 紙に書いた線と、書いている間のペンの状態。長さの単位は mm、時間は s */
import { airAfter, type BallKey, cover, INKS, type InkKey, mix, TILT, touchOf } from './ink';

export interface Dot {
  x: number;
  y: number;
  /** 書き始めからの道のり。かすれの模様の位置に使う */
  s: number;
  /** 線の太さ */
  w: number;
  /** 濃さ 0〜1 */
  d: number;
}
export interface Stroke {
  ink: InkKey;
  dots: Dot[];
}
export type Dir = readonly [number, number];

/** 速さを測り直すまでの時間と、速さをならす時間 [s]。1 ms ごとに動きが届くマウスでも同じ速さになるよう、時間で決める */
const SPAN = 0.004,
  EASE = 0.039;
/** 線を刻む間隔 */
const STEP = 0.06;
/** 油性のインクがチップの縁にたまり、紙に落ちるまでの長さ */
const BLOB = 90;

export class Writing {
  ink: InkKey = 'gel';
  ball: BallKey = '0.7';
  /** ペン先が上を向いているか */
  up = false;
  tilt: number = TILT.first;
  strokes: Stroke[] = [];
  pos = { x: 0, y: 0 };
  /** 進む向き（単位ベクトル） */
  dir: Dir = [1, 0];
  /** 書く速さ */
  v = 0;
  air = 0;
  /** チップの縁にたまったインク 0〜1 */
  blob = 0;
  private dist = 0;
  private run = 0;
  private turned = 0;
  /** 速さを前に測ってから動いた長さと時間 */
  private gone = { ds: 0, dt: 0 };
  private last: Dir = [1, 0];

  /** ボールが転がった向きと角度 [rad] を受け取る */
  onRoll: ((dir: Dir, angle: number) => void) | null = null;

  get radius(): number {
    return Number(this.ball) / 2;
  }
  get width(): number {
    return INKS[this.ink].width[this.ball];
  }
  get touch(): number {
    return touchOf(this.tilt);
  }
  /** 転がる割合。縁が紙に当たると回りにくくなる */
  get turning(): number {
    return 1 - 0.75 * this.touch;
  }

  choose(ink: InkKey): void {
    this.ink = ink;
    this.air = 0;
    this.blob = 0;
  }
  /** 紙を空にし、入った空気も抜く */
  clear(): void {
    this.strokes = [];
    this.air = 0;
    this.blob = 0;
  }
  begin(x: number, y: number): void {
    this.strokes.push({ ink: this.ink, dots: [{ x, y, s: this.dist, w: this.width, d: 0.6 }] });
    this.pos = { x, y };
    this.run = 0;
    this.v = 0;
    this.gone = { ds: 0, dt: 0 };
  }
  /** 動かさずに離したとき、点を書く。描き始める点の番号を返す */
  dot(): number {
    const st = this.strokes.at(-1);
    if (st?.dots.length !== 1) return -1;
    const { x, y } = st.dots[0];
    this.dist += 0.01;
    st.dots.push({
      x: x + 0.01,
      y,
      s: this.dist,
      w: this.width * 1.2,
      d: cover({ ink: this.ink, v: 0, run: 2, air: this.air, touch: this.touch }),
    });
    return 1;
  }

  /** ペン先だけを動かす。書いた線は変えない。動いた長さと向きを返す */
  move(x: number, y: number, dt: number): { ds: number; e: Dir } | null {
    const dx = x - this.pos.x,
      dy = y - this.pos.y,
      ds = Math.hypot(dx, dy);
    if (ds < 0.004) return null;
    const e: Dir = [dx / ds, dy / ds],
      m = Math.min(1, ds / 0.25),
      ex = mix(this.dir[0], e[0], m),
      ey = mix(this.dir[1], e[1], m),
      l = Math.hypot(ex, ey) || 1;
    const { gone } = this;
    gone.ds += ds;
    gone.dt += dt;
    if (gone.dt >= SPAN) {
      this.v = mix(this.v, gone.ds / gone.dt, 1 - Math.exp(-gone.dt / EASE));
      this.gone = { ds: 0, dt: 0 };
    }
    this.dir = [ex / l, ey / l];
    this.onRoll?.(e, (ds / this.radius) * this.turning);
    this.pos = { x, y };
    return { ds, e };
  }

  /** 線を書き足す。描き直しを始める点の番号を返す */
  draw(x: number, y: number, dt: number): number {
    const st = this.strokes.at(-1),
      from = { ...this.pos },
      moved = this.move(x, y, dt);
    if (!st || !moved) return -1;
    const { ds, e } = moved,
      n = Math.max(1, Math.ceil(ds / STEP)),
      h = ds / n,
      first = Math.max(1, st.dots.length),
      oil = this.ink === 'oil';
    for (let i = 1; i <= n; i++) {
      this.run += h;
      this.dist += h;
      this.air = airAfter(this.air, this.ink, this.up, h);
      this.blob = oil ? Math.min(1, this.blob + h / BLOB) : 0;
      st.dots.push({
        x: from.x + ((x - from.x) * i) / n,
        y: from.y + ((y - from.y) * i) / n,
        s: this.dist,
        /* 止まりぎわはインクが広がって少し太くなる */
        w: this.width * (1 + 0.22 * Math.exp(-this.v / 7) * (oil ? 0.3 : 1)),
        d: cover({ ink: this.ink, v: this.v, run: this.run, air: this.air, touch: this.touch }),
      });
    }
    /* 急に向きを変えると、たまったインクが紙に付く */
    this.turned = mix(this.turned, Math.abs(e[0] * this.last[1] - e[1] * this.last[0]) * 4, 0.3);
    this.last = e;
    const end = st.dots.at(-1);
    if (oil && end && this.blob > 0.85 && this.turned > 1.2) {
      this.blob = 0.1;
      st.dots.push({ ...end, x: end.x + 0.01, w: end.w * 1.9, d: 1 });
    }
    return first;
  }

  /** 初めから紙にある、輪の続く線。選んでいるインクに関わらずゲルの 0.7 mm で書いてある。left・base は書き出しの位置、wide は横の長さ、turns は輪の数、k は大きさ */
  sample(o: { left: number; base: number; wide: number; turns: number; k: number }): void {
    const dots: Dot[] = [],
      N = Math.round(o.turns * 104);
    let s = 0;
    for (let i = 0; i <= N; i++) {
      const q = (i / N) * 2 * Math.PI * o.turns,
        x = o.left + (i / N) * o.wide + Math.sin(q) * 1.5 * o.k + (1 - Math.cos(q)) * 0.1,
        y = o.base - 1.9 * o.k + Math.cos(q) * 1.9 * o.k,
        p = dots.at(-1);
      if (p) s += Math.hypot(x - p.x, y - p.y);
      dots.push({ x, y, s, w: INKS.gel.width['0.7'], d: 1 });
    }
    this.strokes = [{ ink: 'gel', dots }];
    this.dist = s;
    const e = dots[N],
      b = dots[N - 5],
      l = Math.hypot(e.x - b.x, e.y - b.y) || 1;
    this.pos = { x: e.x, y: e.y };
    this.dir = [(e.x - b.x) / l, (e.y - b.y) / l];
  }
}

/** ゆっくり再生。最後に書いた線を、ペン先が一定の速さでたどる */
export class Replay {
  /** たどる速さ [mm/s] */
  static readonly SPEED = 1.2;
  /** 長い線は終わりのこの長さだけをたどる */
  static readonly LONG = 9;
  /** 終わりで止まる時間 [s] */
  static readonly HOLD = 1;
  private s: number;
  private i = 0;
  private hold = 0;
  /** 次の step が、たどり始めの位置へ移る回か */
  private first = true;
  private readonly from: number;

  constructor(readonly stroke: Stroke) {
    const p = stroke.dots,
      end = p[p.length - 1].s;
    this.from = Math.max(p[0].s, end - Replay.LONG);
    this.s = this.from;
  }
  /** たどれる長さのある線か */
  static able(st: Stroke | undefined): st is Stroke {
    return !!st && st.dots.length > 2 && st.dots[st.dots.length - 1].s - st.dots[0].s > 0.2;
  }
  /** dt 進めた位置。初めに戻ったときは jump が真 */
  step(dt: number): { x: number; y: number; jump: boolean } {
    const p = this.stroke.dots,
      end = p[p.length - 1].s;
    let jump = this.first;
    this.first = false;
    if (this.s >= end) {
      this.hold += dt;
      if (this.hold > Replay.HOLD) {
        this.hold = 0;
        this.s = this.from;
        this.i = 0;
        jump = true;
      }
    } else this.s = Math.min(end, this.s + dt * Replay.SPEED);
    while (this.i < p.length - 2 && p[this.i + 1].s < this.s) this.i++;
    const a = p[this.i],
      b = p[this.i + 1],
      f = Math.min(1, Math.max(0, (this.s - a.s) / (b.s - a.s || 1)));
    return { x: mix(a.x, b.x, f), y: mix(a.y, b.y, f), jump };
  }
  /** たどった所までの線 */
  part(pos: { x: number; y: number }): Stroke {
    const cut = this.stroke.dots.slice(0, this.i + 1);
    return { ink: this.stroke.ink, dots: [...cut, { ...cut[cut.length - 1], ...pos }] };
  }
}
