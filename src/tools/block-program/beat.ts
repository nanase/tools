/**
 * 拍の割り振り（DOM に触れない）。箱に入る・出るの動きを挟んでも、音と音の間隔（1 拍）を変えない。
 * 次の音までの歩を先読みし、1 拍の長さを、歩ごとの動き（Ls）と、その歩のあとの待ち（Ws）に配る。合計は 1 拍。
 * 出る歩に厚く、入る歩に中くらいに配る。動きは 1 回あたり want まで
 */
import { type Machine, probe, tick } from './model';

export interface Beat {
  /** 次の歩の動きの長さ [ms] */
  L: number;
  /** 最初の待ち [ms] */
  h: number;
  /** 歩ごとの動きの長さ。Ls[j] は j 歩目（1 始まり） */
  Ls: number[];
  /** 歩ごとのあとの待ち。Ws[j] は j 歩目のあと（0 は音の歩のあと） */
  Ws: number[];
  /** 今の歩の番号 */
  i: number;
  /** 歩ごとの深さの変化（入る 1、出る -1） */
  dirs?: number[];
  /** 1 拍の長さ [ms]。null なら最初の音の前 */
  gap?: number;
}

/** 先読みする歩の上限 */
const LOOK = 16;

/**
 * 次の音までの拍を割り振る。gap は 1 拍の長さ [ms]（最初の音の前は null）、want は 1 回の動きの長さの上限、
 * speed は速さの 1 拍 [ms]
 */
export function planBeat(m: Machine, gap: number | null, want: number, speed: number): Beat {
  const pr = probe(m);
  const before = pr.out.length;
  let depth = pr.mark ? pr.mark.trail.length : null;
  const dirs: number[] = [];
  while (!pr.done && !pr.error && pr.out.length === before && dirs.length < LOOK) {
    tick(pr);
    const d = pr.mark?.trail.length;
    dirs.push(depth != null && d != null ? Math.sign(d - depth) : 0);
    depth = d ?? null;
  }
  const count = Math.max(1, dirs.length);
  if (gap == null) {
    const h = Math.max(75, speed * 0.5);
    return { L: want, h, Ls: Array(LOOK + 2).fill(want), Ws: Array(LOOK + 2).fill(h), i: 0 };
  }
  /* 重み: ふつうの待ち 0.8、ゴールで止まる待ち（出る歩の前）2.6、出てすぐ入る間 0.35、出る動き 10、入る動き 5.5 */
  const Lw = [0],
    Ww: number[] = [];
  for (let j = 1; j <= count; j++) {
    const d = dirs[j - 1] || 0;
    Lw[j] = d < 0 ? 10 : d > 0 ? 5.5 : 0;
  }
  for (let j = 0; j < count; j++) {
    const nd = dirs[j] || 0,
      pd = j > 0 ? dirs[j - 1] || 0 : 0;
    Ww[j] = nd < 0 ? 2.6 : nd > 0 && pd < 0 ? 0.35 : 0.8;
  }
  const sum = Lw.reduce((a, b) => a + b, 0) + Ww.reduce((a, b) => a + b, 0);
  const u = gap / sum;
  let excess = 0;
  const Ls = Lw.map((w) => {
    const L = w * u,
      c = Math.min(L, want);
    excess += L - c;
    return c;
  });
  const ws = Ww.reduce((a, b) => a + b, 0);
  const Ws = Ww.map((w) => w * u + (excess * w) / ws);
  /* setTimeout は端数を切るので、整数にそろえて合計を拍の長さに保つ */
  let acc = 0,
    racc = 0;
  const seq: ['W' | 'L', number][] = [];
  for (let j = 0; j < count; j++) {
    seq.push(['W', j]);
    seq.push(['L', j + 1]);
  }
  for (const [k, j] of seq) {
    const arr = k === 'W' ? Ws : Ls;
    acc += arr[j];
    const r = Math.round(acc) - racc;
    racc += r;
    arr[j] = r;
  }
  return { L: Ls[1] || 0, h: Ws[0], Ls, Ws, i: 0, dirs, gap };
}

/** 次の歩へ進め、その歩の動き（L）とあとの待ち（W）を返す */
export function beatStep(b: Beat | undefined): { L?: number; W?: number } {
  if (!b?.Ls) return {};
  b.i++;
  return { L: b.Ls[b.i], W: b.Ws[b.i] };
}

/** 箱に入る・出るの動きの長さ [ms]。速さ 1 倍で約 0.49 秒。動きを減らす設定では 0 */
export const trDur = (speed: number, reduced: boolean): number =>
  reduced ? 0 : Math.round(Math.min(680, Math.max(200, 130 + speed * 0.68)));

/**
 * 箱の合図を置く時間帯を、曲の音の前後のすきま（wins、[始まり, 終わり] [ms]）から選ぶ。n は合図の音の数、want は鳴らしたい時刻、
 * now は今、sp0 は音の間隔。収まらなければ音を縮め（0.55 倍まで）、それでも無理なら 1 音にして次のすきまへ送る。置けなければ null
 */
export function placeCue(
  n: number,
  want: number,
  now: number,
  wins: readonly (readonly [number, number])[],
  sp0: number,
): { start: number; sp: number; len: number; k: number } | null {
  for (const [lo0, hi0] of wins) {
    const lo = Math.max(lo0, now);
    for (const k of n > 1 ? [n, 1] : [1]) {
      const len0 = sp0 * 1.3 + 30;
      const tot0 = (k - 1) * sp0 + len0;
      const avail = hi0 - lo;
      let sp = sp0,
        len = len0;
      if (tot0 > avail) {
        const z = avail / tot0;
        if (z < 0.55) continue;
        sp *= z;
        len *= z;
      }
      const tot = (k - 1) * sp + len;
      const start = Math.max(lo, Math.min(hi0 - tot, want));
      return { start, sp, len, k };
    }
  }
  return null;
}
