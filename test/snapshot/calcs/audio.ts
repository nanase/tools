/**
 * audio の計算の固定。advance（波形が進んだ標本数の探索）・signal（テスト信号の生成・音名の周波数・周期波形）。
 * 乱数（雑音の床・ホワイトノイズ）は種付きで固定される。
 * capture・input・worklet・params は取り込み・ワークレット・DOM が主なので対象外
 */
import { advance } from '../../../src/lib/audio-input/advance';
import {
  AMP,
  genTest,
  midiHz,
  PERIODIC,
  periodic,
  SWEEP,
  type TestParams,
  WAVES,
  type Wave,
} from '../../../src/lib/audio-input/signal';
import type { Scenes } from '../support';

const scenes: Scenes = {};

/* advance: 直近の波形 cur の末尾から s 点手前に probe がある。見込み exp の近く（前後）から探す */
const wave = (n: number): number[] =>
  Array.from({ length: n }, (_, i) => Math.sin(i * 0.37) + Math.sin(i * 0.11) * 0.5);
const stream = wave(300);
scenes['advance/見込みの位置に見つかる'] = () => {
  const cur = stream.slice(40, 168),
    probe = stream.slice(40 + 128 - 16 - 20, 40 + 128 - 20);
  return [advance(probe, cur, 20), advance(probe, cur, 20.4)];
};
scenes['advance/見込みから離れた位置'] = () => {
  const cur = stream.slice(40, 168),
    probe = stream.slice(40 + 128 - 16 - 30, 40 + 128 - 30);
  return [advance(probe, cur, 20), advance(probe, cur, 50), advance(probe, cur, 0), advance(probe, cur, 200)];
};
scenes['advance/見つからない・平らな列'] = () => {
  const cur = stream.slice(0, 128),
    other = Array.from({ length: 16 }, (_, i) => 5 + i);
  return [
    advance(other, cur, 33),
    advance(other, cur, -5),
    advance(other, cur, 9999),
    advance(new Array(16).fill(0), cur, 12),
    advance([1], cur, 7),
  ];
};
scenes['advance/先頭と末尾の境目'] = () => {
  const cur = stream.slice(0, 64),
    P = 8;
  /* s = 0（末尾）と s = N - P（先頭）で一致する */
  const tail = cur.slice(64 - P),
    head = cur.slice(0, P);
  return [
    advance(tail, cur, 0),
    advance(tail, cur, 56),
    advance(head, cur, 0),
    advance(head, cur, 56),
    advance(head, cur, 30),
  ];
};

/* signal */
scenes['signal/定数・波形の一覧'] = () => ({
  AMP,
  SWEEP,
  WAVES,
  PERIODIC: [...PERIODIC],
  midi: [21, 33, 36, 41, 60, 69, 72, 77, 108].map((n) => [n, midiHz(n)]),
});
scenes['signal/periodic 1 周期'] = () => {
  const out: Record<string, number[]> = {};
  for (const w of ['sine', 'square', 'tri', 'saw'] as const)
    out[w] = Array.from({ length: 32 }, (_, i) => periodic(w, i / 32, 1 / 32));
  return out;
};
scenes['signal/periodic 不連続点のそば'] = () => {
  const dt = 0.05;
  return Object.fromEntries(
    (['square', 'saw'] as const).map((w) => [
      w,
      [0, 0.01, 0.025, 0.05, 0.1, 0.25, 0.49, 0.5, 0.52, 0.55, 0.6, 0.9, 0.95, 0.975, 0.99].map((p) =>
        periodic(w, p, dt),
      ),
    ]),
  );
};

const base: TestParams = { wave: 'sine', f: 440, ra: [1, 1], ph: 0 };
const gen = (p: TestParams, fs: number, n0: number, cnt: number, N = cnt, ring = false) => {
  const L = new Float32Array(N),
    R = new Float32Array(N);
  genTest(p, fs, n0, cnt, L, R, ring);
  return { L, R };
};
for (const w of WAVES.map((x) => x[0]) as Wave[]) {
  scenes[`signal/genTest ${w}`] = () => gen({ ...base, wave: w, f: 1000, ra: [2, 3], ph: 90 }, 48000, 0, 512);
}
scenes['signal/genTest 周波数比と位相'] = () => ({
  a: gen({ ...base, wave: 'sine', f: 1000, ra: [1, 2], ph: 45 }, 48000, 0, 96),
  b: gen({ ...base, wave: 'tri', f: 250, ra: [3, 2], ph: 180 }, 44100, 0, 96),
  c: gen({ ...base, wave: 'saw', f: 6000, ra: [1, 1], ph: 270 }, 48000, 0, 96),
});
scenes['signal/genTest 途中から（標本の番号で決まる）'] = () => {
  const p: TestParams = { ...base, wave: 'square', f: 700 };
  const whole = gen(p, 48000, 0, 400);
  const tail = gen(p, 48000, 200, 200);
  /* 雑音の床だけ違うので、差は十分小さい */
  const diff = Array.from(tail.L, (v, i) => Math.abs(v - whole.L[200 + i]));
  return { diffMax: Math.max(...diff) < 1e-4, tail };
};
scenes['signal/genTest 輪に書く'] = () => {
  const N = 128;
  const L = new Float32Array(N),
    R = new Float32Array(N);
  genTest({ ...base, f: 1500 }, 48000, 100, 60, L, R, true);
  return { L, R, written: Array.from(L, (v) => v !== 0).filter(Boolean).length };
};
scenes['signal/genTest スイープの折り返し'] = () => {
  /* T = 6 秒で戻る。標本 fs × 6 の前後 */
  const fs = 1000;
  return gen({ ...base, wave: 'sweep' }, fs, 5990, 20);
};
scenes['signal/genTest 分散和音の音の切り替わり'] = () => {
  const fs = 8000;
  /* 0.28 秒 = 2240 標本で次の音。8 音（2.24 秒）で低音が替わる */
  return {
    note0: gen({ ...base, wave: 'melody' }, fs, 2230, 24),
    bass: gen({ ...base, wave: 'melody' }, fs, 17910, 24),
  };
};

export default scenes;
