/**
 * jjy の計算の固定。time（JST の暦・次のコールサインの時刻・時刻の差の表記）・
 * code（1 分の符号・復号・各秒の意味・送信の包絡線・分ごとの符号のキャッシュ）・
 * math（動作原理の MathML）・options（選択肢の表と、設定による使わない行・注記）。
 * audio.ts（Web Audio の出力）、lib/cards/shared/jjy-fan.ts（描画）、client・params は対象外
 */

import { symUp } from '../../../src/lib/page/mathml';
import {
  CNAME,
  type Code,
  CSIG,
  callSignOn,
  DEFAULTS,
  decode,
  encode,
  envelope,
  FIELDS,
  LOW,
  MARKERS,
  MEAN_PH,
  meaning,
  type Options,
  PA1,
  PA2,
  Signal,
  stopOn,
  WIDTH,
} from '../../../src/tools/jjy/code';
import { bN, EQG, EQS, pa, substHtml, wsum, xsum } from '../../../src/tools/jjy/math';
import { apply, OPT_ROWS, offRows, rowNotes } from '../../../src/tools/jjy/options';
import { diffHtml, jst, nextCallSign, p2, WD } from '../../../src/tools/jjy/time';
import { type Scenes, str } from '../support';

/** 2026-12-06 12:34 JST（日曜）の分の頭（UTC のミリ秒） */
const T0 = Date.UTC(2026, 11, 6, 3, 34, 0);
const opts = (o: Partial<Options> = {}): Options => ({ ...DEFAULTS, ...o });
const text = (c: readonly Code[]): string => c.join('');

const scenes: Scenes = {};

/* time */
scenes['time/jst'] = () => ({
  基準: jst(T0),
  日付が変わる: jst(Date.UTC(2026, 11, 31, 15, 0, 0)),
  閏日: jst(Date.UTC(2028, 1, 29, 14, 59, 59)),
  年末: jst(Date.UTC(2024, 11, 31, 14, 59, 59)),
  年初: jst(Date.UTC(2025, 0, 1, 0, 0, 0)),
  エポック: jst(0),
  秒つき: jst(T0 + 12345),
  負: jst(-1),
});
scenes['time/WD・p2'] = () => ({ WD, p2: [0, 5, 9, 10, 59, 100].map(p2) });
scenes['time/nextCallSign'] = () =>
  [
    [0, 0],
    [0, 14],
    [0, 15],
    [5, 44],
    [5, 45],
    [23, 59],
    [23, 20],
  ].map(([h, mi]) => nextCallSign({ h, mi }));
scenes['time/diffHtml'] = () =>
  [0, 40, -40, 49, 51, 999, 59999, 60000, -60000, 3599000, 3600000, 90061000, -90061000].map(diffHtml);

/* code: 表 */
scenes['code/表'] = () => ({ DEFAULTS, FIELDS, PA1, PA2, MARKERS, CNAME, CSIG, LOW, WIDTH, MEAN_PH });
scenes['code/callSignOn・stopOn'] = () => {
  const cases: [string, Options][] = [
    ['既定', opts()],
    ['常に', opts({ callSign: 'force' })],
    ['送信なし', opts({ callSign: 'disable' })],
    ['停波予告', opts({ stopAfter: 3 })],
    ['常に+停波', opts({ callSign: 'force', stopAfter: 1 })],
    ['送信なし+停波', opts({ callSign: 'disable', stopAfter: 6 })],
  ];
  return Object.fromEntries(
    cases.map(([k, o]) => [
      k,
      { cs: [0, 14, 15, 16, 44, 45, 59].map((mi) => callSignOn(mi, o)), st: [0, 15, 45].map((mi) => stopOn(mi, o)) },
    ]),
  );
};

/* code: 符号 */
const T = (y: number, mo: number, d: number, h: number, mi: number) => jst(Date.UTC(y, mo - 1, d, h - 9, mi));
scenes['code/encode 標準'] = () => text(encode(jst(T0), opts()));
scenes['code/encode 日時を変える'] = () =>
  Object.fromEntries(
    (
      [
        ['2026-12-06 12:34', T(2026, 12, 6, 12, 34)],
        ['2000-01-01 00:00', T(2000, 1, 1, 0, 0)],
        ['2099-12-31 23:59', T(2099, 12, 31, 23, 59)],
        ['2024-02-29 09:07', T(2024, 2, 29, 9, 7)],
        ['2026-07-04 15:45', T(2026, 7, 4, 15, 45)],
        ['2026-03-01 15:15', T(2026, 3, 1, 15, 15)],
        ['2100-06-30 06:08', T(2100, 6, 30, 6, 8)],
      ] as const
    ).map(([k, t]) => [k, text(encode(t, opts()))]),
  );
