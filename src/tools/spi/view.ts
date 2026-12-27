/** バスの図の内容（DOM に依存しない）: 並び順・線の値・マス・送っているビット。図の描き方には触れない */
import { hex } from '@lib/bus/format';
import {
  type Bit,
  type Change,
  DEVS,
  type DevSim,
  LEDS,
  type Level,
  type Mode,
  modeFits,
  type Sim,
  type Snap,
  sampledSince,
  stateAt,
  valAt,
} from './bus';
import type { IconId } from './icons';
import { bad } from './paint';

/** 絵の文字の書体と、テーマの明るさ */
export interface Theme {
  dark: boolean;
  sans: string;
  mono: string;
}
/** マスの色の種類: m マスタが送った・s スレーブが送った・no 誰のでもない・bad 不定か誤り */
export interface CellView {
  t: string;
  k: 'm' | 's' | 'no' | 'bad';
  one: boolean;
}
export interface DevView {
  i: number;
  icon: IconId;
  name: string;
  mode: Mode;
  /** マスタのモードと合わない */
  modeBad: boolean;
  master: boolean;
  /** 通信している機器 */
  on: boolean;
  /** 出口が線につながっている */
  out: boolean;
  cells: CellView[];
  /** マスの列が右へずれている量（マスの数。読み取りの直後に 1 から 0 へ） */
  off: number;
  /** 0 番のマスが線の上へ出ていて、元の位置が空いている */
  sent: boolean;
  /** デイジーチェーンの LED の点灯。LED でなければ null */
  leds: boolean[] | null;
  /** マスタが受け取ったバイト */
  got: { t: string; bad: boolean }[];
}
export type LineId = 'sck' | 'mosi' | 'miso' | 'cs';
export interface LineView {
  id: LineId;
  name: string;
  v: Level;
}
/** src の出口から dst の入口へ進むビット。u は道のりの割合 */
export interface FlowView {
  src: number;
  dst: number;
  u: number;
  cell: CellView;
}
export interface BusView {
  chain: boolean;
  lines: LineView[];
  /** 番号の順（0 がマスタ） */
  devs: DevView[];
  /** 出口から入口へつながる組。lane は通る線（デイジーチェーンの機器の間は -1） */
  links: { src: number; dst: number; lane: number; v: Level }[];
  flows: FlowView[];
}

const ease = (u: number) => {
  const x = Math.max(0, Math.min(1, u));
  return x * x * (3 - 2 * x);
};
/** ビットが線を進む時間と、レジスタが 1 マスずれる時間（どちらも半周期に対する割合） */
const TRAVEL = 0.85,
  SLIDE = 0.7;
const cellOf = (b: Bit): CellView => ({
  t: b.why ? '?' : String(b.v),
  k: bad(b) ? 'bad' : b.src < 0 ? 'no' : b.src === 0 ? 'm' : 's',
  one: b.v === 1,
});
/** 0 番のマスが線の上へ出たか。出力の遅れの間は、まだ元のマスにある */
const isSent = (st: Snap, line: Change) => !!st.o && st.o === st.reg[0] && st.kind !== 'sample' && line.b === st.o;
/** src が線へ出したビットを、dst が読み取ったか。届く前の読み取りは、1 つ前のビットを読んでいる */
export const taken = (s: Sim, src: number, dst: number, pt: number): boolean =>
  sampledSince(s.devs[dst], valAt(s.out[src], pt).t + (src && dst ? 0 : s.d), pt);
/**
 * レジスタのマスと、読み取りの直後のずれ。8 ビット目を読むと機器は次のバイトを積むので、
 * ずれ終わるまでは受け取った 8 ビットを見せる
 */
function shown(s: Sim, dv: DevSim, st: Snap, pt: number): { reg: Bit[]; off: number } {
  if (st.kind !== 'sample') return { reg: st.reg, off: 0 };
  const u = (pt - st.t) / (SLIDE * s.h);
  return { reg: (u < 1 && st.cnt % 8 === 0 && dv.gotBits[st.cnt / 8 - 1]) || st.reg, off: 1 - ease(u) };
}

export function busView(s: Sim, pt: number): BusView {
  const { chain } = s,
    info = chain ? LEDS : DEVS;
  const devs = s.devs.map((dv, i): DevView => {
    const st = stateAt(dv, pt),
      master = i === 0,
      on = master || s.sel.includes(i - 1),
      lit = pt >= s.tUp ? (dv.got.at(-1) ?? 0) : 0,
      { reg, off } = shown(s, dv, st, pt);
    return {
      i,
      icon: master ? 'm' : info[i - 1].k,
      name: master ? 'マスタ' : info[i - 1].name,
      mode: dv.mode,
      modeBad: !master && !modeFits(dv.mode, s.c.mode),
      master,
      on,
      out: master || (on && !!st.o),
      cells: reg.map(cellOf),
      off,
      sent: on && isSent(st, valAt(s.out[i], pt)),
      leds: chain && !master ? Array.from({ length: 8 }, (_, j) => ((lit >> (7 - j)) & 1) === 1) : null,
      got: master
        ? dv.got.slice(0, Math.floor(st.cnt / 8)).map((v, n) => ({ t: hex(v), bad: dv.gotBits[n].some(bad) }))
        : [],
    };
  });
  const lines: LineView[] = [
    { id: 'sck', name: 'SCK', v: valAt(s.lines.sck, pt).v },
    { id: 'mosi', name: 'MOSI', v: valAt(s.lines.mosi, pt).v },
    { id: 'miso', name: 'MISO', v: valAt(s.lines.miso, pt).v },
    ...(chain ? [0] : [0, 1, 2]).map(
      (k): LineView => ({ id: 'cs', name: chain ? 'CS' : `CS${k + 1}`, v: valAt(s.lines.cs[k], pt).v }),
    ),
  ];
  const v = (i: number) => valAt(s.out[i], pt).v,
    links = chain
      ? [
          { src: 0, dst: 1, lane: 1, v: lines[1].v },
          { src: 1, dst: 2, lane: -1, v: v(1) },
          { src: 2, dst: 3, lane: -1, v: v(2) },
          { src: 3, dst: 0, lane: 2, v: lines[2].v },
        ]
      : s.sel.flatMap((k) => [
          { src: 0, dst: k + 1, lane: 1, v: lines[1].v },
          { src: k + 1, dst: 0, lane: 2, v: lines[2].v },
        ]);
  const flows = links.flatMap(({ src, dst }): FlowView[] => {
    const e = valAt(s.out[src], pt);
    if (!e.b || e.v === 'z' || e.b.idle || e.t < s.tCs || taken(s, src, dst, pt)) return [];
    /* CS が上がると送り終わりで、ビットは出口のマスへ戻る。線の値は出力の遅れの分だけ残る */
    if (stateAt(s.devs[src], pt).kind === 'up') return [];
    return [{ src, dst, u: ease((pt - e.t) / (TRAVEL * s.h)), cell: cellOf(e.b) }];
  });
  /* 2 台の違うビットがマスタの入口で重なったら、値は決まらない */
  if (lines[2].v === 'x' && flows.filter((f) => !f.dst).every((f) => f.u === 1))
    for (const f of flows) if (!f.dst) f.cell = { t: '?', k: 'bad', one: false };
  return { chain, lines, devs, links, flows };
}
