/** ページの条件（局・受信する人・雷・家電・受信機）と、そこから芯の条件と景色の数を求める計算。DOM に依存しない */
import { type Estimate, estimate } from './estimate';
import { type GroundKey, groundWave, groundWaveMixed, type Section } from './ground-wave';
import type { AntennaKey, AreaKey, WallKey } from './noise';
import { linkOf, type ReceptionInfo, type ReceptionInput, type ReceptionParams } from './reception';
import { hourlyLoss } from './sky-wave';

/** 小さなラジオの AGC が上げられる利得の幅 [dB]。雑音だけを受けたときに、番組と同じくらいの音量にとどめる */
export const AGC_RANGE = 30;
/** 位置 [km] の上限（景色の右端） */
export const MAX_KM = 1500;

/** 大地の選び方。cross は「海を越える」（A 局と人の間を海にする） */
export type GroundChoice = GroundKey | 'cross';
/** 側波帯の選び方（同期検波のとき） */
export type Sideband = 'sync' | 'usb' | 'lsb';

/** B 局（同じ周波数の遠くの局） */
export interface StationB {
  on: boolean;
  pkW: number;
  /** 位置 [km]（景色の左端から） */
  p: number;
  /** 周波数のずれ [Hz] */
  dHz: number;
  /** 来る向き [度] */
  deg: number;
  /** 番組の音源の id */
  src: string;
  /** 受信する人までの距離 [km]（derive が位置から求める） */
  d: number;
}

/** C 局（隣の周波数の局） */
export type StationC = Omit<StationB, 'dHz'>;

/** ページの条件 */
export interface Setup {
  /** 日本の標準時 [時] */
  hour: number;
  month: number;
  ground: GroundChoice;
  /** 「海を越える」の海岸 [km, km]。makeCoast で決めて保つ */
  coast: [number, number] | null;
  /** A 局の周波数 [kHz] */
  f: number;
  pkW: number;
  /** A 局と受信する人の位置 [km]（景色の左端から） */
  pa: number;
  pl: number;
  m: number;
  bw: number;
  comp: boolean;
  limit: boolean;
  compTarget: number;
  /** A 局の来る向き [度] */
  deg: number;
  b: StationB;
  c: StationC;
  /** 雷。雷雲は stormP の位置から動かない。stormRate は 1 分の閃光の数 */
  storm: boolean;
  stormRate: number;
  stormP: number;
  /** 家電の雑音。buzzDbuv は受信機の所の平均の強さ [dBµV/m]、buzzDeg は来る向き [度] */
  buzz: boolean;
  buzzDbuv: number;
  buzzDeg: number;
  ant: AntennaKey;
  antDeg: number;
  wall: WallKey;
  area: AreaKey;
  ifbw: number;
  agc: number;
  det: 'env' | 'sync';
  sb: Sideband;
  /** 同調のずれ [Hz] */
  tune: number;
  /** A 局と受信する人の距離 [km]（derive が位置から求める） */
  d: number;
}

/** 位置から、局と人の距離 [km] を求めて st に書く（1 km より近づけない）。st を返す */
export function derive(st: Setup): Setup {
  st.d = Math.max(1, Math.abs(st.pa - st.pl));
  st.b.d = Math.max(1, Math.abs(st.b.p - st.pl));
  st.c.d = Math.max(1, Math.abs(st.c.p - st.pl));
  return st;
}

/** 条件の写し（入れ子も写す） */
export const cloneSetup = (st: Setup): Setup => JSON.parse(JSON.stringify(st)) as Setup;

