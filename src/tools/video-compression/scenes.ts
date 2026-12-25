/** 映像の大きさ・場面・条件の値。絵の読み込みは clips.ts */
import { mulberry32 } from '@lib/num/rng';
import { MB, type Method, newPic, type Pic } from './codec';
import SIZES from './sizes.json';

export const W = 480,
  H = 272,
  /** コマ数と、1 秒のコマ数 */
  N = 40,
  FPS = 15,
  COLS = W / MB,
  ROWS = H / MB;
/** 圧縮前（RGB 各 8 ビット）の 1 コマのバイト数 */
export const RAW = W * H * 3;

/** 量子化の幅と、I フレームの間隔 */
export const STEPS = [8, 14, 26, 44] as const,
  GOPS = [5, 10, 20, 40] as const;
export const STEP0 = 14,
  GOP0 = 10;

/** 素材の映像（clip/<名前>.webp）。出典は SOURCES.md */
export type ClipId = 'loco' | 'wolf' | 'sheep' | 'snow' | 'rapids' | 'air' | 'bison';
/** 素材のコマ数。1 枚の画像に横 5 コマずつ並べてある */
export const CLIP_N: Readonly<Record<ClipId, number>> = {
  loco: 40,
  wolf: 40,
  sheep: 40,
  snow: 40,
  rapids: 40,
  air: 40,
  bison: 20,
};
export const PER_ROW = 5;

export type SceneId = 'loco' | 'wolf' | 'sheep' | 'snow' | 'rapids' | 'air' | 'cut' | 'dark';
export interface Scene {
  v: SceneId;
  name: string;
  note: string;
  clips: readonly ClipId[];
}
export const SCENES: readonly Scene[] = [
  { v: 'loco', name: '走る機関車', note: 'カメラは固定。機関車だけが動きます', clips: ['loco'] },
  { v: 'wolf', name: '横へ動くカメラ', note: 'オオカミを追って画面の全体がずれます', clips: ['wolf'] },
  { v: 'sheep', name: '休むヒツジ', note: 'ほとんど動きがありません', clips: ['sheep'] },
  { v: 'snow', name: '降る雪', note: '細かい雪だけが動きます', clips: ['snow'] },
  { v: 'rapids', name: '急流', note: '水面の模様が形を変え続けます', clips: ['rapids'] },
  { v: 'air', name: '空から見た崖', note: '飛びながら撮り、近い所ほど大きくずれます', clips: ['air'] },
  { v: 'cut', name: '場面の切り替わり', note: '途中で別の場面に変わります', clips: ['loco', 'bison'] },
  { v: 'dark', name: '暗い場面のノイズ', note: '機関車の映像を暗くしてノイズを足しています', clips: ['loco'] },
];
export const SCENE0: SceneId = 'wolf';
export const sceneOf = (v: unknown): Scene | undefined => SCENES.find((s) => s.v === v);

/** 暗くして、画素ごとに違うノイズを足す。種を決めて毎回同じノイズにする */
function darken(src: readonly Pic[]): Pic[] {
  const rnd = mulberry32(20261225),
    /* 正規分布の表（ボックス＝ミュラー法）。1 画素ごとに、表の中を奇数の歩幅で進む */
    G = Float32Array.from({ length: 8192 }, () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd())),
    lim = (v: number): number => (v < 0 ? 0 : v > 255 ? 255 : v);
  return src.map((p) => {
    const q = newPic(p.w, p.h);
    let at = 0,
      hop = 1;
    const noise = (): number => {
      at = (at + hop) & 8191;
      if (rnd() < 0.01) hop = 1 + 2 * Math.floor(rnd() * 4000);
      return G[at];
    };
    for (let i = 0; i < p.y.length; i++) q.y[i] = lim(14 + p.y[i] * 0.34 + 8 * noise());
    for (let i = 0; i < p.u.length; i++) {
      q.u[i] = lim(131 + (p.u[i] - 128) * 0.35 + 3 * noise());
      q.v[i] = lim(126 + (p.v[i] - 128) * 0.35 + 3 * noise());
    }
    return q;
  });
}
/** 素材から場面のコマを組む。clips は Scene.clips と同じ順 */
export function compose(v: SceneId, clips: readonly (readonly Pic[])[]): readonly Pic[] {
  const [a, b] = clips;
  if (v === 'cut') return [...a.slice(20, 34), ...b.slice(0, 20), ...a.slice(34, 40)];
  return v === 'dark' ? darken(a) : a;
}

type Table = Readonly<Record<SceneId, Readonly<Record<Method, readonly (readonly number[])[]>>>>;
/** 先に計算した場面の大きさ（バイト）。scripts/video-compression-sizes.ts が作る */
export function sizeOf(v: SceneId, m: Method, step: number, gop: number): number {
  const s = STEPS.indexOf(step as (typeof STEPS)[number]),
    g = GOPS.indexOf(gop as (typeof GOPS)[number]),
    row = (SIZES as Table)[v][m][s];
  /* コマごとに書くなら、I フレームの間隔は関わらない */
  return m === 'intra' ? row[0] : row[g];
}
/** 表の最大の大きさ。一覧のバーの長さは、条件を替えても比べられるようにこの値で決める */
export const MAX_SIZE = Math.max(
  ...Object.values(SIZES as Table).flatMap((v) => Object.values(v).flatMap((m) => m.flat())),
);
