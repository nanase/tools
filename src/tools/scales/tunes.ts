/** 旋律。どの音階でも同じ動きになるよう、5 音の音階と 7 音の音階に分けて「下から何番目か」で書く。[番号, 拍] */
import type { Scale } from './scales';

type Line = readonly (readonly [number, number])[];
export interface Tune {
  id: string;
  name: string;
  bpm: number;
  five: Line;
  seven: Line;
}
const even = (a: readonly number[], last = 2): Line => a.map((n, i) => [n, i === a.length - 1 ? last : 1] as const);
const star5 = [...even([0, 0, 3, 3, 4, 4, 3]), ...even([2, 2, 1, 1, 2, 1, 0])];
const star7 = [...even([0, 0, 4, 4, 5, 5, 4]), ...even([3, 3, 2, 2, 1, 1, 0])];
const joy = (a: readonly number[], b: readonly number[]): Line => [
  ...a.map((n) => [n, 1] as const),
  [b[0], 1.5],
  [b[1], 0.5],
  [b[2], 2],
];
export const TUNES: readonly Tune[] = [
  {
    id: 'star',
    name: 'きらきら星',
    bpm: 118,
    five: [...star5, ...even([4, 4, 3, 3, 2, 2, 1]), ...even([4, 4, 3, 3, 2, 2, 1]), ...star5],
    seven: [...star7, ...even([4, 4, 3, 3, 2, 2, 1]), ...even([4, 4, 3, 3, 2, 2, 1]), ...star7],
  },
  {
    id: 'joy',
    name: '喜びの歌',
    bpm: 126,
    five: [
      ...joy([2, 2, 3, 4, 4, 3, 2, 1, 0, 0, 1, 2], [2, 1, 1]),
      ...joy([2, 2, 3, 4, 4, 3, 2, 1, 0, 0, 1, 2], [1, 0, 0]),
    ],
    seven: [
      ...joy([2, 2, 3, 4, 4, 3, 2, 1, 0, 0, 1, 2], [2, 1, 1]),
      ...joy([2, 2, 3, 4, 4, 3, 2, 1, 0, 0, 1, 2], [1, 0, 0]),
    ],
  },
  {
    id: 'slow',
    name: 'ゆっくりした旋律（自作）',
    bpm: 76,
    five: [
      [3, 2],
      [4, 1],
      [3, 1],
      [2, 1],
      [1, 1],
      [2, 2],
      [3, 1],
      [2, 0.5],
      [1, 0.5],
      [2, 1],
      [1, 1],
      [0, 3],
      [1, 0.5],
      [2, 0.5],
      [3, 2],
      [4, 1],
      [5, 3],
      [4, 1],
      [3, 1],
      [4, 0.5],
      [3, 0.5],
      [2, 1],
      [1, 1],
      [0, 4],
    ],
    seven: [
      [4, 2],
      [5, 1],
      [4, 1],
      [3, 1],
      [2, 1],
      [3, 2],
      [4, 1],
      [3, 0.5],
      [2, 0.5],
      [1, 1],
      [2, 1],
      [0, 3],
      [2, 0.5],
      [3, 0.5],
      [4, 2],
      [5, 0.5],
      [6, 0.5],
      [7, 3],
      [6, 1],
      [5, 1],
      [4, 1],
      [3, 0.5],
      [2, 0.5],
      [1, 1],
      [0, 4],
    ],
  },
  { id: 'run', name: '上りと下り', bpm: 132, five: [], seven: [] },
];
export interface Ev {
  /** 始まりと長さ [拍] */
  b: number;
  d: number;
  /** 音階の何番目か（上の音は c.length） */
  i: number;
  /** 下りの高さを使う */
  down: boolean;
}
export function events(t: Tune, s: Scale): Ev[] {
  const n = s.c.length;
  let line: Line;
  if (t.id === 'run') {
    const all = Array.from({ length: n + 1 }, (_, i) => i),
      up = all.filter((i) => !s.skip?.includes(i));
    line = [
      ...up.map((i) => [i, i === n ? 2 : 1] as const),
      ...all
        .slice(0, -1)
        .reverse()
        .map((i) => [i, i ? 1 : 3] as const),
    ];
  } else if (n === 7 && !s.pick) line = t.seven;
  else {
    const p = s.pick ?? s.c.map((_, i) => i);
    line = t.five.map(([k, d]) => [k === 5 ? n : p[k], d] as const);
  }
  let b = 0;
  return line.map(([i, d], k) => {
    const next = line.slice(k + 1).find((q) => q[0] !== i),
      e = { b, d, i, down: !next || next[0] < i };
    b += d;
    return e;
  });
}
export const centsOf = (s: Scale, e: { i: number; down: boolean }): number =>
  e.i >= s.c.length ? s.oct : ((e.down ? s.down?.[e.i] : undefined) ?? s.c[e.i]);
