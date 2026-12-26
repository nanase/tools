/**
 * 電卓の計算の模型。数は 1 けたを 4 ビット（BCD）で持ち、1 けたずつ加算器を通す。
 * 手順は US 3,934,233 の Table II と図 11A〜11H のプログラムに合わせ、同じキーの列に同じ表示が出る。
 * JavaScript の + − × ÷ で答えを求めることはせず、答えはすべて addDigit の出力から作る。
 */
export type Key =
  | '0'
  | '1'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | '.'
  | '+'
  | '-'
  | '*'
  | '/'
  | '='
  | 'E'
  | 'C';
type Oper = '+' | '-' | '*' | '/' | '=';
export type Op = Exclude<Oper, '='>;
const isOper = (k: Key): k is Oper => '+-*/='.includes(k);
/** 数のけた数。先頭の 1 けたは桁あふれ用 */
export const N = 9;
/** 仮数 9 けた（[0] が桁あふれ用、[8] が一番下）と、小数点より下のけた数 */
export interface Num {
  m: number[];
  e: number;
}
type Bit = 0 | 1;
/** 加算器を 1 けたが通ったときの記録 */
export interface DigitStep {
  /** けたの番号。8 が一番下 */
  i: number;
  x: number;
  y: number;
  /** 実際に加算器へ入る y（引き算では 0 と 1 を反転） */
  yy: number;
  /** 4 つの全加算器への桁上がりと、最後の桁上がり。c[0] が一番下のビットへ入る */
  c: [Bit, Bit, Bit, Bit, Bit];
  /** 補正の前の 4 ビット */
  raw: number;
  /** 補正で足す数 */
  fix: 0 | 6 | 10;
  out: number;
  /** 次のけたへの桁上がり（引き算では桁借り） */
  carry: Bit;
}
export type Reg = 'A' | 'B' | 'C';
export interface Snap {
  A: Num;
  B: Num;
  C: Num;
  /** A と B の符号。true が負 */
  sa: boolean;
  sb: boolean;
  /** B が数ではなく、小数点の位置の印（2）を持っているか */
  mark: boolean;
  /** 右の数を待っている演算 */
  op: Op | null;
}
export type Why =
  | 'clear'
  | 'key'
  | 'point'
  | 'minus'
  | 'ce'
  | 'justify'
  | 'load'
  | 'align'
  | 'order'
  | 'add'
  | 'sub'
  | 'mulcopy'
  | 'muladd'
  | 'mulnext'
  | 'divcopy'
  | 'divtest'
  | 'divsub'
  | 'divnext'
  | 'norm'
  | 'over'
  | 'zero'
  | 'keep'
  | 'show'
  | 'mark';
export interface Ev {
  t: 'add' | 'sub' | 'cmp' | 'shl' | 'shr' | 'copy' | 'swap' | 'set';
  why: Why;
  /** 動いたレジスタ */
  r: Reg;
  /** 加算器を通るときの相手と、けたごとの記録（下のけたから） */
  y?: Reg;
  d?: DigitStep[];
  /** 比べた結果。x が y より小さいか */
  less?: boolean;
  /** かけ算・割り算で、いまの桁を何回くり返したか */
  n?: number;
  /** この動きの後のレジスタ */
  s: Snap;
}
/** 4 つの全加算器と補正を 1 けたが通る */
export function addDigit(i: number, x: number, y: number, carry: Bit, sub: boolean): DigitStep {
  const yy = sub ? ~y & 15 : y;
  /* 引き算では 1 を足す。下のけたへ 1 を貸していれば足さない */
  let c: Bit = sub ? (carry ? 0 : 1) : carry,
    raw = 0;
  const cs = [c];
  for (let b = 0; b < 4; b++) {
    const p = (x >> b) & 1,
      q = (yy >> b) & 1;
    raw |= (p ^ q ^ c) << b;
    c = ((p & q) | (c & (p ^ q))) as Bit;
    cs.push(c);
  }
  const over = sub ? !c : c === 1 || raw > 9,
    fix = over ? (sub ? 10 : 6) : 0;
  return { i, x, y, yy, c: cs as DigitStep['c'], raw, fix, out: (raw + fix) & 15, carry: over ? 1 : 0 };
}
const zero = (e = 0): Num => ({ m: Array<number>(N).fill(0), e });
const cp = (n: Num): Num => ({ m: [...n.m], e: n.e });
const isZero = (n: Num) => n.m.every((d) => d === 0);
/** 4 ビットで負の符号を表す値 */
const MINUS = 14;
/** 小数点より下は 7 けたまで */
const POINT = 7;

