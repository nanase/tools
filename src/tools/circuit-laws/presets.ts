/** 「回路」のメニューで選ぶ回路 */
import { type Kind, node, type Part } from './net';

export interface Preset {
  readonly v: string;
  readonly name: string;
  readonly note: string;
  readonly parts: readonly Part[];
}
type Def = readonly [id: string, k: Kind, c0: number, r0: number, c1: number, r1: number, v?: number];
const make = (...defs: readonly Def[]): Part[] =>
  defs.map(([id, k, c0, r0, c1, r1, v = 0]) => ({ id, k, a: node(c0, r0), b: node(c1, r1), v }));

export const PRESETS: readonly Preset[] = [
  {
    v: 'one',
    name: '抵抗器 1 本',
    note: '分岐のない閉回路',
    parts: make(
      ['E1', 'bat', 0, 1, 0, 0, 6],
      ['w1', 'wire', 0, 0, 1, 0],
      ['R1', 'res', 1, 0, 1, 1, 2],
      ['w2', 'wire', 1, 1, 0, 1],
    ),
  },
  {
    v: 'series',
    name: '直列',
    note: '抵抗器 2 本を 1 列につなぐ',
    parts: make(
      ['E1', 'bat', 0, 1, 0, 0, 6],
      ['R1', 'res', 0, 0, 1, 0, 1],
      ['R2', 'res', 1, 0, 1, 1, 2],
      ['w2', 'wire', 1, 1, 0, 1],
    ),
  },
  {
    v: 'par',
    name: '並列',
    note: '抵抗器 2 本を並べてつなぐ',
    parts: make(
      ['E1', 'bat', 0, 1, 0, 0, 6],
      ['w1', 'wire', 0, 0, 1, 0],
      ['R1', 'res', 1, 0, 1, 1, 3],
      ['w2', 'wire', 1, 0, 2, 0],
      ['R2', 'res', 2, 0, 2, 1, 2],
      ['w3', 'wire', 2, 1, 1, 1],
      ['w4', 'wire', 1, 1, 0, 1],
    ),
  },
  {
    v: 'mix',
    name: '直列と並列',
    note: '途中で 2 本に分岐する',
    parts: make(
      ['E1', 'bat', 0, 1, 0, 0, 6],
      ['R1', 'res', 0, 0, 1, 0, 1],
      ['R2', 'res', 1, 0, 1, 1, 3],
      ['w2', 'wire', 1, 0, 2, 0],
      ['R3', 'res', 2, 0, 2, 1, 1.5],
      ['w3', 'wire', 2, 1, 1, 1],
      ['w4', 'wire', 1, 1, 0, 1],
    ),
  },
  {
    v: 'two',
    name: '電池が 2 か所',
    note: '一方の電圧を下げると電流の向きが変わる',
    parts: make(
      ['E1', 'bat', 0, 1, 0, 0, 6],
      ['R1', 'res', 0, 0, 1, 0, 1],
      ['R2', 'res', 1, 0, 1, 1, 1],
      ['R3', 'res', 2, 0, 1, 0, 1],
      ['E2', 'bat', 2, 1, 2, 0, 4.5],
      ['w3', 'wire', 2, 1, 1, 1],
      ['w4', 'wire', 1, 1, 0, 1],
    ),
  },
  {
    v: 'bridge',
    name: 'ブリッジ',
    note: 'つり合うと中央の電流が 0 になる',
    parts: make(
      ['E1', 'bat', 0, 1, 0, 0, 6],
      ['w0', 'wire', 0, 2, 0, 1],
      ['w1', 'wire', 0, 0, 1, 0],
      ['w2', 'wire', 1, 0, 2, 0],
      ['R1', 'res', 1, 0, 1, 1, 1],
      ['R2', 'res', 2, 0, 2, 1, 2],
      ['R5', 'res', 1, 1, 2, 1, 2],
      ['R3', 'res', 1, 1, 1, 2, 2],
      ['R4', 'res', 2, 1, 2, 2, 1],
      ['w3', 'wire', 2, 2, 1, 2],
      ['w4', 'wire', 1, 2, 0, 2],
    ),
  },
];
