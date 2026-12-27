/**
 * cpu の計算の固定。model（命令の符号化・解読・ラベル・プログラム 6 本の実行・出力の列）。
 * fig・params・how・sound は別の固定か描画・音で、対象外
 */
import {
  b4,
  bits,
  chip,
  DEF_PROG,
  dec,
  enc,
  HLT,
  makeCpu,
  OPS,
  type OpKey,
  outputs,
  PROG,
  PROGS,
  romOf,
  snap,
  step,
  USES_N,
  USES_R,
} from '../../../src/tools/cpu/model';
import type { Scenes } from '../support';

const scenes: Scenes = {};

scenes['model/表'] = () => ({ OPS, USES_R, USES_N, HLT, DEF_PROG, ids: PROGS.map((p) => p.id), PROG: PROG.fib });
scenes['model/enc・dec 全命令'] = () =>
  (OPS.map((o) => o.k) as OpKey[]).flatMap((k) =>
    (['A', 'B'] as const).map((r) => {
      const b = enc(k, r, 9);
      const d = dec(b);
      return { k, r, b, d, chip: chip(d) };
    }),
  );
scenes['model/enc 範囲外の数'] = () => [
  enc('ldi', 'A', 16),
  enc('ldi', 'B', -1),
  enc('jmp', 0, 31),
  enc('hlt', 'B', 0),
];
scenes['model/dec 全バイト'] = () => Array.from({ length: 256 }, (_, b) => dec(b).k + dec(b).R + dec(b).n).join(' ');
scenes['model/bits・b4'] = () => ({
  bits: [0, 1, 5, 15, 16, 255].map((v) => bits(v)),
  bits8: bits(0xa5, 8),
  b4: [0, 3, 9, 15, 20].map(b4),
});
scenes['model/romOf'] = () => Object.fromEntries(PROGS.map((p) => [p.id, romOf(p)]));
scenes['model/step 1 手ずつ'] = () =>
  Object.fromEntries(
    PROGS.map((p) => {
      const m = makeCpu(romOf(p), p.inp),
        rows: unknown[] = [];
      for (let i = 0; i < 12 && !m.halt; i++) {
        const e = step(m);
        rows.push(
          `${e.pc} ${e.d.k} ${e.src}>${e.dst} val ${e.val} taken ${e.taken} next ${e.next} sum ${e.sum} ${JSON.stringify(snap(m))}`,
        );
      }
      return [p.id, { rows, clk: m.clk, halt: m.halt }];
    }),
  );
scenes['model/outputs'] = () =>
  Object.fromEntries(PROGS.map((p) => [p.id, [outputs(romOf(p), p.inp, 8), outputs(romOf(p), p.inp, 300)]]));
scenes['model/outputs 入力を変える'] = () => ({
  add: [0, 1, 7, 13, 15].map((v) => outputs(romOf(PROG.add), v, 20)),
  mul: [0, 1, 3, 4, 8].map((v) => outputs(romOf(PROG.mul), v, 30)),
  timer: [0, 3, 15].map((v) => outputs(romOf(PROG.timer), v, 120)),
  zero: outputs(romOf(PROG.flow), 0, 0),
});
scenes['model/桁上げと条件ジャンプ'] = () => {
  const m = makeCpu([
    enc('ldi', 'A', 12),
    enc('ldi', 'B', 9),
    enc('add', 'A'),
    enc('jnc', 0, 6),
    enc('add', 'B'),
    HLT,
    HLT,
  ]);
  const log: unknown[] = [];
  for (let i = 0; i < 6; i++) log.push({ e: step(m), s: snap(m) });
  return log;
};
scenes['model/makeCpu は ROM を写す'] = () => {
  const rom = [1, 2, 3];
  const m = makeCpu(rom, 4);
  m.rom[0] = 99;
  return { rom, m };
};

export default scenes;