/** 小数点より下が e けたの数の、小数点の位置の印。その 1 けたにだけ 2 が入る（Table II の DPTPOS） */
const point = (e: number): Num => {
  const n = zero();
  n.m[N - 1 - Math.max(0, Math.min(N - 1, e))] = 2;
  return n;
};

interface Ops {
  mul: boolean;
  neg: boolean;
  any: boolean;
}
const none = (): Ops => ({ mul: false, neg: false, any: false });

export class Machine {
  A = zero();
  B = point(0);
  C = zero();
  sa = false;
  sb = false;
  mark = true;
  /** 桁あふれか 0 で割ったとき。C を押すまで止まる */
  error = false;
  /** 次の数字で表示を消す */
  private fresh = false;
  private eq = false;
  private point = false;
  /** 負の符号だけを入れた直後 */
  private lone = false;
  /** 前の答えを左の数として残しているか */
  private chain = false;
  /** 次に行う計算と、いま押された計算 */
  private op = none();
  private next = none();
  private log: Ev[] = [];

  /** いまの状態の写し。ゆっくり再生は、この写しから同じキーを押し直す */
  clone(): Machine {
    return Object.assign(new Machine(), structuredClone({ ...this, log: [] }));
  }
  snap(): Snap {
    return { A: cp(this.A), B: cp(this.B), C: cp(this.C), sa: this.sa, sb: this.sb, mark: this.mark, op: this.waiting };
  }
  /**
   * 右の数を待っている演算。「=」の後も、IC は「=」のくり返しのために演算を覚えているが、待ってはいない。
   * エラーで止まると、C のほかのキーを受けないので無い
   */
  private get waiting(): Op | null {
    const { any, mul, neg } = this.op;
    if (!any || this.eq || this.error) return null;
    return mul ? (neg ? '/' : '*') : neg ? '-' : '+';
  }
  private ev(t: Ev['t'], why: Why, r: Reg, more: Partial<Ev> = {}): void {
    this.log.push({ t, why, r, ...more, s: this.snap() });
  }
  /** x に y を足すか引く。dst が null なら比べるだけで残さない */
  private pass(t: 'add' | 'sub' | 'cmp', why: Why, r: 'A' | 'C', y: Num, dst: boolean, n?: number): Bit {
    const x = this[r],
      d: DigitStep[] = [];
    let c: Bit = 0;
    for (let i = N - 1; i >= 0; i--) {
      const s = addDigit(i, x.m[i], y.m[i], c, t !== 'add');
      c = s.carry;
      d.push(s);
    }
    if (dst) for (const s of d) x.m[s.i] = s.out;
    this.ev(t, why, r, { y: 'B', d, less: t === 'cmp' ? c === 1 : undefined, n });
    return c;
  }
  private shl(r: Reg, why: Why, count = true): void {
    const x = this[r];
    x.m.shift();
    x.m.push(0);
    if (count) x.e++;
    this.ev('shl', why, r);
  }
  private shr(r: Reg, why: Why, count = true): void {
    const x = this[r];
    x.m.pop();
    x.m.unshift(0);
    if (count) x.e--;
    this.ev('shr', why, r);
  }
  /** 画面に出す形にする（右へ寄せる） */
  private right(): void {
    if (isZero(this.A)) this.sa = false;
    this.show();
  }
  private show(): void {
    if (isZero(this.A) && !this.sa) {
      this.A = zero();
      this.ev('set', 'show', 'A');
      return;
    }
    if (this.sa) this.A.m[0] = MINUS;
    let moved = false;
    while (this.A.m[N - 1] < 1 && this.A.e >= 1) {
      this.shr('A', 'show');
      moved = true;
    }
    if (!moved) this.ev('set', 'show', 'A');
  }
  press(k: Key): Ev[] {
    this.log = [];
    if (k === 'C') {
      Object.assign(this, new Machine());
      this.log = [];
      this.ev('set', 'clear', 'A');
    } else if (!this.error) {
      if (k === '.') this.dot();
      else if (k === 'E') this.ce();
      else if (isOper(k)) this.oper(k);
      else this.digit(Number(k));
    }
    /* 表示する前に、B を小数点の位置の印にする。計算に使った数は消える */
    const same = this.mark && this.B.m[N - 1 - this.A.e] === 2;
    this.B = point(this.A.e);
    this.mark = true;
    if (this.log.length && !same) this.ev('set', 'mark', 'B');
    return this.log;
  }
  private wipe(why: Why): void {
    this.A = zero();
    this.sa = false;
    this.ev('set', why, 'A');
  }
  private dot(): void {
    this.point = true;
    this.lone = false;
    if (this.fresh) {
      this.fresh = false;
      this.wipe('clear');
    }
    this.ev('set', 'point', 'A');
  }
  private ce(): void {
    if (this.fresh) return;
    this.fresh = true;
    this.point = false;
    this.wipe('ce');
  }
  private digit(d: number): void {
    const A = this.A;
    if (this.fresh) {
      this.fresh = false;
      this.wipe('clear');
      this.digit(d);
      return;
    }
    let shift = true;
    if (this.sa) {
      if (A.m[0] === MINUS) return;
      if (this.lone) {
        if (!this.point && d === 0) return;
        this.lone = false;
        shift = false;
      }
    } else if (A.m[0] || A.m[1] || A.e >= POINT) return;
    if (shift) this.shl('A', 'key', this.point);
    A.m[N - 1] = d;
    this.ev('set', 'key', 'A');
  }
  private oper(k: Oper): void {
    if (k === '-' && this.fresh && !this.eq && this.op.mul) {
      /* × か ÷ の直後の − は、次の数の符号になる */
      this.A = zero(POINT);
      this.sa = true;
      this.lone = true;
      this.fresh = false;
      this.A.m[0] = MINUS;
      while (this.A.e >= 1) {
        this.A.m.pop();
        this.A.m.unshift(0);
        this.A.e--;
      }
      this.ev('set', 'minus', 'A');
      return;
    }
    let skip = false;
    if (k === '=') this.eq = true;
    else {
      this.next = { any: true, mul: k === '*' || k === '/', neg: k === '-' || k === '/' };
      if (this.fresh || this.eq) {
        this.eq = false;
        skip = true;
      }
    }
    this.left();
    this.lone = false;
    this.point = false;
    if (!skip && this.op.any) {
      this.B = cp(this.C);
      this.mark = false;
      if (this.chain) {
        /* 前の数（C）を A へ、いま入れた数を B と C へ */
        this.chain = false;
        [this.A, this.B] = [this.B, this.A];
        [this.sa, this.sb] = [this.sb, this.sa];
        this.C = cp(this.B);
      }
      this.ev('copy', 'load', 'B');
      if (this.op.mul) {
        this.sa = this.sa !== this.sb;
        if (this.op.neg) this.div();
        else this.mul();
      } else this.sum();
      if (this.error && isZero(this.A)) return;
    }
    this.finish();
  }
  /** 一番上のけたまで左へ寄せる */
  private left(): void {
    this.A.m = this.A.m.map((d) => (d === MINUS ? 0 : d));
    if (isZero(this.A)) {
      this.A.e = POINT;
      this.sa = false;
      return;
    }
    while (this.A.m[1] < 1) this.shl('A', 'justify');
  }
  private sum(): void {
    const keep = this.sb;
    if (this.op.neg) this.sb = !this.sb;
    if (this.A.e < this.B.e) this.swap('align');
    while (this.A.e > this.B.e) this.shr('A', 'align');
    if (this.pass('cmp', 'order', 'A', this.B, false)) this.swap('order');
    if (this.sa === this.sb) this.pass('add', 'add', 'A', this.B, true);
    else this.pass('sub', 'sub', 'A', this.B, true);
    this.sb = keep;
  }
  private swap(why: Why): void {
    [this.A, this.B] = [this.B, this.A];
    [this.sa, this.sb] = [this.sb, this.sa];
    this.ev('swap', why, 'A');
  }
  private mul(): void {
    this.C = cp(this.A);
    this.A = zero(this.A.e + this.B.e);
    this.ev('copy', 'mulcopy', 'C');
    for (;;) {
      const times = this.C.m[N - 1];
      for (let k = 1; k <= times; k++) {
        /* 下のけたから 1 を引きながら、同じ回数だけ足す */
        this.C.m[N - 1] = addDigit(N - 1, this.C.m[N - 1], 1, 0, true).out;
        this.pass('add', 'muladd', 'A', this.B, true, k);
      }
      this.shr('C', 'mulnext', false);
      if (isZero(this.C)) break;
      this.shr('A', 'mulnext');
      if (this.A.e < 0) this.error = true;
    }
    this.C = cp(this.B);
  }
  private div(): void {
    if (isZero(this.B)) {
      this.error = true;
      this.wipe('zero');
      return;
    }
    this.C = cp(this.A);
    this.A = zero(this.A.e);
    this.ev('copy', 'divcopy', 'C');
    if (!isZero(this.C)) {
      this.A.e -= this.B.e;
      this.error = this.A.e < 0;
      for (;;) {
        let n = 0;
        while (!this.pass('cmp', 'divtest', 'C', this.B, false, n)) {
          this.A.m[N - 1] = addDigit(N - 1, this.A.m[N - 1], 1, 0, false).out;
          this.pass('sub', 'divsub', 'C', this.B, true, ++n);
        }
        if (this.A.m[0] || this.A.m[1]) break;
        this.shl('C', 'divnext', false);
        this.shl('A', 'divnext');
        if (this.A.e === 0) this.error = false;
      }
    }
    this.C = cp(this.B);
  }
  /** 答えを 8 けたに収め、次の計算に備える */
  private finish(): void {
    if (this.A.m[0]) {
      this.shr('A', 'norm');
      if (this.A.e < 0) this.error = true;
    }
    if (this.error) {
      /* 小数点を左へ 8 けた動かした形で止まる */
      do this.A.e += N - 1;
      while (this.A.e < 0);
      if (this.sa) this.A.m[0] = MINUS;
      this.ev('set', 'over', 'A');
      return;
    }
    if (isZero(this.A)) {
      this.A.e = POINT;
      this.sa = false;
    } else while (this.A.m[1] < 1) this.shl('A', 'norm');
    if (this.next.any) {
      this.chain = true;
      this.C = cp(this.A);
      this.sb = this.sa;
      this.op = this.next;
      this.next = none();
      this.ev('copy', 'keep', 'C');
    }
    this.fresh = true;
    while (this.A.e > POINT) this.shr('A', 'norm');
    this.right();
  }
  /** 9 けたの表示。上のけたの 0 は消す */
  cells(): Cell[] {
    return cells(this.A);
  }
  text(): string {
    return this.cells()
      .map((c) => c.ch + (c.dot ? '.' : ''))
      .join('');
  }
}
export interface Cell {
  ch: string;
  dot: boolean;
}
export function cells(A: Num): Cell[] {
  let on = false;
  return A.m.map((d, i) => {
    const dot = i === N - 1 - A.e;
    if (d === MINUS) return { ch: '-', dot };
    if (d || dot || i === N - 1) on = true;
    return { ch: on ? String(d) : '', dot };
  });
}