/** 既定の条件。位置 [km] は景色の左端から。pa は A 局、pl は受信する人 */
export const SETUP_DEFAULTS: Readonly<Setup> = derive({
  hour: 12,
  month: 1,
  ground: 'land',
  coast: null,
  f: 1062,
  pkW: 100,
  pa: 0,
  pl: 20,
  m: 0.8,
  bw: 7500,
  comp: true,
  limit: true,
  compTarget: 0.3,
  deg: 0,
  b: { on: false, pkW: 100, p: 820, dHz: 4, deg: 300, src: 'techno', d: 0 },
  c: { on: false, pkW: 20, p: 60, deg: 120, src: 'voice', d: 0 },
  /* 雷雲は景色の 260 km の所に置いたまま動かない。空電の強さは雲から人までの距離で決まる（stormDbuv） */
  storm: false,
  stormRate: 30,
  stormP: 260,
  buzz: false,
  buzzDbuv: 45,
  buzzDeg: 50,
  ant: 'bar',
  antDeg: 90,
  wall: 'out',
  area: 'resid',
  ifbw: 6000,
  agc: 0.3,
  det: 'env',
  sb: 'sync',
  tune: 0,
  d: 0,
});

/**
 * 「海を越える」の海岸 [km, km] を返す。その時の A 局と人の間に、それぞれの側に間の 1/4（10 km まで）の陸を残して決める。
 * 大地か場面を選んだときに決めて保ち、人や局を動かしても作り直さない
 */
export function makeCoast(st: Setup): [number, number] {
  const lo = Math.min(st.pa, st.pl),
    hi = Math.max(st.pa, st.pl),
    a = Math.min(10, (hi - lo) / 4);
  return [lo + a, hi - a];
}

/** 地面の区間 [位置 km の始め, 終わり, 大地] */
export type Span = readonly [number, number, GroundKey];

/** 地面の区間を返す。「海を越える」は、A 局の側と受信する人の側に陸を置き、間を海にする。計算と景色は同じ区間を使う */
export function groundSpans(st: Setup): Span[] {
  if (st.ground !== 'cross') return [[0, Number.POSITIVE_INFINITY, st.ground]];
  const [c0, c1] = st.coast || makeCoast(st);
  return [
    [0, c0, 'land'],
    [c0, c1, 'sea'],
    [c1, Number.POSITIVE_INFINITY, 'land'],
  ];
}

/** 位置 p [km] を含む区間（見つからなければ最後の区間） */
export const spanAt = (spans: readonly Span[], p: number): Span =>
  spans.find(([a, b]) => p >= a && p < b) ?? spans[spans.length - 1];

/** 位置 p [km] の大地を返す */
export const groundAt = (st: Setup, p: number): GroundKey => spanAt(groundSpans(st), p)[2];

/**
 * 位置 p0 と p1 の間の大地を返す。区間が 1 つなら大地の鍵、2 つ以上なら groundWaveMixed に渡す区間の並び（p0 から p1 へ）
 */
export function groundOf(st: Setup, p0: number, p1: number): GroundKey | Section[] {
  const lo = Math.min(p0, p1),
    hi = Math.max(p0, p1),
    spans = groundSpans(st);
  const s: Section[] = spans
    .map(([a, b, g]) => ({ km: Math.min(b, hi) - Math.max(a, lo), ground: g }))
    .filter((x) => x.km > 1e-6);
  if (!s.length) return spanAt(spans, lo)[2];
  if (s.length === 1) return s[0].ground as GroundKey;
  return p0 > p1 ? s.reverse() : s;
}

/** 地上波 [dBµV/m] を返す。gr が区間の並びなら Millington（d は使わない）、大地の鍵なら距離 d [km] */
export const gWave = (fk: number, gr: GroundKey | readonly Section[], d: number, pkW: number): number =>
  typeof gr === 'string' ? groundWave(fk, d, gr, { pkW }) : groundWaveMixed(fk, gr, { pkW });

/** 空電の強さの基準。陸の 160 km で 67 dBµV/m（場面「夏の雷」の値） */
export const STORM_REF = { km: 160, dBuV: 67 } as const;
/** 雷雲の広がりの目安 [km]。これより近くはこの距離とみる */
const STORM_NEAR = 20;

/**
 * 空電の強さ [dBµV/m]（主な放電 1 つの尖頭値、9 kHz の帯域、建物の外）を返す。雷を送信所とみなし、雲から人までの地上波の減り方で弱める。
 * STORM_REF を基準にする。雷雲は広がりがあるので、20 km より近くは 20 km とみる。
 * 間の大地が 2 つ以上の区間（海を越える）なら、各区間の長さを同じ比で延ばして 20 km にする（海と陸の割合は変えない）
 */
