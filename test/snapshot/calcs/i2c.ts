/**
 * i2c の計算の固定。bus（バスの模擬・電気の値・区切りの解読・機器の状態）と story（今の位置の一言）。
 * 設定を変えた模擬を何通りか動かし、結果・区切り・出来事・波形の要約と、時刻を掃引した一言・機器の状態で固定する。
 * fig・how・icons・params・client は描画なので対象外
 */
import { hex } from '../../../src/lib/bus/format';
import {
  ABSENT,
  bin,
  type Config,
  DEVS,
  devState,
  electrical,
  frameAt,
  idxAt,
  MODES,
  RISE_K,
  roleOf,
  type Sim,
  SLAVE0,
  simulate,
} from '../../../src/tools/i2c/bus';

import { say } from '../../../src/tools/i2c/story';
import type { Scenes } from '../support';

const base: Config = {
  mode: 'sm',
  rp: 4700,
  cb: 100e-12,
  vdd: 3.3,
  op: 'w',
  addr: 0x48,
  data: [0x12, 0x34],
  stretch: false,
  multi: false,
  sync: false,
};
const CASES: Record<string, Partial<Config>> = {
  '標準 書き込み': {},
  '標準 読み出し': { op: 'r' },
  'ファストプラス 読み出し': { mode: 'fp', rp: 1000, cb: 50e-12, op: 'r', addr: 0x68 },
  'EEPROM 読み出し': { op: 'r', addr: 0x50 },
  アドレスなし: { addr: ABSENT },
  'ストレッチ 読み出し': { op: 'r', stretch: true },
  '2 台目のマスタ': { multi: true, addr: 0x50 },
  '2 台目のマスタ 読み出し': { multi: true, op: 'r', addr: 0x68 },
  クロックの同期: { sync: true, multi: true, cb: 300e-12 },
  抵抗が大きすぎる: { rp: 100e3, cb: 400e-12 },
  抵抗が小さすぎる: { rp: 100, mode: 'fm' },
  '電圧 5 V ファスト': { vdd: 5, mode: 'fm', rp: 1500, op: 'r', stretch: true },
};

/** 模擬の結果の要約 */
function digest(s: Sim) {
  return {
    res: s.res,
    got: s.got,
    okData: s.okData,
    period: s.period,
    dur: s.dur,
    len: s.len,
    dt: s.dt,
    T: s.T,
    mem: s.mem,
    masters: s.masters,
    notes: s.notes.map((n) => `${n.kind}@${n.i} ${n.t.toExponential(4)}`),
    frames: s.frames.map(
      (f) =>
        `${f.k} ${f.t0.toExponential(4)}-${f.t1.toExponential(4)} v ${f.v ?? '-'} by ${f.by ?? '-'} of ${f.of ?? '-'} role ${f.role ?? '-'} bits ${f.bits?.map((b) => `${b.v}${b.by}`).join('') ?? '-'}`,
    ),
    vSda: s.vSda.subarray(0, s.len),
    vScl: s.vScl.subarray(0, s.len),
    dSda: s.dSda.subarray(0, s.len),
    dScl: s.dScl.subarray(0, s.len),
  };
}

const scenes: Scenes = {};

scenes['bus/定数'] = () => ({
  MODES,
  DEVS,
  ABSENT,
  SLAVE0,
  RISE_K,
  hex: [0, 5, 0x48, 255].map(hex),
  bin: [[5], [5, 3], [255, 4], [0, 1]].map(([v, n]) => bin(v, n)),
});
scenes['bus/electrical'] = () =>
  Object.fromEntries(
    (['sm', 'fm', 'fp'] as const).flatMap((mode) =>
      [1.8, 3.3, 5].map((vdd) => [`${mode} ${vdd} V`, electrical({ mode, rp: 4700, cb: 100e-12, vdd })] as const),
    ),
  );
scenes['bus/electrical 抵抗と容量'] = () => ({
  small: electrical({ mode: 'fm', rp: 10, cb: 10e-12, vdd: 3.3 }),
  large: electrical({ mode: 'sm', rp: 1e6, cb: 400e-12, vdd: 3.3 }),
  zero: electrical({ mode: 'sm', rp: 4700, cb: 0, vdd: 3.3 }),
});
for (const [name, o] of Object.entries(CASES))
  scenes[`bus/simulate ${name}`] = () => digest(simulate({ ...base, ...o }));
scenes['bus/simulate 初めの記憶'] = () => {
  const a = simulate({ ...base, op: 'r' }, { 72: [1, 2] }),
    b = simulate({ ...base }, { 72: [9, 8], 80: [7, 6] });
  return { read: [a.got, a.okData, a.mem], write: [b.got, b.okData, b.mem] };
};
scenes['bus/roleOf'] = () => [0, 1, 2, 3, 4, 5, 6, 7, 8, 12, 16, 31].map((m) => [m, roleOf(m)]);

/* 時刻を掃引する関数: 模擬ごとに 24 点を見る */
const SWEEP = [
  '標準 書き込み',
  'ファストプラス 読み出し',
  'アドレスなし',
  'ストレッチ 読み出し',
  '2 台目のマスタ',
  'クロックの同期',
  '抵抗が大きすぎる',
  '抵抗が小さすぎる',
];
scenes['bus/devState・frameAt・idxAt'] = () =>
  Object.fromEntries(
    SWEEP.map((name) => {
      const s = simulate({ ...base, ...CASES[name] });
      const ts = Array.from({ length: 14 }, (_, i) => (s.dur * (i - 1)) / 12);
      return [
        name,
        ts.map(
          (t) =>
            `${t.toExponential(3)} i${idxAt(s, t)} ${frameAt(s, t)?.k ?? '-'} ${[0, 1, 2, 3, 4].map((d) => devState(s, d, t)).join('/')}`,
        ),
      ];
    }),
  );

scenes['story/say'] = () =>
  Object.fromEntries(
    [...SWEEP, '抵抗が小さすぎる', 'クロックの同期'].map((name) => {
      const s = simulate({ ...base, ...CASES[name] });
      const pts = Array.from({ length: 40 }, (_, i) => (s.dur * (i - 1)) / 37);
      const out: string[] = [];
      let prev = '';
      for (const t of pts) {
        const x = say(s, t),
          line = `${x.w ?? '-'} ${x.t}`;
        if (line !== prev) out.push(line);
        prev = line;
      }
      return [name, out];
    }),
  );
scenes['story/say 区切りごと'] = () => {
  const s = simulate({ ...base, op: 'r' });
  /* 各区切りの途中（ビットを 1 つずつ読み進む）の言い方まで見る */
  return s.frames.map((f) => {
    const mid = [f.t0, ...(f.bits ?? []).map((b) => b.t + 1e-9), (f.t0 + f.t1) / 2, f.t1 - 1e-9];
    return `${f.k}: ${[...new Set(mid.map((t) => say(s, t).t))].join(' | ')}`;
  });
};

export default scenes;
