/** 回路のサンプルを組み立てる部品: 入出力・ゲート・分かれ目と、ラッチ・フリップフロップのひとまとまり */

import type { GateType } from '@lib/logic/gate-shape';
import type { Bit, Node, Wire } from './types';

type In = string | Wire;
type Opt = Partial<Pick<Node, 'lb' | 'bus' | 'nm'>>;
const wires = (a: readonly In[]): Wire[] => a.map((v) => (typeof v === 'string' ? { s: v } : v));
export const I = (id: string, x: number, y: number, o: Opt = {}): Node => ({
  id,
  t: 'in',
  x,
  y,
  ins: [],
  lb: id,
  ...o,
});
export const O = (id: string, x: number, y: number, src: In, o: Opt = {}): Node => ({
  id,
  t: 'out',
  x,
  y,
  ins: wires([src]),
  lb: id,
  ...o,
});
export const G = (t: GateType, id: string, x: number, y: number, ins: readonly In[], o: Opt = {}): Node => ({
  id,
  t,
  x,
  y,
  ins: wires(ins),
  lb: id,
  ...o,
});
const J = (id: string, x: number, y: number, src: In): Node => ({ id, t: 'j', x, y, ins: wires([src]), lb: id });

/** ゲート 1 個（NOT は入力 1 本） */
export function basic(t: GateType): Node[] {
  if (t === 'not') return [I('A', 0, 36), G('not', 'g', 100, 36, ['A']), O('Y', 200, 36, 'g')];
  return [I('A', 0, 20), I('B', 0, 52), G(t, 'g', 100, 36, ['A', 'B']), O('Y', 210, 36, 'g')];
}
/** 入力とその反転を縦の線に並べる（デコーダ・比較器など） */
export function rails(names: readonly string[], x0 = 120): Node[] {
  const out: Node[] = [];
  names.forEach((k, i) => {
    const y = 20 + i * 52;
    out.push(I(k, 0, y, { bus: 52 }), G('not', `n${k}`, 64, y + 20, [k], { nm: `¬${k}` }));
    out.push(J(`j${k}`, x0 + i * 28, y, k), J(`jn${k}`, x0 + 14 + i * 28, y + 20, `n${k}`));
  });
  return out;
}
/** NOR の SR ラッチ。上の NOR に top、下の NOR に bottom をつなぐ（上の出力が Q）。ox は横のずらし */
export function norLatch(p: string, ox: number, top: In, bottom: In): Node[] {
  return [
    G('nor', `${p}g1`, ox + 260, 36, [
      top,
      {
        s: `${p}g2`,
        p: [
          [ox + 340, 112],
          [ox + 340, 80],
          [ox + 230, 80],
        ],
        dot: true,
      },
    ]),
    G('nor', `${p}g2`, ox + 260, 112, [
      {
        s: `${p}g1`,
        p: [
          [ox + 330, 36],
          [ox + 330, 64],
          [ox + 240, 64],
        ],
        dot: true,
      },
      bottom,
    ]),
  ];
}
/** D ラッチ（NOR の SR ラッチの前に AND 2 個）。p は id の接頭辞。D は y = 20、E は x = ox + 128 の縦の線で届く */
export function dlatch(p: string, dSrc: string, eSrc: string, ox = 0): Node[] {
  return [
    G('not', `${p}nd`, ox + 70, 20, [dSrc]),
    G('and', `${p}ar`, ox + 150, 28, [`${p}nd`, eSrc]),
    G('and', `${p}as`, ox + 150, 120, [{ s: dSrc, x: ox + 56, dot: true }, eSrc]),
    ...norLatch(p, ox, `${p}ar`, `${p}as`),
  ];
}
/** 立ち上がりで動く D フリップフロップ（D ラッチ 2 段）。D は y = 20、CLK は y = 180 で左から届く。出力は sg1（Q）と sg2 */
export function dffBlock(ox: number, d: string, clk: string): Node[] {
  return [
    G('not', 'nc', ox + 70, 180, [clk], { bus: ox + 128, nm: '¬CLK' }),
    J('jc', ox + 370, 204, {
      s: clk,
      p: [
        [ox + 56, 180],
        [ox + 56, 204],
      ],
      dot: true,
    }),
    ...dlatch('m', d, 'nc', ox),
    G('and', 'sar', ox + 410, 60, [{ s: 'mg2', x: ox + 394 }, 'jc']),
    G('and', 'sas', ox + 410, 140, [{ s: 'mg1', x: ox + 384 }, 'jc']),
    G('nor', 'sg1', ox + 500, 68, [
      'sar',
      {
        s: 'sg2',
        p: [
          [ox + 580, 132],
          [ox + 580, 108],
          [ox + 470, 108],
        ],
        dot: true,
      },
    ]),
    G('nor', 'sg2', ox + 500, 132, [
      {
        s: 'sg1',
        p: [
          [ox + 570, 68],
          [ox + 570, 96],
          [ox + 480, 96],
        ],
        dot: true,
      },
      'sas',
    ]),
  ];
}
export const DFF_INIT: Record<string, Bit> = { mg1: 0, mg2: 1, sg1: 0, sg2: 1, nc: 1, mnd: 1 };