const OPTION_CASES: [string, Options][] = [
  ['夏時間', opts({ summerTime: true })],
  ['夏時間の予告', opts({ summerTimeNotice: true })],
  ['閏秒 挿入', opts({ leapSecondNotice: true, leapSecondType: true })],
  ['閏秒 削除', opts({ leapSecondNotice: true, leapSecondType: false })],
  ['閏秒の種別だけ', opts({ leapSecondNotice: false, leapSecondType: true })],
  ['コールサイン常に', opts({ callSign: 'force' })],
  ['コールサインなし', opts({ callSign: 'disable' })],
  ['停波 7日以内', opts({ callSign: 'force', stopAfter: 1 })],
  ['停波 2時間以内 昼間 2〜6日', opts({ callSign: 'force', stopAfter: 6, stopType: true, stopDuration: 2 })],
  ['停波 7日以上', opts({ callSign: 'force', stopAfter: 3, stopType: false, stopDuration: 1 })],
  ['停波予告で分がコールサインでない', opts({ stopAfter: 3 })],
  [
    '全部',
    opts({
      callSign: 'force',
      summerTime: true,
      summerTimeNotice: true,
      leapSecondNotice: true,
      stopAfter: 5,
      stopType: true,
      stopDuration: 1,
    }),
  ],
];
scenes['code/encode 送出する情報'] = () =>
  Object.fromEntries(OPTION_CASES.map(([k, o]) => [k, text(encode(jst(T0), o))]));
scenes['code/encode コールサインの分'] = () =>
  Object.fromEntries(OPTION_CASES.map(([k, o]) => [k, text(encode(T(2026, 12, 6, 12, 15), o))]));
scenes['code/decode'] = () => {
  const out: Record<string, unknown> = {};
  for (const [k, t] of [
    ['標準', jst(T0)],
    ['年末', T(2099, 12, 31, 23, 59)],
    ['閏日', T(2024, 2, 29, 0, 0)],
  ] as const)
    out[k] = { 入力: { h: t.h, mi: t.mi, doy: t.doy, y: t.y % 100, wd: t.wd }, 読み戻し: decode(encode(t, opts())) };
  out.コールサインの分 = decode(encode(T(2026, 12, 6, 12, 15), opts({ callSign: 'force', stopAfter: 3 })));
  const c = encode(jst(T0), opts());
  c[13] = c[13] === '1' ? '0' : '1';
  c[2] = c[2] === '1' ? '0' : '1';
  out.パリティ破れ = decode(c);
  out.全部ゼロ = decode(Array.from({ length: 60 }, () => '0'));
  return out;
};
scenes['code/meaning 60 秒'] = () => ({
  通常: Array.from({ length: 60 }, (_, s) => meaning(s, false, false)),
  コールサインの分: Array.from({ length: 60 }, (_, s) => meaning(s, true, false)).filter(
    (m, s) => m !== meaning(s, false, false) || (s >= 40 && s <= 55),
  ),
  停波の分: [53, 54, 55, 56].map((s) => meaning(s, true, true)),
  停波だがコールサインでない: [53, 54, 55].map((s) => meaning(s, false, true)),
});

/* code: 包絡線 */
scenes['code/envelope 標準'] = () => envelope(encode(jst(T0), opts()));
scenes['code/envelope コールサイン'] = () => {
  const c = encode(T(2026, 12, 6, 12, 15), opts()),
    h = envelope(c);
  return { 区間の数: h.length, 秒40から: h.filter(([a]) => a >= 40 && a < 49) };
};
scenes['code/envelope 全部マーカ・全部ビット'] = () => ({
  P: envelope(Array.from({ length: 60 }, () => 'P')).slice(0, 4),
  ビット1: envelope(Array.from({ length: 60 }, () => '1')).slice(0, 4),
  コールサインだけ: envelope(Array.from({ length: 60 }, (_, s) => (s >= 10 && s < 19 ? 'S' : '0'))).filter(
    ([a]) => a >= 9 && a < 20,
  ),
});
scenes['code/Signal'] = () => {
  const sg = new Signal(opts()),
    m = sg.minute(T0),
    levels = [0, 100, 199, 200, 201, 499, 500, 799, 800, 999, 1000, 1500, 9000, 9100, 9199, 9200, 40000, 59999].map(
      (ms) => sg.level(T0 + ms),
    );
  return { 同じ分は同じ: sg.minute(T0) === m, t: m.t, codes: text(m.codes), H: m.H.length, levels };
};
scenes['code/Signal キャッシュ'] = () => {
  const sg = new Signal(opts());
  const first = sg.minute(T0);
  /* 5 分以上ためると捨てる */
  for (let i = 1; i <= 6; i++) sg.minute(T0 + i * 60000);
  const again = sg.minute(T0);
  sg.clear();
  const cleared = sg.minute(T0 + 60000);
  return {
    再利用: again === first,
    内容は同じ: text(again.codes) === text(first.codes),
    クリア後: text(cleared.codes),
  };
};
scenes['code/Signal 設定を変えた別の対象'] = () => {
  const a = new Signal(opts()),
    b = new Signal(opts({ summerTime: true, callSign: 'force' }));
  return {
    a: text(a.minute(T0).codes),
    b: text(b.minute(T0).codes),
    levelA: a.level(T0 + 40500),
    levelB: b.level(T0 + 40500),
  };
};

