/**
 * マスクの板の表（DOM に依存しない）。計算に使う透過率（mask.ts）をそのまま引くので、
 * 格子の向き・本数・読み込んだ画像の形は計算と同じになる。行は上から、x は右
 */
import { keyOf, type Mask, rasterize, type Scope } from './mask';

/** 板の外の縁（開口の半径を 1）。画像のまま使うマスクでは正方形の半分の辺 */
export const RIM = 1.1;
/** 画像の正方形をそのまま開口にするマスク */
export const isWhole = (m: Mask): boolean => m.kind === 'image' && !!m.whole;
const OPEN: Scope = { obs: 0, vanes: 0, vw: 0 };
const unit = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** 最後に作った物を 1 つだけ取っておく。鍵が変わったら作り直す */
export function keepLast<T>(): (key: string, make: () => T) => T {
  let k: string | null = null,
    v: T;
  return (key, make) => {
    if (key !== k) {
      v = make();
      k = key;
    }
    return v;
  };
}

/** 開口の半径（マスクの図の CSS の px）。光の通り道の正面図も同じ細かさの表を縮めて使う */
export const MASK_R = 60;

export interface Plate {
  /** 開口の直径の画素数 */
  n: number;
  /** 縁までを含む表の 1 辺 */
  N: number;
  /** マスクだけの透過率（n × n）。鏡筒の副鏡とスパイダーは含まない */
  t: Float32Array;
  /** 板のある割合（N × N） */
  solid: Float32Array;
}

function plate(sc: Scope, m: Mask, n: number): Plate {
  const o = Math.ceil((n * (RIM - 1)) / 2) + 1,
    N = n + 2 * o,
    /* トライ・バーティノフは、扇の中の区切りが中央遮蔽で変わる */
    t = rasterize(n, m.kind === 'tri' ? { ...OPEN, obs: sc.obs } : OPEN, m),
    solid = new Float32Array(N * N),
    whole = isWhole(m);
  for (let j = 0, q = 0; j < N; j++) {
    const y = (j + 0.5 - N / 2) * 2,
      J = j - o;
    for (let i = 0; i < N; i++, q++) {
      const x = (i + 0.5 - N / 2) * 2,
        /* 中心からの距離（開口の半径は n） */
        r = whole ? Math.max(Math.abs(x), Math.abs(y)) : Math.sqrt(x * x + y * y),
        e = unit((RIM * n - r) / 2 + 0.5);
      const I = i - o,
        inside = I >= 0 && I < n && J >= 0 && J < n;
      if (e) solid[q] = e * (inside ? 1 - t[J * n + I] : 1);
    }
  }
  return { n, N, t, solid };
}

const plates = keepLast<Plate>(),
  mouths = keepLast<Float32Array>();
/** 開口 n 画素の板。マスクの図と光の通り道の正面図で同じ表を使う */
export const plateOf = (sc: Scope, m: Mask, n: number): Plate => plates(keyOf([sc, m, n]), () => plate(sc, m, n));
/** 鏡筒の口の透過率（n × n）。副鏡とスパイダーに隠れる所が 0。鏡筒の口を使わないマスクは全部 1 */
export const mouthOf = (sc: Scope, m: Mask, n: number): Float32Array => {
  const own = m.kind === 'jwst' || isWhole(m);
  return mouths(keyOf([sc, own, n]), () =>
    own ? new Float32Array(n * n).fill(1) : rasterize(n, sc, { ...m, kind: 'none' }),
  );
};
