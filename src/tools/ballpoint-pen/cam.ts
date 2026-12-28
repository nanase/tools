/**
 * ノックのカムの動き。角度は度、軸に沿う位置は mm で、正の向きがノック棒の側。
 * 回転子の爪は 120° ごとに 3 つ。ばねが回転子をノック棒の側へ押し、ノック棒の歯か軸の内側の突起の、先に当たる方で止まる。
 * どちらの斜面も同じ向きに下がるので、当たるたびに回転子が同じ向きへ滑って回る
 */

/** 爪の幅 [°] */
export const CLAW = 16;
/** 溝に入って先端が引っ込んだ位置と、突起に掛かって先端が出た位置 [mm] */
export const IN = 7;
export const OUT = 2;
/** ノック棒を押し込める限り [mm] */
export const DEEP = -2.5;

const wrap = (a: number, n: number): number => ((a % n) + n) % n;
/** 60° ごとの斜面。段差の角度ちょうどでは、低い方ではなく高い方の縁に当たる */
const slope = (f: number): number => ((wrap(f, 120) <= 60 ? wrap(f, 120) : wrap(f, 120) - 60) / 60) * OUT;
/** 軸の内側の突起の、先端側の縁。溝の所は奥まで開いている */
export const rib = (f: number): number => (wrap(f, 120) > 120 - CLAW - 1 ? IN + 1.4 : slope(f));
/** 爪の先が動ける、ノック棒の側の限り */
export const stop = (f: number): number => {
  const a = wrap(f, 120);
  return a < 0.6 || a > 119.4 ? IN : slope(f);
};
/** ノック棒の歯の高さ */
export const teeth = (f: number): number => (wrap(f - 30, 60) / 60) * OUT;

const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));

/** ゆっくり見せるときの速さ */
export const SLOW = 1 / 14;

export class Cam {
  /** 回転子の角度 */
  th = 0;
  /** 回転子の爪の先の位置 */
  u = IN;
  /** ノック棒の歯の根元の位置 */
  p = IN - teeth(0);
  /** 押しているか */
  held = false;
  /** 図の中でつかんだノック棒の位置。つかんでいなければ null */
  drag: number | null = null;
  slow = false;
  /** 短く押したときも、押し切って爪がノック棒の歯の段に着くまで戻さない */
  private tap = false;
  /** 最後に当たった段差の角度 */
  private met = 0;
  /** 部品が当たったとき。strong は爪が溝の奥か突起で止まったとき */
  onHit: ((strong: boolean) => void) | null = null;

  press(): void {
    this.held = true;
    this.tap = true;
  }
  release(): void {
    this.held = false;
  }
  /** 先端が出た位置・引っ込んだ位置で止まっているか */
  get rest(): 'out' | 'in' | null {
    return Math.abs(this.u - OUT) < 0.3 ? 'out' : Math.abs(this.u - IN) < 0.3 ? 'in' : null;
  }

  /** dt [s] 進める。動いたら true */
  step(dt: number): boolean {
    const { th, u, p } = this,
      n = 6,
      h = (dt / n) * (this.slow ? SLOW : 1);
    if (this.tap && this.p <= DEEP + 0.02 && wrap(this.th - 30, 60) > 59.999) this.tap = false;
    const want = this.drag ?? (this.held || this.tap ? DEEP : null);
    for (let i = 0; i < n; i++) this.sub(h, want);
    return th !== this.th || u !== this.u || p !== this.p;
  }

  private sub(h: number, want: number | null): void {
    const free = want === null;
    if (want !== null) {
      /* 引き出しても、回転子に触れる位置より先へは出ない */
      const far = Math.max(OUT - teeth(0), stop(this.th) - teeth(this.th));
      this.p += clamp(Math.min(want, far) - this.p, -70 * h, 150 * h);
    }
    const limit = (a: number): number => (free ? stop(a) : Math.min(stop(a), this.p + teeth(a)));
    /* ばねが回転子を押し戻す */
    const L = limit(this.th);
    if (this.u > L) this.u = L;
    else {
      const was = this.u;
      this.u = Math.min(L, this.u + 130 * h);
      if (this.u === IN && was < IN) this.onHit?.(true);
    }
    if (free) {
      const at = this.u - teeth(this.th);
      this.p = Math.max(this.p, DEEP);
      this.p = this.p < at ? Math.min(at, this.p + 130 * h) : at;
    }
    /* 爪が溝の中にある間は回れない */
    if (this.u > OUT + 0.05) {
      if (free) this.th = Math.round(this.th / 120) * 120;
      return;
    }
    /* 斜面に沿って回り、次の段差で止まる。押している間はノック棒の歯の段、戻すと突起の段 */
    for (let left = 520 * h; left > 0; ) {
      const d = Math.min(left, 0.5),
        a = this.th + d,
        b = limit(a);
      left -= d;
      if (this.u > b + 0.03) {
        const at = free ? 0 : 30,
          z = Math.round((this.th - at) / 60) * 60 + at;
        if (Math.abs(this.th - z) < 1.2) {
          if (z !== this.met) this.onHit?.(free);
          this.met = z;
          this.th = z - (free ? 0 : 1e-4);
        }
        break;
      }
      if (this.u < limit(this.th) - 0.02) break;
      this.th = a;
      this.u = Math.min(b, this.u + (d / 60) * OUT + 0.001);
    }
  }
}
