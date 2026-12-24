/** 読み取りの時間割: 回転の立ち上がり・ヘッドの移動・揺れが収まるまで・回転待ち・読み取りを順に並べる */
import { mod } from '@lib/num/mod';
import { BYTE_MS, DATA, DATA_OFF, RAW, REV, radius, SEC_USED, type Side, sectorStart, toAddress } from './disk-format';

/** ドライブの時間 [ms]: 1 トラックの移動・揺れが収まるまで・回転の立ち上がり */
export const STEP_MS = 3,
  SETTLE_MS = 15,
  START_MS = 480;

export type Kind = 'spin' | 'seek' | 'settle' | 'wait' | 'read';
export const KINDS: readonly { id: Kind; name: string; color: string }[] = [
  { id: 'spin', name: '回転の立ち上がり', color: '#8d969c' },
  { id: 'seek', name: 'ヘッドの移動', color: '#e0751a' },
  { id: 'settle', name: '揺れが収まるまで', color: '#e9b384' },
  { id: 'wait', name: '回転待ち', color: '#4a86d8' },
  { id: 'read', name: '読み取り', color: '#2f9e44' },
];

/** 1 つの動作。from・to はトラック、sector は読むセクタの通し番号（なければ −1） */
export interface Step {
  kind: Kind;
  t0: number;
  t1: number;
  from: number;
  to: number;
  side: Side;
  sector: number;
}
export interface Plan {
  steps: readonly Step[];
  /** 全体の時間 [ms] */
  total: number;
  sum: Readonly<Record<Kind, number>>;
}

/** セクタを順に読む。円板は t = 0 で 1 周の始まりがヘッドの下にあり、300 rpm で回るものとして待ち時間を数える */
export function planOf(sectors: readonly number[]): Plan {
  const steps: Step[] = [],
    sum: Record<Kind, number> = { spin: 0, seek: 0, settle: 0, wait: 0, read: 0 };
  let t = 0,
    track = 0;
  const add = (kind: Kind, ms: number, o: Partial<Step> = {}): void => {
    if (ms <= 1e-9) return;
    steps.push({ kind, t0: t, t1: t + ms, from: track, to: track, side: 0, sector: -1, ...o });
    t += ms;
    sum[kind] += ms;
  };
  add('spin', START_MS);
  for (const n of sectors) {
    const a = toAddress(n),
      { side } = a;
    if (a.track !== track) {
      add('seek', Math.abs(a.track - track) * STEP_MS, { to: a.track, side });
      track = a.track;
      add('settle', SETTLE_MS, { side });
    }
    const gap = mod(sectorStart(a.sector) - t / BYTE_MS, RAW),
      ms = gap > RAW - 0.01 ? 0 : gap * BYTE_MS;
    /* 続けて読むときのセクタの間の隙間（1 周の継ぎ目でも 6 ms に満たない）は、読み取りの続きに数える */
    add(ms < 6 && steps.at(-1)?.kind === 'read' ? 'read' : 'wait', ms, { side, sector: n });
    add('read', SEC_USED * BYTE_MS, { side, sector: n });
  }
  return { steps, total: t, sum };
}

/** 時刻 t の動作の番号 */
export function stepIndex(p: Plan, t: number): number {
  let a = 0,
    b = p.steps.length - 1;
  while (a < b) {
    const m = (a + b) >> 1;
    if (p.steps[m].t1 <= t) a = m + 1;
    else b = m;
  }
  return a;
}
export const stepAt = (p: Plan, t: number): Step => p.steps[stepIndex(p, t)];

/** 時刻 t のヘッドの位置（トラックの番号）。移動の間は 1 トラックごとに、動いては止まる */
export function headTrack(p: Plan, t: number): number {
  const s = stepAt(p, t);
  if (s.kind !== 'seek') return s.from;
  const n = (t - s.t0) / STEP_MS,
    i = Math.floor(n),
    f = Math.min(1, (n - i) * 2.2);
  return s.from + Math.sign(s.to - s.from) * Math.min(Math.abs(s.to - s.from), i + f * f * (3 - 2 * f));
}

/** 時刻 t までに円板が回った量 [周]。立ち上がりの間は、速さが 0 から一定の割合で上がる */
export function turns(p: Plan, t: number): number {
  const up = p.steps[0].t1;
  return t < up ? up / REV - (up * up - t * t) / (2 * up * REV) : t / REV;
}

/** ヘッドの下を通る速さ [mm/ms = m/秒] */
export const speedAt = (track: number, side: Side): number => (2 * Math.PI * radius(track, side)) / REV;

/** ファイルの中身を読む動作か（ファイルの一覧と FAT、セクタの間の隙間を除く） */
export const readsData = (s: Step): boolean =>
  s.kind === 'read' && s.sector >= DATA && s.t1 - s.t0 > (SEC_USED - 4) * BYTE_MS;

/** 「前へ」「次へ」で止まる時刻。data ならファイルの中身の先頭だけ、ほかは動作の変わり目 */
export function stopsOf(p: Plan, data: boolean): number[] {
  if (data) return p.steps.filter(readsData).map((s) => s.t0 + (DATA_OFF + 0.6) * BYTE_MS);
  return p.steps
    .filter((s, i) => {
      const last = p.steps[i - 1];
      return !(s.kind === 'read' && last?.kind === 'read' && last.sector === s.sector);
    })
    .map((s) => (s.t0 ? s.t0 + 0.01 : 0));
}

/** t の後で、ファイルの中身の bytes 番めを読む時刻。今読んでいるなら t のまま */
export function nextData(p: Plan, t: number, bytes: number): number {
  const i = stepIndex(p, t),
    now = p.steps[i],
    head = DATA_OFF * BYTE_MS;
  if (readsData(now) && t - now.t0 > head && now.t1 - t > 20 * BYTE_MS) return t;
  const next = p.steps.find((s, k) => k >= i && readsData(s) && s.t0 + head > t) ?? p.steps.findLast(readsData);
  return next ? next.t0 + (DATA_OFF + bytes) * BYTE_MS : t;
}
