/**
 * spi の計算の固定。bus（1 回の通信の模擬・結果の分類・時刻の引き）、story（今の位置の一言）と format（時間の表記）。
 * 模擬はモード 0〜3・ビットの順・クロック・配線の長さ・個別の CS とデイジーチェーン・2 台同時選択を組み合わせ、結果の要約（受け取った値・読み取りの印・線の変化）で固定する。
 * fig・how・icons・params（描画と設定）は対象外
 */
import { hex } from '../../../src/lib/bus/format';
import {
  bin,
  type Change,
  type Config,
  DEVS,
  LEDS,
  type Mode,
  resultOf,
  type Sim,
  sampledSince,
  sampleRising,
  simulate,
  stateAt,
  TCO,
  TH,
  TSU,
  VP,
  valAt,
} from '../../../src/tools/spi/bus';
import { fmtMargin, fmtT } from '../../../src/tools/spi/format';
import { say } from '../../../src/tools/spi/story';
import type { Scenes } from '../support';

const scenes: Scenes = {};

/** 秒を ns（小数 3 桁）にする */
const ns = (t: number): number => Math.round(t * 1e12) / 1e3;
const chg = (a: Change[]): string => a.map((x) => `${ns(x.t)}:${x.v}${x.b ? `/${x.b.src}` : ''}`).join(' ');

/** 模擬の結果を、数・受け取った値・読み取りの印・線の変化にまとめる */
function sum(s: Sim, full = false) {
  const detail = {
    res: resultOf(s),
    時間: { T: ns(s.T), h: ns(s.h), d: ns(s.d), tCs: ns(s.tCs), tUp: ns(s.tUp), dur: ns(s.dur) },
    rt: ns(s.rt),
    margin: ns(s.margin),
    hopLate: s.hopLate,
    modeOk: s.modeOk,
    errM: s.errM,
    errS: s.errS,
    chain: s.chain,
    nb: s.nb,
    sel: s.sel,
    辺の数: s.edges.length,
    受け取り: s.devs.map((d) => `${d.name}[${d.mode}${d.msb ? 'M' : 'L'}] ${d.got.map(hex).join(' ')}`).join(' | '),
    正しい値: [...s.want].map(([k, v]) => `${k}: ${v.map(hex).join(' ')}`),
    写し: s.devs.map((d) => `${d.snaps.length} ${d.snaps[d.snaps.length - 1].reg.map((b) => b.v).join('')}`),
  };
  if (!full) return detail;
  return {
    ...detail,
    読み取り: s.samples
      .map((x) => `${x.i}@${x.e.j}${x.e.rise ? '↑' : '↓'}${x.b.v}/${x.b.src}${x.b.why ?? ''}${x.b.wrong ? '!' : ''}`)
      .join(' '),
    線: {
      sck: chg(s.lines.sck),
      mosi: chg(s.lines.mosi),
      miso: chg(s.lines.miso),
      cs: s.lines.cs.map(chg),
    },
  };
}

const base = (o: Partial<Config> = {}): Config => ({
  mode: 0,
  order: 'msb',
  f: 1e6,
  len: 0.1,
  conn: 'cs',
  dest: 0,
  both: false,
  data: [0x9f, 0x00, 0x5a],
  ...o,
});

scenes['bus/定数と機器'] = () => ({
  TCO: ns(TCO),
  TSU: ns(TSU),
  TH: ns(TH),
  VP: ns(VP),
  DEVS: DEVS.map((d) => ({ k: d.k, name: d.name, mode: d.mode, tv: ns(d.tv), rep: d.rep })),
  LEDS: LEDS.map((d) => ({ name: d.name, mode: d.mode, tv: ns(d.tv), init: d.init })),
});
scenes['bus/hex と bin と sampleRising'] = () => ({
  hex: [0, 1, 15, 42, 255].map(hex),
  bin: [0, 1, 42, 128, 255].map(bin),
  sampleRising: ([0, 1, 2, 3] as Mode[]).map(sampleRising),
});
scenes['bus/valAt'] = () => {
  const a = [
    { t: -1, v: 'a' },
    { t: 1, v: 'b' },
    { t: 3, v: 'c' },
  ];
  return [-5, -1, 0, 1, 2.9, 3, 10].map((t) => valAt(a, t).v);
};

