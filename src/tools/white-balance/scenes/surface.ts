/**
 * 写真風の素材から作った明暗と色差の地図。明暗は 800 × 500、材質を
 * 見分ける色差（R−G, B−G）は半分の解像度。初めてその場面を写すときに戻す。
 * 各場面の .txt は明暗 (R+2G+B)/4、R−G、B−G の順に並べた Base64。
 * 各面は 200 × 125 から始め、2 倍に補間した値との差だけを順に記録している。
 */
import type { Mat, Scene } from '../scene';
import { arr, ga, type Spec, sg } from '../spectrum';

function unpack(data: string) {
  const bytes = atob(data);
  let pos = 0;
  function plane(level: number): Float32Array {
    const low = level ? plane(level - 1) : null;
    const w = 200 << level,
      h = 125 << level,
      stride = w >> 1;
    const out = new Float32Array(w * h);
    let skip = 0;
    const step = level === 0 ? 3 : level === 1 ? 6 : 10;
    for (let y = 0; y < h; y++) {
      const dy = y === 0 || y === h - 1 ? 0 : y % 2 ? stride : -stride;
      for (let x = 0; x < w; x++) {
        let v = 0;
        if (skip > 0) skip--;
        else {
          const b = bytes.charCodeAt(pos++);
          // 232 以上は差が 0 の点の連続（今の点を含めて 1〜24 個）。
          if (b >= 232) skip = b - 232;
          else v = (b - 116) * step;
        }
        if (low) {
          const i = (y >> 1) * stride + (x >> 1),
            dx = x === 0 || x === w - 1 ? 0 : x % 2 ? 1 : -1;
          v +=
            (9 * (low[i] as number) +
              3 * ((low[i + dx] as number) + (low[i + dy] as number)) +
              (low[i + dx + dy] as number)) /
            16;
        }
        out[y * w + x] = v;
      }
    }
    return out;
  }
  return { light: plane(2), red: plane(1), blue: plane(1) };
}

/** 座標は画素の中心を整数とする。 */
function sample(a: Float32Array, w: number, x: number, y: number) {
  const u = Math.max(0, Math.min(w - 1.001, x)),
    v = Math.max(0, Math.min(a.length / w - 1.001, y));
  const i = Math.floor(v) * w + Math.floor(u),
    s = u - Math.floor(u),
    t = v - Math.floor(v);
  return (
    (1 - t) * ((1 - s) * (a[i] as number) + s * (a[i + 1] as number)) +
    t * ((1 - s) * (a[i + w] as number) + s * (a[i + w + 1] as number))
  );
}

const linear = Float32Array.from({ length: 256 }, (_, i) => (i < 11 ? i / 3294.6 : ((i + 14.025) / 269.025) ** 2.4));
const lin = (v: number) => linear[Math.max(0, Math.min(255, Math.round(v)))] as number;

/* 赤・黄・緑・青緑・青・紫の反射率。果皮や葉、青い釉薬と同じく、
 * 長波長側の立ち上がりや特定の波長の山で表す。間の色は反射率を混ぜる。 */
const pigments = [
  arr((l) => 0.024 + 0.9 * sg(l, 601, 9) + 0.012 * ga(l, 450, 30)),
  arr((l) => 0.04 + 0.84 * sg(l, 499, 13)),
  arr((l) => 0.08 + 0.69 * ga(l, 540, 29) + 0.34 * sg(l, 712, 10)),
  arr((l) => 0.12 + 0.69 * (1 - sg(l, 573, 16))),
  arr((l) => 0.04 + 0.83 * ga(l, 456, 26)),
  arr((l) => 0.04 + 0.85 * sg(l, 604, 10) + 0.67 * ga(l, 446, 30)),
];
const steps = 32;
const colors: Record<string, Spec> = {};
for (let k = 0; k < pigments.length; k++) {
  const a = pigments[k] as Spec,
    b = pigments[(k + 1) % 6] as Spec;
  for (let i = 0; i < steps; i++) {
    const t = i / steps;
    colors[`h${k * steps + i}`] = arr((_, j) => (1 - t) * (a[j] as number) + t * (b[j] as number));
  }
}

type Ids<T> = Readonly<Record<keyof T, number>>;

/**
 * 地図の明暗と色差から陰影、材質の番号、光源色の反射を分離する。
 * 白い基準や発光部は場面ごとに指定し、地図に残る色かぶりを拾わない。
 * それ以外の面は線形光の色相から分光反射率を引く。
 */
export function surface<T extends Record<string, number>>(
  data: string,
  neutral: T,
  lift: number,
  mask: (m: Ids<T>, x: number, y: number, light: number, red: number, blue: number) => number | undefined,
): Pick<Scene, 'mats' | 'f'> {
  let map: ReturnType<typeof unpack> | undefined;
  const values = Object.values(neutral);
  const mats: Record<string, Mat> = { ...neutral, ...colors };
  return {
    mats,
    f(o, x, sy, M) {
      map ??= unpack(data);
      const y = sy - lift;
      const l = sample(map.light, 800, x - 0.5, y - 0.5);
      const dr = sample(map.red, 400, x / 2 - 0.5, y / 2 - 0.5),
        db = sample(map.blue, 400, x / 2 - 0.5, y / 2 - 0.5);
      const id = mask(M as Ids<T>, x, y, l, dr, db);
      if (id !== undefined) {
        o.id = id;
        o.sh = lin(l) / (values[id] as number);
        o.sp = 0;
        return;
      }
      const g = l - (dr + db) / 4;
      const r = lin(g + dr),
        b = lin(g + db),
        green = lin(g);
      const lo = Math.min(r, green, b),
        hi = Math.max(r, green, b),
        c = hi - lo;
      const h = c === 0 ? 0 : hi === r ? 6 + (green - b) / c : hi === green ? 2 + (b - r) / c : 4 + (r - green) / c;
      o.id = values.length + (Math.round(h * steps) % (6 * steps));
      // 各成分に共通の分は光源色。残る色差は顔料の反射率の幅（約 0.85）に合わせる。
      o.sh = c / 0.85;
      o.sp = lo;
    },
  };
}
