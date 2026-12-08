/**
 * 音の出力を固定するテストで使う楽器の準備（Engine のテストとワークレットのテストで同じものを使う）
 */
import { BODY_TYPES, makeBody } from '../../src/lib/acoustics/guitar/body';
import type { PluckMsg } from '../../src/lib/acoustics/guitar/engine';
import { type Guitar, modesOf, type Partner, pluckOf, symOf, tuneCoupled } from '../../src/lib/acoustics/guitar/model';
import { setOf, stringPhys, tensionFor, tuningOf } from '../../src/lib/acoustics/guitar/strings';
import type { StrikeMsg } from '../../src/lib/acoustics/piano/model';
import { makePiano, type Piano, strikeKey } from '../../src/lib/acoustics/piano/model';
import { pianoTypeOf } from '../../src/lib/acoustics/piano/strings';
import { noteHz as guitarHz } from '../../src/lib/music/note';
import type { PipeMsg, WindDesc } from '../../src/tools/organ/engine';
import { divOf, OPT0, pipesOf, stopOf } from '../../src/tools/organ/stops';

/** 128 標本ずつ render する。at(i) は各ブロックの前に呼ぶ（i はブロックの最初の標本） */
export function blocks(n: number, render: (i: number, len: number) => void, at?: (i: number) => void): void {
  for (let i = 0; i < n; i += 128) {
    at?.(i);
    render(i, Math.min(128, n - i));
  }
}

/* ---------- ピアノ ---------- */

/** コンサートグランド（ユニゾン 3 本） */
export const piano = (fs: number): Piano => {
  const t = pianoTypeOf('concert');
  return makePiano(
    { type: t, board: { wood: 'spruce', area: t.area, h: 9e-3, f1: t.f1 }, a4: 440, stretch: true, unison: 3, hard: 1 },
    fs,
  );
};

/** 鍵 key を速さ v [m/s] で打つ。held はダンパーの上がっている鍵 */
export const pianoStrike = (P: Piano, key: number, v: number, held: ReadonlySet<number>, fs: number): StrikeMsg =>
  strikeKey(P, { key, v, soft: false, free: (k) => held.has(k), thump: 1 }, fs).msg;

/* ---------- ギター ---------- */

/** 標準の調弦のクラシックギター */
export const guitar: Guitar = (() => {
  const set = setOf('nylon'),
    notes = tuningOf('std').notes,
    t = BODY_TYPES.find((b) => b.v === 'classical');
  if (!t) throw new Error('classical');
  const g: Guitar = {
    L: set.L,
    frets: set.frets,
    str: set.strings.map((s, i) => {
      const p = stringPhys(s);
      return { ...p, T: tensionFor(p, set.L, guitarHz(notes[i])) };
    }),
    body: makeBody({ type: 'classical', wood: 'spruce', h: t.h, V: t.V, dh: t.dh }),
  };
  g.str = g.str.map((p, i) => ({ ...p, T: tuneCoupled(g, i, guitarHz(notes[i])) }));
  return g;
})();

const SP = { pos: 0.14, amp: 1.2e-3, width: 12e-3, soft: 7.5e-3, angle: Math.PI / 4 },
  f64 = (a: number[]) => Float64Array.from(a);

/**
 * 弦 si を fret で弾く（client.ts の msgOf と同じ形）。frets は弦ごとの押さえ方（共鳴の相手。null は鳴らさない弦）。
 * 相手があるときはビブラートも掛ける
 */
export function guitarPluck(si: number, fret: number, frets: readonly (number | null)[], fs: number): PluckMsg {
  const g = guitar,
    m = modesOf(g, si, fret, fs),
    pl = pluckOf(g, si, m, SP),
    ps: Partner[] = frets.flatMap((f, j) => (j === si || f === null ? [] : [{ si: j, m: modesOf(g, j, f, fs) }]));
  if (!ps.length) return { si, N: m.N, w: m.w, s: m.s, f: pl.f };
  const { main, sym } = symOf(g, si, pl, ps);
  return {
    si,
    N: 0,
    w: f64(main.w),
    s: f64(main.s),
    f: f64(main.fr),
    fi: f64(main.fi),
    pol: Uint8Array.from(main.pol),
    vib: { t0: 0.2, t1: 0.7, hz: 5.5, cent: 20, up: false },
    sym: [...sym].map(([j, o]) => ({
      si: j,
      w: f64(o.w),
      s: f64(o.s),
      f: f64(o.fr),
      fi: f64(o.fi),
      pol: Uint8Array.from(o.pol),
      pan: 0.1 * j - 0.25,
    })),
  };
}

/* ---------- オルガン ---------- */

/** トレモラントと風圧の揺れを入れた風 */
export const ORGAN_WIND: WindDesc = {
  p0: { I: 800, II: 720, P: 920 },
  tremHz: 5.5,
  tremDepth: 0.2,
  sag: 0.3,
  tau: 0.06,
};

/** ストップ id の鍵 k の管（混合ストップは列の数だけ） */
export const organPipes = (id: string, k: number): PipeMsg[] => {
  const s = stopOf(id);
  return pipesOf(s, k, OPT0).map((p, r) => ({
    id: `${id}:${k}:${r}`,
    chest: divOf(s.div).chest,
    kind: p.kind,
    spec: p.spec,
    pan: 0.3 * r - 0.2,
  }));
};

/** フルー・リード・混合ストップ・ペダルの管 */
export const organChord = (): PipeMsg[] => [
  ...organPipes('p8', 60),
  ...organPipes('tr8', 64),
  ...organPipes('mix', 67),
  ...organPipes('sb16', 36),
];
