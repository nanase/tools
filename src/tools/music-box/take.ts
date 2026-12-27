/** MIDI の曲の一部を、23 本の歯と円筒 1 周に収める計算。DOM に触れない */
import { type FNote, fold } from '@lib/music/midi-file';
import type { Smf } from '@lib/music/smf';
import { TempoMap } from '@lib/music/tempo';
import { COUNT, GAP, HIGH, type Line, LOW, NEED, type Pin, PLAIN, REV_MAX, REV_MIN, type Work } from './work';

/** 円筒に打つ音。top はその時刻の最も高い音（旋律とみなす） */
interface Hit {
  u: number;
  top: boolean;
}
/** 旋律の音の重み。歯の割り当てで、伴奏の連打より優先する */
const LEAD = 4;
/** 時刻順の音を、c 本の歯に順に割り付ける。戻り値は歯の番号（−1 は間が短くて打てない） */
function share(hs: readonly Hit[], c: number): number[] {
  const last = new Array<number>(c).fill(-1),
    by = new Array<number>(c).fill(-1),
    out: number[] = [];
  hs.forEach((h, n) => {
    let j = -1;
    for (let i = 0; i < c; i++) if (h.u - last[i] >= NEED && (j < 0 || last[i] < last[j])) j = i;
    if (j < 0 && h.top) {
      /* 旋律の音は、直前の伴奏の音を抜いて打つ */
      j = by.findIndex(
        (m, i) => m >= 0 && !hs[m].top && !out.some((o, q) => o === i && q !== m && h.u - hs[q].u < NEED),
      );
      if (j >= 0) out[by[j]] = -1;
    }
    out.push(j);
    if (j >= 0) {
      last[j] = h.u;
      by[j] = n;
    }
  });
  return out;
}
const worth = (hs: readonly Hit[], c: number): number =>
  share(hs, c).reduce((s, j, i) => s + (j < 0 ? 0 : hs[i].top ? LEAD : 1), 0);

export interface Taken {
  work: Work;
  /** 範囲の中の音（重なりを除く）・音域の外でオクターブを変えた音・歯が足りずに省いた音・間が短くて省いた音 */
  all: number;
  folded: number;
  noTooth: number;
  tooClose: number;
  /** 元の速さに対する、円筒の速さ */
  speed: number;
}
/** 小節 from（0 から）の先頭から n 小節の終わりまでの秒 */
export function seconds(smf: Smf, from: number, n: number): number {
  const tm = new TempoMap(smf.tempo);
  return ((tm.tau(barAt(smf, from + n)) - tm.tau(barAt(smf, from))) * 60) / smf.bpm;
}
export const barAt = (smf: Smf, i: number): number =>
  i < smf.starts.length ? smf.starts[i] : Math.max(smf.end, (smf.starts.at(-1) ?? 0) + 1);
