/**
 * 数値の欄（ParamRow と ParamGroup）の定義と、条件（Setup）との対応。
 * 値は条件が持つので、ParamGroup では保存しない（保存は saved.ts）。欄には単位まで出す
 */
import { volParam } from '@lib/audio/listen-params';
import { minus } from '@lib/num/format';
import { linDef, type ParamDef, snapStep } from '@lib/ui/param-def';
import { CARRIER_MHZ } from './reception';
import type { Setup } from './scenes';

export type Key = 'erp' | 'txh' | 'dev' | 'rxh' | 'dir' | 'tune' | 'ifbw' | 'imp' | 'erp2' | 'off';
type Def = ParamDef & { k: Key };

/** 実効放射電力の並び [W] */
const WATTS = [
  0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000, 200000,
];
const watt = (w: number) => (w >= 1000 ? `${Number((w / 1000).toFixed(2))} kW` : `${Number(w.toFixed(2))} W`);
const erp = (k: Key, nm: string, name: string, sub: string): Def => ({
  k,
  nm,
  sym: '',
  name,
  sub,
  unit: 'W',
  min: WATTS[0],
  max: WATTS[WATTS.length - 1],
  v: 20,
  ph: '例 20',
  list: WATTS,
  log: true,
  jump: 3,
  format: { view: watt, text: watt },
  bad: '数値を入力してください（例: 20・1k）。',
  pre: [0.1, 1, 10, 20, 50, 100, 1000, 10000, 100000].map((w) => [w, watt(w)]),
});

/** 一様な刻みの行。欄には text で単位まで出す */
const lin = (
  d: Pick<Def, 'k' | 'nm' | 'name' | 'unit' | 'min' | 'max' | 'v' | 'ph' | 'sign'> & {
    step: number;
    big: number;
    sub?: string;
    s?: number;
  },
  text: (v: number) => string,
): Def => {
  const def = linDef({ sym: '', sub: '', ...d });
  return { ...def, k: d.k, format: { ...def.format, view: text, text } };
};

const kHz = (v: number) => (v && v < 1 ? `${Math.round(v * 1000)} Hz` : `${Number(v.toFixed(2))} kHz`);
/** 同調する周波数。整数の MHz でも小数第 1 位まで出す */
const mhzText = (v: number) => {
  const t = String(Number(v.toFixed(3)));
  return `${t.includes('.') ? t : `${t}.0`} MHz`;
};

/** B 局との周波数の差 [kHz]。小さい差ほど細かい */
export const OFFSETS: readonly number[] = [
  0,
  0.02,
  0.05,
  0.1,
  0.2,
  0.5,
  1,
  2,
  3,
  5,
  7,
  ...Array.from({ length: 19 }, (_, i) => 10 + i * 5),
  ...Array.from({ length: 10 }, (_, i) => 110 + i * 10),
];
/** 周波数の差 [Hz] の表記 */
export const offText = (hz: number): string => kHz(hz / 1000);
/** A 局から hz だけ離れた周波数の表記 */
export const freqText = (hz: number): string =>
  hz && hz < 1000 ? `${CARRIER_MHZ} MHz +${hz} Hz` : mhzText(CARRIER_MHZ + hz / 1e6);

