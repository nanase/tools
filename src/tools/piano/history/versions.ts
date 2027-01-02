import { PIECES } from '../score';

/** ピアノの音のバージョン（音を計算するコードは public/piano-history/<id>/ の 3 つのファイル） */
export interface Version {
  id: string;
  /** 公開した日 */
  date: string;
  name: string;
  /** 当時の部屋と、聴く位置 [m] の初期値 */
  room: string;
  dist: number;
  /** ほかのバージョンと同じ音量の設定で鳴らすための差 [dB]（当時の初期値の差と、当時の音の段の倍率） */
  level: number;
  /** リミッタの後ろで下げる量 [dB] */
  trim: number;
  /** 予定だけを消す指示（一時停止）があるか */
  cancel: boolean;
  /** 響板の表（public/piano/<大きさ>.bin）を読むか */
  bin: boolean;
  /** このバージョンから弾けるようになった曲（../score.ts の PIECES の v） */
  adds: readonly string[];
}
/** 音量の初期値 [dB] */
export const VOL0 = -11;
export const VERSIONS: readonly Version[] = [
  {
    id: 'v1',
    date: '2026-10-07',
    name: '最初の音',
    room: 'small',
    dist: 8,
    level: 1,
    trim: 0,
    cancel: false,
    bin: false,
    adds: ['bwv846', 'gymno1', 'moon1', 'moon2', 'moon3'],
  },
  {
    id: 'v2',
    date: '2026-10-13',
    name: 'やわらかいフェルト',
    room: 'small',
    dist: 8,
    level: 1,
    trim: 0,
    cancel: false,
    bin: false,
    adds: ['gymno2', 'gymno3', 'gnoss1', 'gnoss2', 'gnoss3'],
  },
  {
    id: 'v3',
    date: '2026-12-02',
    name: '強く打った低音',
    room: 'small',
    dist: 4.5,
    level: 0,
    trim: 0,
    cancel: true,
    bin: false,
    adds: ['fantaisie', 'campanella', 'jeux', 'arabesque1', 'chaconne'],
  },
  {
    id: 'v4',
    date: '2026-12-23',
    name: '低音の作り直し',
    room: 'small',
    dist: 4.5,
    level: 0,
    trim: -1,
    cancel: true,
    bin: false,
    adds: [],
  },
  {
    id: 'v5',
    date: '2027-01-01',
    name: '響板の作り直し',
    room: 'small',
    dist: 4.5,
    level: -4,
    trim: -1,
    cancel: true,
    bin: true,
    adds: [],
  },
  {
    id: 'v6',
    date: '2027-01-02',
    name: '聴く位置と強弱',
    room: 'small',
    dist: 2.5,
    level: -4,
    trim: -1,
    cancel: true,
    bin: true,
    adds: [],
  },
];

const firstOf = (piece: string): number => VERSIONS.findIndex((v) => v.adds.includes(piece));
/** どれかのバージョンで弾ける曲。「ピアノ」に足しただけの曲は、次のバージョンを足すまで出さない */
export const HISTORY_PIECES = PIECES.filter((p) => firstOf(p.v) >= 0);
/** 曲の弾き方を借りるバージョン。当時なかった曲は、その曲を弾ける一番古いバージョンの弾き方にする */
export function playedBy(ver: string, piece: string): string | undefined {
  const first = firstOf(piece);
  return first < 0
    ? undefined
    : VERSIONS[
        Math.max(
          first,
          VERSIONS.findIndex((v) => v.id === ver),
        )
      ].id;
}
/** 再生位置の目盛りに使うテンポのバージョン（すべての曲を弾ける一番古いもの）。バージョンを替えても目盛りは動かない */
export const LINE_VERSION = VERSIONS[Math.max(...HISTORY_PIECES.map((p) => firstOf(p.v)))].id;