/* math */
scenes['math/部品'] = () => ({
  bN: bN(3),
  pa: pa(2),
  sub: symUp('A', 'H'),
  wsum: wsum(FIELDS.w),
  wsum値: wsum(FIELDS.w, [
    0,
    1,
    0,
    1,
    1,
    null,
    0,
    1,
    0,
    1,
    1,
    0,
    1,
    1,
    0,
    1,
    1,
    0,
    0,
    1,
    1,
    0,
    1,
    0,
    0,
    1,
    1,
    0,
    1,
    0,
    0,
    1,
    1,
    0,
    1,
    0,
    0,
    1,
    1,
    0,
    1,
    0,
    0,
    1,
    1,
    0,
    1,
    0,
    0,
    1,
    0,
    1,
    1,
    0,
    1,
    0,
  ]),
  xsum: xsum([1, 2, 3]),
  xsum値: xsum([1, 2, 3], [0, 1, 0, 1]),
});
scenes['math/EQG・EQS'] = () => ({
  sec: str(EQG.sec),
  min: str(EQG.min),
  長さ: [EQG.sec.length, EQG.min.length, EQS.length],
  EQG,
  EQS: str(EQS),
});
scenes['math/substHtml'] = () => ({
  標準: substHtml(encode(jst(T0), opts())),
  コールサインの分: str(substHtml(encode(T(2026, 12, 6, 12, 15), opts()))),
  全部ゼロ: str(substHtml(Array.from({ length: 60 }, () => '0'))),
});

/* options */
scenes['options/OPT_ROWS'] = () => OPT_ROWS;
scenes['options/apply'] = () => {
  const o = opts();
  const row = (k: string) => OPT_ROWS.find((r) => r.k === k);
  const steps: [string, string][] = [
    ['summerTime', 'true'],
    ['callSign', 'force'],
    ['stopAfter', '3'],
    ['stopDuration', '1'],
    ['leapSecondType', 'false'],
    ['stopType', 'true'],
    ['callSign', 'nonsense'],
    ['stopAfter', '99'],
  ];
  const log: unknown[] = [];
  for (const [k, v] of steps) {
    const r = row(k);
    if (r) apply(o, r, v);
    log.push({ k, v, 後: { ...o } });
  }
  return log;
};
scenes['options/offRows'] = () => ({
  既定: offRows(opts()),
  閏秒の予告: offRows(opts({ leapSecondNotice: true })),
  停波あり: offRows(opts({ stopAfter: 2 })),
});
scenes['options/rowNotes'] = () => {
  const cases: [string, number, number, Options][] = [
    ['既定 12:34', 12, 34, opts()],
    ['既定 12:15 コールサインの分', 12, 15, opts()],
    ['既定 23:50', 23, 50, opts()],
    ['常に', 12, 34, opts({ callSign: 'force' })],
    ['送信なし', 12, 34, opts({ callSign: 'disable' })],
    ['停波予告 コールサインの分', 12, 45, opts({ stopAfter: 3 })],
    ['停波予告 ほかの分', 12, 34, opts({ stopAfter: 3 })],
    ['閏秒', 12, 34, opts({ leapSecondNotice: true })],
    ['常に+停波+閏秒', 12, 34, opts({ callSign: 'force', stopAfter: 1, leapSecondNotice: true })],
  ];
  return Object.fromEntries(cases.map(([k, h, mi, o]) => [k, rowNotes({ h, mi }, o)]));
};

export default scenes;