export function stormDbuv(st: Setup): number {
  const d = Math.abs(st.stormP - st.pl),
    r = Math.max(STORM_NEAR, d),
    gr = groundOf(st, st.stormP, st.pl),
    path = typeof gr === 'string' || d >= STORM_NEAR ? gr : gr.map((x) => ({ ...x, km: (x.km * r) / d }));
  return STORM_REF.dBuV + gWave(st.f, path, r, 1) - groundWave(st.f, STORM_REF.km, 'land', { pkW: 1 });
}

/** 中波の上端 [kHz] */
const TOP_KHZ = 1602;

/** C 局の周波数 [kHz] を返す。9 kHz 上、上端（1602 kHz）では 9 kHz 下 */
export const cFreq = (st: Setup): number => (st.f + 9 <= TOP_KHZ ? st.f + 9 : st.f - 9);

/** linkOf に渡す形を返す */
export function linkArgs(st: Setup): ReceptionInput {
  return {
    fkHz: st.f,
    pkW: st.pkW,
    dKm: st.d,
    ground: groundOf(st, st.pa, st.pl),
    jst: st.hour,
    month: st.month,
    area: st.area,
    ant: st.ant,
    antDeg: st.antDeg,
    deg: st.deg,
    /* 外に張ったワイヤは建物の外の線なので、建物で弱まらない */
    wall: st.ant === 'wire' ? 'out' : st.wall,
    intf: [
      {
        fkHz: st.f,
        pkW: st.b.pkW,
        dKm: st.b.d,
        ground: groundOf(st, st.b.p, st.pl),
        deg: st.b.deg,
        src: st.b.src,
        dHz: st.b.dHz,
      },
      {
        fkHz: cFreq(st),
        pkW: st.c.pkW,
        dKm: st.c.d,
        ground: groundOf(st, st.c.p, st.pl),
        deg: st.c.deg,
        src: st.c.src,
      },
    ],
    sferics: st.storm ? { rate: st.stormRate, dBuV: stormDbuv(st) } : { rate: 0, db: 20 },
    buzz: st.buzz ? { dBuV: st.buzzDbuv, hz: 50, sharp: 0.6, deg: st.buzzDeg } : null,
    rx: {
      ifbw: st.ifbw,
      agc: st.agc,
      det: st.det === 'sync' ? st.sb : 'env',
      tune: st.tune,
      m: st.m,
      bw: st.bw,
      comp: st.comp,
      limit: st.limit,
      compTarget: st.compTarget,
      agcRange: AGC_RANGE,
    },
  };
}

/** 条件から求めた、芯の条件と景色の数 */
export interface Solved {
  params: ReceptionParams;
  info: ReceptionInfo;
  est: Estimate;
  /**
   * 信号の側から見た雑音の強さ [dBµV/m]（e0 + est.sideNoise）。外の雑音・受信機の雑音・家電・雷の平均を IF の等価雑音帯域で足し、
   * A 局の搬送波が受ける利得（建物・A 局の向きのアンテナの利得・同調のずれ）で割って、建物の外・無指向のアンテナの電界強度に直した値。
   * 数値の電界強度・届く範囲の図・受ける電波の強さの図・時刻のグラフは、この物差しで雑音を描く（電界強度との差が CNR）
   */
  nEff: number;
  /** 時刻による損失 [dB] */
  Lt: number;
  /** 日の出・日の入り・今の地方平均時 [時] */
  sunrise: number;
  sunset: number;
  lmt: number;
}

/** 条件から、芯の条件と景色の数を返す。st の距離（derive）を書き直す。切った混信の局は振幅を 0 にする */
export function solve(st: Setup): Solved {
  derive(st);
  const r = linkOf(linkArgs(st));
  r.params.intf.forEach((x, k) => {
    if (!(k ? st.c.on : st.b.on)) x.a = 0;
  });
  const est = estimate(r.params),
    nEff = r.params.e0 + est.sideNoise,
    lt = hourlyLoss(st.hour, { month: st.month });
  return { params: r.params, info: r.info, est, nEff, Lt: lt.L, sunrise: lt.sunrise, sunset: lt.sunset, lmt: lt.lmt };
}

