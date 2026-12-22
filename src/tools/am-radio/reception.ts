/** 局・受信の場所・時刻から、芯（Link）に渡す条件と、電界強度などの値を作る。DOM に依存しない */
import { type GroundSpec, groundWave, groundWaveMixed, type Section } from './ground-wave';
import { type IntfSpec, type LinkInput, MAX_INTF, type PathSpec } from './link';
import { ANTENNAS, type AntennaKey, type AreaKey, type Budget, budget, WALLS, type WallKey } from './noise';
import { type SkyWave, skyHops, skyWave } from './sky-wave';

/** 混信の局 */
export interface StationInput {
  fkHz?: number;
  pkW?: number;
  /** 局から受信する人までの距離 [km]（ground が区間の並びなら、区間の和を使う） */
  dKm: number;
  /** 大地の鍵か電気定数か、送信側からの区間の並び */
  ground?: GroundSpec | readonly Section[];
  tower?: number;
  /** 来る向き [度] */
  deg?: number;
  /** 番組の音源の id */
  src?: string;
  /** 周波数のずれ [Hz] */
  dHz?: number;
  /** 揺らがない成分の位相 [rad] */
  ph?: number;
  /** 変調度 */
  m?: number;
}

/** 雷の空電。dBuV は主な放電 1 つの尖頭値（9 kHz の帯域、建物の外の電界強度 [dBµV/m]）。dBuV がなければ db（e0 との比）を使う */
export interface SfericsInput {
  rate: number;
  dBuV?: number;
  db?: number;
}

/** 家電の雑音。dBuV は 9 kHz の帯域の平均（受信機の所の電界強度 [dBµV/m]。建物で弱まらない）。dBuV がなければ db を使う */
export interface BuzzInput {
  dBuV?: number;
  db?: number;
  hz?: number;
  sharp?: number;
  deg?: number;
}

/** 局・受信の場所・時刻 */
export interface ReceptionInput {
  /** 聴きたい局の周波数 [kHz]（省くと 954） */
  fkHz?: number;
  pkW?: number;
  dKm: number;
  ground?: GroundSpec | readonly Section[];
  tower?: number;
  /** 日本の標準時 [時]（省くと 12） */
  jst?: number;
  /** 月（省くと 1） */
  month?: number;
  /** 経路の中点の緯度・経度（省くと日本の中ほど） */
  lat?: number;
  lon?: number;
  area?: AreaKey;
  ant?: AntennaKey;
  /** アンテナの向き [度]（省くと 90） */
  antDeg?: number;
  /** 聴きたい局の来る向き [度] */
  deg?: number;
  /** 建物の鍵か、弱まり [dB] */
  wall?: WallKey | number;
  intf?: readonly StationInput[];
  sferics?: SfericsInput | null;
  buzz?: BuzzInput | null;
  /** 受信機・送信の条件（そのまま params に入れる） */
  rx?: LinkInput;
}

/** 1 局の電界強度 [dBµV/m] */
export interface Field {
  /** 地上波 */
  Eg: number;
  /** 空間波 */
  Es: number;
  /** 合計（電力で足す） */
  E: number;
  /** 距離 [km] */
  d: number;
  sky: SkyWave;
}

/** 芯に渡す、混信の局 */
export type IntfParams = Pick<IntfSpec, 'a' | 'off' | 'ph' | 'fade' | 'rate' | 'deg' | 'm'> & { src: string };

/** 芯に渡す条件（Link.set と estimate・measure にそのまま渡せる） */
export interface ReceptionParams extends LinkInput {
  e0: number;
  paths: PathSpec[];
  deg: number;
  cnr: number;
  rxcnr: number;
  wall: number;
  ant: { kind: string; deg: number };
  intf: IntfParams[];
  sferics: { rate: number; db?: number };
  buzz: (Omit<BuzzInput, 'dBuV'> & { db?: number }) | null;
}

/** 電界強度・雑音・混信の局の値 */
export interface ReceptionInfo extends Field {
  e0: number;
  noise: Budget;
  /** 雷の空電（芯の db と、電界強度 dBuV）。雷がなければ null */
  sferics: { rate: number; db?: number; dBuV: number } | null;
  buzz: (Omit<BuzzInput, 'dBuV'> & { db?: number; dBuV: number }) | null;
  intf: { E: number; Eg: number; Es: number; a: number; off: number }[];
}