/** from から、1 周 sec 秒に収まる小節の数（少なくとも 1） */
export function barsIn(smf: Smf, from: number, sec: number): number {
  let n = 1;
  while (from + n < smf.starts.length && seconds(smf, from, n + 1) <= sec * (1 - GAP)) n++;
  return n;
}
/** 小節の拍子から、拍の線を引く間隔 [4 分音符]。8 分の 6 などは付点 4 分、8 分の 3 や 7 は 8 分 */
function beatOf(smf: Smf, t: number): number {
  const s = smf.sig.filter((x) => x[0] <= t + 1e-6).at(-1);
  if (!s || s[2] <= 4) return 1;
  return s[1] > 3 && s[1] % 3 === 0 ? 12 / s[2] : 4 / s[2];
}
/** 範囲の中の音に、旋律（同じ時刻の最も高い音）のフラグを付ける */
function pickNotes(
  smf: Smf,
  notes: readonly FNote[],
  from: number,
  n: number,
): { t: number; n: number; top: boolean }[] {
  const a = barAt(smf, from),
    b = barAt(smf, from + n),
    high = new Map<number, number>(),
    key = (t: number): number => Math.round(t * 48),
    ns = notes.filter((x) => x.t >= a - 1e-6 && x.t < b - 1e-6);
  for (const x of ns) high.set(key(x.t), Math.max(high.get(key(x.t)) ?? 0, x.n));
  return ns.map((x) => ({ t: x.t, n: x.n, top: high.get(key(x.t)) === x.n }));
}
/** 全体を移す幅 [半音]。音域から外れる音が少なく、旋律が折れない幅を選ぶ */
export function shiftFor(smf: Smf, notes: readonly FNote[], from: number, n: number): number {
  const ns = pickNotes(smf, notes, from, n);
  let best = 0,
    cost = Number.POSITIVE_INFINITY;
  for (const sh of [0, 12, -12, 24, -24, 36, -36, 48, -48]) {
    const c = ns.reduce((s, x) => s + (x.n + sh >= LOW && x.n + sh <= HIGH ? 0 : x.top ? LEAD : 1), 0);
    if (c < cost) {
      best = sh;
      cost = c;
    }
  }
  return best;
}
/** 選んだ範囲の音を、23 本の歯と 1 周の円筒に収める。旋律を優先し、鳴らせる音が多くなるように歯の音を決める */
export function take(smf: Smf, notes: readonly FNote[], shift: number, from: number, n: number): Taken {
  const tm = new TempoMap(smf.tempo),
    a = barAt(smf, from),
    b = barAt(smf, from + n),
    ta = tm.tau(a),
    len = tm.tau(b) - ta || 1,
    at = (t: number): number => GAP / 2 + ((1 - GAP) * (tm.tau(t) - ta)) / len,
    by = new Map<number, Hit[]>();
  let folded = 0;
  for (const x of pickNotes(smf, notes, from, n)) {
    const k = fold(x.n + shift, LOW, HIGH);
    if (k !== x.n + shift) folded++;
    by.set(k, [...(by.get(k) ?? []), { u: at(x.t), top: x.top }]);
  }
  let all = 0;
  for (const [k, hs] of by) {
    hs.sort((p, q) => p.u - q.u);
    const one: Hit[] = [];
    for (const h of hs) {
      const l = one.at(-1);
      if (l && h.u - l.u <= 1e-4) l.top ||= h.top;
      else one.push(h);
    }
    by.set(k, one);
    all += one.length;
  }
  const have = new Map<number, number>();
  for (let i = 0; i < COUNT; i++) {
    let best = -1,
      gain = 0;
    for (const [k, hs] of by) {
      const c = have.get(k) ?? 0,
        g = worth(hs, c + 1) - worth(hs, c);
      if (g > gain) {
        best = k;
        gain = g;
      }
    }
    if (best < 0) break;
    have.set(best, (have.get(best) ?? 0) + 1);
  }
  /* 余った歯は、後から打ち足せるように、使っていない音にする */
  for (const k of PLAIN) if ([...have.values()].reduce((s, c) => s + c, 0) < COUNT && !have.has(k)) have.set(k, 1);
  for (let k = LOW; [...have.values()].reduce((s, c) => s + c, 0) < COUNT; k++) have.set(k, (have.get(k) ?? 0) + 1);
  const teeth: number[] = [],
    pins: Pin[] = [];
  let noTooth = 0,
    tooClose = 0;
  for (const k of [...have.keys()].sort((p, q) => p - q)) {
    const c = have.get(k) ?? 0,
      k0 = teeth.length,
      hs = by.get(k) ?? [];
    for (let i = 0; i < c; i++) teeth.push(k);
    share(hs, c).forEach((j, i) => {
      if (j < 0) tooClose++;
      else pins.push({ k: k0 + j, u: hs[i].u });
    });
  }
  /* 歯のない音は、オクターブ違いの歯が空いていればそこへ打つ */
  for (const [k, hs] of by) {
    if (have.has(k)) continue;
    for (const { u } of hs) {
      const j = teeth.findIndex(
        (t, i) => (t - k) % 12 === 0 && !pins.some((p) => p.k === i && Math.abs(p.u - u) < NEED),
      );
      if (j < 0) noTooth++;
      else pins.push({ k: j, u });
    }
  }
  const grid: Line[] = [];
  let div = 2;
  smf.starts.forEach((s, i) => {
    const e = barAt(smf, i + 1),
      beat = beatOf(smf, s);
    if (i === from) div = beat === 1.5 || beat === 0.75 ? 3 : 2;
    for (let t = s; t < e - 1e-6; t += beat)
      if (t >= a - 1e-6 && t < b - 1e-6) grid.push({ u: at(t), bar: t === s ? i + 1 : 0 });
  });
  grid.push({ u: at(b), bar: 0 });
  const sec = (len * 60) / smf.bpm / (1 - GAP),
    rev = Math.min(REV_MAX, Math.max(REV_MIN, Math.round(sec)));
  return {
    work: { teeth, pins: pins.sort((p, q) => p.u - q.u), grid, rev, div },
    all,
    folded,
    speed: sec / rev,
    noTooth,
    tooClose,
  };
}