/** 海の区間 sea の岸（dir < 0 で手前、> 0 で向こう）の、陸の側の km を返す */
export const shore = (sea: Span, dir: number): number => (dir < 0 ? Math.ceil(sea[0]) - 1 : Math.ceil(sea[1]));

/**
 * 塔の位置 v [km] を返す。塔は海の上に立てない（FM と同じ）。海の中なら近いほうの岸へ寄せる。人は海の上（船）にいてもよい。
 * 大地「海」は岸のない海の上の伝わり方を選ぶものなので、塔を動かさない。寄せるのは「海を越える」の有限の海だけ
 */
export function ashore(st: Setup, v: number): number {
  if (groundAt(st, v) !== 'sea') return v;
  const sea = spanAt(groundSpans(st), v);
  if (!Number.isFinite(sea[1])) return v;
  return v - sea[0] <= sea[1] - v ? shore(sea, -1) : shore(sea, 1);
}

/** 3 つの塔を岸へ寄せる */
export function fixAshore(st: Setup): void {
  st.pa = ashore(st, st.pa);
  st.b.p = ashore(st, st.b.p);
  st.c.p = ashore(st, st.c.p);
}

/** 位置 [km] を丸める（20 km までは 1 km、200 km までは 5 km、その先は 10 km） */
export const roundPos = (v: number): number =>
  v < 20 ? Math.round(v) : v < 200 ? Math.round(v / 5) * 5 : Math.round(v / 10) * 10;

/** アンテナが無指向か（向きの操作を止める） */
export const isOmni = (st: Setup): boolean => st.ant === 'rod' || st.ant === 'wire';

/** 選ぶものの値と名前 */
export type Choices<V> = readonly (readonly [V, string])[];

export const GROUND_CHOICES: Choices<GroundChoice> = [
  ['land', '陸'],
  ['wet', '湿った陸'],
  ['dry', '乾いた陸'],
  ['sea', '海'],
  ['city', '都市'],
  ['cross', '海を越える'],
];
export const ANT_CHOICES: Choices<AntennaKey> = [
  ['bar', '小さなバー'],
  ['barL', '大きなバー'],
  ['rod', 'ロッド'],
  ['loop', 'ループ'],
  ['wire', '外のワイヤ'],
];
/** 受信の場所（建物） */
export const WALL_CHOICES: Choices<WallKey> = [
  ['out', '屋外'],
  ['wood', '木造'],
  ['rc', '鉄筋の窓ぎわ'],
  ['rcDeep', '鉄筋の奥'],
];
export const DET_CHOICES: Choices<Setup['det']> = [
  ['env', '包絡線'],
  ['sync', '同期'],
];
/** AGC の時定数 [s]。0 は止める */
export const AGC_CHOICES: Choices<number> = [
  [0.1, '速い'],
  [0.3, 'ふつう'],
  [1, '遅い'],
  [0, 'なし'],
];
export const SB_CHOICES: Choices<Sideband> = [
  ['sync', '両側'],
  ['usb', '上側'],
  ['lsb', '下側'],
];
/** 季節（月） */
export const MONTH_CHOICES: Choices<number> = [
  [1, '冬（1 月）'],
  [7, '夏（7 月）'],
];
/** 人工雑音（場所） */
export const AREA_CHOICES: Choices<AreaKey> = [
  ['city', '都市'],
  ['resid', '住宅地'],
  ['rural', '田園'],
  ['quiet', '静かな田園'],
];
/** 放送局の自動音量の目標 */
export const TARGET_CHOICES: Choices<number> = [
  [0.3, 'ふつう'],
  [0.5, '高め'],
];

/** 検波の方式の名前（同期は側波帯も添える） */
export const detName = (st: Setup): string =>
  st.det === 'env' ? '包絡線' : { sync: '同期', usb: '同期・上側', lsb: '同期・下側' }[st.sb];