/** 局から受信する人までの電界強度を返す */
function fieldOf(x: StationInput, f: number, base: { jst: number; month: number; lat?: number; lon?: number }): Field {
  const fk = x.fkHz ?? f,
    sections = Array.isArray(x.ground) ? (x.ground as readonly Section[]) : null,
    g = sections
      ? groundWaveMixed(fk, sections, { pkW: x.pkW, tower: x.tower })
      : groundWave(fk, x.dKm, (x.ground as GroundSpec | undefined) ?? 'land', { pkW: x.pkW, tower: x.tower });
  const d = sections ? sections.reduce((a, b) => a + b.km, 0) : x.dKm,
    k = skyWave(fk, d, { ...base, pkW: x.pkW, tower: x.tower });
  return { Eg: g, Es: k.E, E: 10 * Math.log10(10 ** (g / 10) + 10 ** (k.E / 10)), d, sky: k };
}

/** 電界強度 dBuV を、e0 との比 db に直す。dBuV がなければそのまま返す */
function relative<T extends { dBuV?: number; db?: number }>(
  x: T | null | undefined,
  e0: number,
): Omit<T, 'dBuV'> | null | undefined {
  if (!x) return x;
  const { dBuV, ...y } = x;
  return Number.isFinite(dBuV) ? { ...y, db: (dBuV as number) - e0 } : y;
}

/**
 * 局・受信の場所・時刻から、Link.set に渡す条件 params と、電界強度などの値 info を返す。
 * 基準の電界強度 e0 は、地上波と空間波の強いほう。空間波は 1 ホップ・2 ホップに分け、fade 1、rate 0.06・0.11 Hz で揺らす。
 * 雷と家電の強さは、電界強度 [dBµV/m] で渡せば中で e0 との比（芯の db）に直す
 */
export function linkOf(s: ReceptionInput): { params: ReceptionParams; info: ReceptionInfo } {
  const f = s.fkHz ?? 954,
    base = { jst: s.jst ?? 12, month: s.month ?? 1, lat: s.lat, lon: s.lon };
  const me = fieldOf(s, f, base),
    e0 = Math.max(me.Eg, me.Es),
    wall = typeof s.wall === 'string' ? WALLS[s.wall].db : s.wall || 0;
  const paths: PathSpec[] = [{ a: 10 ** ((me.Eg - e0) / 20), us: 0, ph: 0, fade: 0, rate: 0 }];
  skyHops(me.d).forEach((h, i) => {
    paths.push({ a: 10 ** ((me.Es + h.db - e0) / 20), us: h.us, ph: 1.3 + 2.1 * i, fade: 1, rate: 0.06 + 0.05 * i });
  });
  const nz = budget(e0, { fkHz: f, jst: base.jst, month: base.month, area: s.area, ant: s.ant });
  const stations = (s.intf || []).slice(0, MAX_INTF).map((x, i) => {
    const r = fieldOf(x, f, base),
      fr = 10 ** (r.Es / 10) / (10 ** (r.Es / 10) + 10 ** (r.Eg / 10));
    const spec: IntfParams = {
      a: 10 ** ((r.E - e0) / 20),
      off: ((x.fkHz ?? f) - f) * 1000 + (x.dHz || 0),
      ph: x.ph ?? 0.7 * i,
      fade: fr,
      rate: 0.07 + 0.03 * i,
      deg: x.deg ?? 0,
      src: x.src ?? 'voice',
      m: x.m ?? 0.8,
    };
    return { spec, field: r };
  });
  const sf = relative(s.sferics, e0) ?? { rate: 0, db: 20 },
    bz = relative(s.buzz, e0) ?? null;
  const params: ReceptionParams = {
    e0,
    paths,
    deg: s.deg ?? 0,
    cnr: nz.cnr,
    rxcnr: nz.rxcnr,
    wall,
    ant: { kind: ANTENNAS[s.ant ?? 'bar'].kind, deg: s.antDeg ?? 90 },
    intf: stations.map((x) => x.spec),
    sferics: sf,
    buzz: bz,
    ...s.rx,
  } as ReceptionParams;
  const info: ReceptionInfo = {
    ...me,
    e0,
    noise: nz,
    sferics: sf.rate > 0 ? { ...sf, dBuV: (sf.db as number) + e0 } : null,
    buzz: bz ? { ...bz, dBuV: (bz.db as number) + e0 } : null,
    intf: stations.map(({ spec, field }) => ({ E: field.E, Eg: field.Eg, Es: field.Es, a: spec.a, off: spec.off })),
  };
  return { params, info };
}
