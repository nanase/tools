/** バスの図の中身（DOM に依存しない）: 機器の並び・状態・スイッチの開き・届いたビット。絵は scene.ts が描く */
import { hex } from '@lib/bus/format';
import { bin, DEVS, devState, type Frame, idxAt, type Role, type Sim, SLAVE0 } from './bus';
import type { IconId } from './icons';
import type { BitCell } from './parts';

export interface DevView {
  i: number;
  icon: IconId;
  /** 図柄の中に書く番号（2 台目のマスタ） */
  no: string;
  label: string;
  name: string;
  master: boolean;
  role: NonNullable<Role>;
  /** 通信している機器（宛先のスレーブと、送っているマスタ） */
  hot: boolean;
  /** 宛先でない・調停に負けた */
  off: boolean;
  skip: boolean;
  badge: { icon: 'ok' | 'hold' | 'lost'; bad: boolean } | null;
  /** 線を Low へ下げているか */
  sda: boolean;
  scl: boolean;
  /** スイッチの開き（0 閉じている〜1 開いている） */
  oSda: number;
  oScl: number;
  bits: BitCell[];
}
export interface BusView {
  vdd: number;
  rp: number;
  vSda: number;
  vScl: number;
  devs: DevView[];
}

/** 今の区切りまでに受け取ったビット */
function heard(s: Sim, pt: number, addrOnly: boolean): { bits: number[]; addr: boolean } {
  let f: Frame | null = null;
  for (const x of s.frames) {
    if (x.t0 > pt) break;
    if (x.k === 'addr' || (!addrOnly && (x.k === 'data' || x.k === 'junk'))) f = x;
    if (x.k === 'S' || x.k === 'Sr') f = null;
  }
  return { bits: (f?.bits ?? []).filter((b) => b.t <= pt).map((b) => b.v), addr: f?.k === 'addr' };
}

/** スイッチが動く時間（クロックに対する割合）。閉じている間は必ず 0 */
const SWING = 0.07;
function opening(s: Sim, d: ArrayLike<number>, dev: number, i: number): number {
  const n = Math.max(1, Math.round((SWING * s.T) / s.dt)),
    on = (k: number) => k >= 0 && k < s.len && ((d[k] >> dev) & 1) === 1;
  for (let k = 0; k < n; k++)
    if (on(i - k) || on(i + k)) {
      const u = k / n;
      return u * u * (3 - 2 * u);
    }
  return 1;
}

export function busView(s: Sim, pt: number): BusView {
  const i = idxAt(s, pt),
    { vdd, multi } = s.c,
    hd = heard(s, pt, false),
    ha = heard(s, pt, true);
  const dev = (di: number, icon: IconId, label: string, name: string, a?: number): DevView => {
    const st = devState(s, di, pt),
      master = di < SLAVE0,
      mine = a === undefined ? '' : bin(a, 7),
      got = !master && st === 'skip' ? ha.bits : hd.bits,
      cmp = !master && (hd.addr || st === 'skip'),
      idle = !master && st === 'idle' && !hd.bits.length;
    return {
      i: di,
      icon,
      no: di === 1 ? '2' : '',
      label,
      name,
      master,
      role: di === 1 ? 'm2' : master ? 'm' : 's',
      hot: st === 'match' || st === 'hold' || (master && st === 'busy'),
      off: st === 'skip' || st === 'lost',
      skip: st === 'skip',
      badge:
        st === 'match'
          ? { icon: 'ok', bad: false }
          : st === 'hold'
            ? { icon: 'hold', bad: false }
            : st === 'lost'
              ? { icon: 'lost', bad: true }
              : st === 'done'
                ? s.res === 'ok' || di === 1
                  ? { icon: 'ok', bad: false }
                  : { icon: 'lost', bad: true }
                : null,
      sda: ((s.dSda[i] >> di) & 1) === 1,
      scl: ((s.dScl[i] >> di) & 1) === 1,
      oSda: opening(s, s.dSda, di, i),
      oScl: opening(s, s.dScl, di, i),
      bits: Array.from({ length: 8 }, (_, b): BitCell => {
        const own = b < 7 ? (mine[b] ?? '') : '';
        if (b < got.length) return { t: String(got[b]), k: cmp && b < 7 && String(got[b]) !== own ? 'bad' : 'got' };
        return own && (cmp || idle) ? { t: own, k: 'own' } : { t: '', k: '' };
      }),
    };
  };
  const devs = [dev(0, 'm', `→${hex(s.c.addr)}`, multi ? 'マスタ 1' : 'マスタ')];
  if (multi) devs.push(dev(1, 'm', `→${hex(s.masters[1]?.addr ?? 0)}`, 'マスタ 2'));
  DEVS.forEach((d, j) => {
    devs.push(dev(SLAVE0 + j, d.k, hex(d.a), d.name, d.a));
  });
  return { vdd, rp: s.c.rp, vSda: s.vSda[i] ?? vdd, vScl: s.vScl[i] ?? vdd, devs };
}