export const ERP = erp('erp', '実効放射電力', '実効放射電力 (ERP)', 'アンテナの利得を含めた送信電力');
export const TX_H = lin(
  {
    k: 'txh',
    nm: '送信アンテナの高さ',
    name: '高さ',
    unit: 'm',
    min: 10,
    max: 250,
    v: 30,
    step: 5,
    big: 20,
    ph: '例 30',
  },
  (v) => `${Math.round(v)} m`,
);
export const DEV = lin(
  {
    k: 'dev',
    nm: '最大周波数偏移',
    name: '最大周波数偏移',
    sub: '音の大きさに応じて変わる周波数のずれの最大値',
    unit: 'kHz',
    min: 10,
    max: 150,
    v: 75,
    step: 5,
    big: 25,
    ph: '例 75',
  },
  (v) => `±${Number(v.toFixed(1))} kHz`,
);
export const RX_H = lin(
  {
    k: 'rxh',
    nm: '受信アンテナの高さ',
    name: '高さ',
    unit: 'm',
    min: 1,
    max: 30,
    v: 2,
    step: 1,
    big: 5,
    ph: '例 2',
  },
  (v) => `${Math.round(v)} m`,
);
export const DIR = lin(
  {
    k: 'dir',
    nm: '受信アンテナの向き',
    name: '向き',
    unit: '°',
    min: 0,
    max: 180,
    v: 180,
    step: 5,
    big: 45,
    ph: '例 90',
    sign: 'nonneg',
  },
  (v) => `${Math.round(v)}°`,
);
export const TUNE = lin(
  {
    k: 'tune',
    nm: '同調する周波数',
    name: '同調',
    unit: 'MHz',
    min: CARRIER_MHZ - 0.2,
    max: CARRIER_MHZ + 0.2,
    v: CARRIER_MHZ,
    step: 0.005,
    big: 0.05,
    s: 6,
    ph: `例 ${CARRIER_MHZ}`,
  },
  mhzText,
);
export const IFBW = lin(
  {
    k: 'ifbw',
    nm: 'IF の帯域幅',
    name: 'IF の帯域幅',
    sub: '受信機が通す周波数の幅',
    unit: 'kHz',
    min: 40,
    max: 300,
    v: 200,
    step: 10,
    big: 50,
    ph: '例 200',
  },
  (v) => `${Math.round(v)} kHz`,
);
export const IMPULSE = lin(
  {
    k: 'imp',
    nm: '自動車の雑音',
    name: '自動車の雑音',
    unit: '回/秒',
    min: 0,
    max: 200,
    v: 0,
    step: 5,
    big: 50,
    ph: '例 50',
    sign: 'nonneg',
  },
  (v) => `${Math.round(v)} 回/秒`,
);
export const ERP2 = erp('erp2', 'B 局の実効放射電力', 'B 局 ERP', '');
export const OFF: Def = {
  k: 'off',
  nm: 'B 局との周波数の差',
  sym: '',
  name: '周波数の差',
  sub: '',
  unit: 'kHz',
  min: 0,
  max: 200,
  v: 0,
  ph: '例 25',
  sign: 'nonneg',
  list: OFFSETS,
  jump: 5,
  format: { input: (v) => minus(String(v)), view: kHz, text: kHz },
  bad: '数値を入力してください（例: 0.5・25）。',
  pre: [0, 0.02, 0.1, 0.5, 1, 5, 10, 25, 50, 75, 100, 150, 200].map((v) => [v, kHz(v)]),
};

/** 音量の行。ほかの音の出るページと同じ形で、これだけは ParamGroup が保存する */
export const VOL = volParam(-12);

export const DEFS: readonly Def[] = [ERP, TX_H, DEV, RX_H, DIR, TUNE, IFBW, IMPULSE, ERP2, OFF];

/** 条件から欄の値を読む・欄の値を条件へ書く */
export const BIND: Record<Key, { get: (s: Setup) => number; set: (s: Setup, v: number) => void }> = {
  erp: {
    get: (s) => s.tx.erp,
    set: (s, v) => {
      s.tx.erp = v;
    },
  },
  txh: {
    get: (s) => s.tx.h,
    set: (s, v) => {
      s.tx.h = v;
    },
  },
  dev: {
    get: (s) => s.dev / 1000,
    set: (s, v) => {
      s.dev = Math.round(v * 1000);
    },
  },
  rxh: {
    get: (s) => s.rx.h,
    set: (s, v) => {
      s.rx.h = v;
    },
  },
  dir: {
    get: (s) => s.rx.dir,
    set: (s, v) => {
      s.rx.dir = v;
    },
  },
  tune: {
    get: (s) => snapStep(CARRIER_MHZ + s.tune / 1e6, 0.005),
    set: (s, v) => {
      s.tune = Math.round((v - CARRIER_MHZ) * 1e6);
    },
  },
  ifbw: {
    get: (s) => s.ifbw / 1000,
    set: (s, v) => {
      s.ifbw = Math.round(v * 1000);
    },
  },
  imp: {
    get: (s) => s.impulse,
    set: (s, v) => {
      s.impulse = v;
    },
  },
  erp2: {
    get: (s) => s.tx2.erp,
    set: (s, v) => {
      s.tx2.erp = v;
    },
  },
  off: {
    get: (s) => s.tx2.off / 1000,
    set: (s, v) => {
      s.tx2.off = Math.round(v * 1000);
    },
  },
};