/* 個別の CS: 宛先ごとに、機器のモードに合わせた設定 */
for (const dest of [0, 1, 2]) {
  scenes[`simulate/個別の CS 宛先 ${dest} モードそろう`] = () => sum(simulate(base({ mode: DEVS[dest].mode, dest })));
}
for (const mode of [0, 1, 2, 3] as Mode[]) {
  scenes[`simulate/個別の CS フラッシュにモード ${mode}`] = () => sum(simulate(base({ mode, dest: 0 })));
}
scenes['simulate/LSB 先のマスタ'] = () => sum(simulate(base({ order: 'lsb', dest: 0 })));
scenes['simulate/線と読み取りの全部'] = () => ({
  個別: sum(simulate(base()), true),
  同時選択: sum(simulate(base({ both: true })), true),
  チェーン: sum(simulate(base({ conn: 'chain', data: [0x0b, 0x2d, 0x41] })), true),
  モード違い: sum(simulate(base({ mode: 1, dest: 0 })), true),
});
scenes['simulate/速いクロックと長い配線'] = () => ({
  速い: sum(simulate(base({ f: 50e6, len: 0.1 }))),
  長い: sum(simulate(base({ f: 10e6, len: 1.5 }))),
  加速度センサ速い: sum(simulate(base({ mode: 3, dest: 1, f: 20e6, len: 0.3 }))),
  ADC遅い: sum(simulate(base({ mode: 1, dest: 2, f: 100e3, len: 3 }))),
});
scenes['simulate/2 台を同時に選ぶ'] = () => ({
  宛先0と1: sum(simulate(base({ both: true, dest: 0 }))),
  宛先2と0: sum(simulate(base({ both: true, dest: 2, mode: 1 }))),
});
scenes['simulate/デイジーチェーン'] = () => ({
  標準: sum(simulate(base({ conn: 'chain', data: [0x01, 0x02, 0x04] }))),
  モード違い: sum(simulate(base({ conn: 'chain', mode: 2, data: [0xff, 0x00, 0xa5] }))),
  LSB先: sum(simulate(base({ conn: 'chain', order: 'lsb', data: [0x0b, 0x2d, 0x41] }))),
  速くて長い: sum(simulate(base({ conn: 'chain', f: 30e6, len: 0.5, data: [0xaa, 0x55, 0xf0] }))),
});
scenes['simulate/データの境目'] = () => ({
  全0: sum(simulate(base({ data: [0, 0, 0] }))).受け取り,
  全255: sum(simulate(base({ data: [255, 255, 255] }))).受け取り,
  チェーン全0: sum(simulate(base({ conn: 'chain', data: [0, 0, 0] }))).受け取り,
});

/* format: ns・µs・ms の境目と、0 の前後の余裕 */
scenes['format/時間の表記'] = () => {
  const times = [0, 2e-12, -2e-12, -4.43e-9, 999e-9, 1e-6, 18.5e-6, 1e-3, 4.8e-3];
  return { 時間: times.map(fmtT), 余裕: times.map(fmtMargin) };
};

/* resultOf: 結果の種類をひととおり */
scenes['resultOf/結果の種類'] = () => {
  const cases: [string, Config][] = [
    ['ok', base()],
    ['both', base({ both: true })],
    ['mode', base({ mode: 1 })],
    ['late', base({ f: 50e6, len: 1 })],
    ['order', base({ order: 'lsb' })],
    ['chain ok', base({ conn: 'chain' })],
    ['chain mode', base({ conn: 'chain', mode: 2 })],
    ['chain late', base({ conn: 'chain', f: 17e6 })],
    ['chain late-hop', base({ conn: 'chain', f: 20e6 })],
    ['加速度センサ', base({ mode: 3, dest: 1 })],
  ];
  return Object.fromEntries(cases.map(([n, c]) => [n, resultOf(simulate(c))]));
};

/* stateAt・sampledSince・say */
scenes['stateAt と sampledSince'] = () => {
  const s = simulate(base());
  const ts = [-2, 0, s.tCs, s.edges[0].t, s.edges[1].t + 1e-9, s.edges[15].t, s.tUp, s.dur];
  return {
    flash: ts.map((t) => {
      const x = stateAt(s.devs[1], t);
      return `${x.kind} ${x.cnt} ${x.reg.map((b) => b.v).join('')} ${x.o ? x.o.v : '-'}`;
    }),
    master: ts.map((t) => stateAt(s.devs[0], t).cnt),
    読んだか: ts.map((t) => sampledSince(s.devs[1], s.tCs, t)),
    読んだか後から: sampledSince(s.devs[1], s.tUp, s.dur),
  };
};
const SAYS: [string, Config][] = [
  ['個別 ok', base()],
  ['個別 モード不一致', base({ mode: 1 })],
  ['個別 遅れ', base({ f: 50e6, len: 1 })],
  ['同時選択', base({ both: true })],
  ['チェーン', base({ conn: 'chain' })],
  ['チェーン 遅れ', base({ conn: 'chain', f: 20e6 })],
  ['個別 読み取りに重なる遅れ', base({ f: 30e6, len: 1 })],
  ['モード 3 加速度', base({ mode: 3, dest: 1 })],
  ['LSB 先', base({ order: 'lsb' })],
];
for (const [name, c] of SAYS) {
  scenes[`say/${name}`] = () => {
    const s = simulate(c),
      pts = [
        -1,
        s.tCs - 1e-12,
        s.tCs,
        ...s.edges.filter((_, j) => j % 3 === 0 || j > 28).map((e) => e.t + 1e-12),
        s.tUp,
        s.dur,
      ];
    return pts.map((t) => {
      const r = say(s, t);
      return `${r.w ?? '-'} ${r.t}`;
    });
  };
}

export default scenes;
