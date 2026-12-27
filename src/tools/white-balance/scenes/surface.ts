/**
 * 写真から作った明暗と色差の地図。写真は public/white-balance/<id>.jpg（800 × 500）で、
 * 場面を初めて選んだときに読み、このリポジトリの JPEG のデコーダで復号する（ブラウザの色の管理に依らない）。
 * 明暗 (R+2G+B)/4 は 800 × 500、材質を見分ける色差（R−G, B−G）は 2 × 2 の平均で 400 × 250 にする。
 * 写真は scripts/white-balance-photos.ts で作る
 */
import { decode } from '@lib/imgfmt/jpeg/decoder';
import type { Mat, Scene } from '../scene';
import { arr, ga, type Spec, sg } from '../spectrum';

const W = 800,
  H = 500;

/** 写真の JPEG のバイト列を返す。試験では setPhotoSource で差し替える */
type PhotoSource = (id: string) => Promise<Uint8Array>;
let source: PhotoSource = async (id) => {
  const r = await fetch(`${import.meta.env.BASE_URL}white-balance/${id}.jpg`);
  if (!r.ok) throw new Error(`${id}.jpg: HTTP ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
};
export function setPhotoSource(s: PhotoSource): void {
  source = s;
}

function planes(id: string, bytes: Uint8Array) {
  const { w, h, rgba } = decode(bytes);
  if (w !== W || h !== H) throw new Error(`${id}.jpg: ${w}×${h}（${W}×${H} のはず）`);
  const light = new Float32Array(W * H),
    red = new Float32Array((W / 2) * (H / 2)),
    blue = new Float32Array((W / 2) * (H / 2));
  for (let i = 0; i < W * H; i++) {
    const r = rgba[i * 4] as number,
      g = rgba[i * 4 + 1] as number,
      b = rgba[i * 4 + 2] as number,
      j = ((i % W) >> 1) + Math.floor(i / (2 * W)) * (W / 2);
    light[i] = (r + 2 * g + b) / 4;
    red[j] = (red[j] as number) + (r - g) / 4;
    blue[j] = (blue[j] as number) + (b - g) / 4;
  }
  return { light, red, blue };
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
 * 写真 photo（public/white-balance/<photo>.jpg）の明暗と色差から陰影、材質の番号、光源色の反射を分離する。
 * 白い基準や発光部は場面ごとに指定し、地図に残る色かぶりを拾わない。
 * 分光反射率を指定する面は、地図に陰影だけを記録しておく。
 * それ以外の面は線形光の色相から分光反射率を引く。
 */
export function surface<T extends Record<string, number | Spec>>(
  photo: string,
  materials: T,
  lift: number,
  mask: (m: Ids<T>, x: number, y: number, light: number, red: number, blue: number) => number | undefined,
): Pick<Scene, 'mats' | 'f' | 'load'> {
  let map: ReturnType<typeof planes> | undefined, loading: Promise<void> | undefined;
  const levels = Object.values(materials).map((m) => (typeof m === 'number' ? m : 1));
  const mats: Record<string, Mat> = { ...materials, ...colors };
  return {
    mats,
    load() {
      /* 失敗したら覚えず、次に選んだときに読み直す */
      loading ??= source(photo)
        .then((b) => {
          map = planes(photo, b);
        })
        .catch((e: unknown) => {
          loading = undefined;
          throw e;
        });
      return loading;
    },
    f(o, x, sy, M) {
      if (!map) throw new Error(`${photo}: 写真を読む前に f を呼んだ`);
      const y = sy - lift;
      const l = sample(map.light, 800, x - 0.5, y - 0.5);
      const dr = sample(map.red, 400, x / 2 - 0.5, y / 2 - 0.5),
        db = sample(map.blue, 400, x / 2 - 0.5, y / 2 - 0.5);
      const id = mask(M as Ids<T>, x, y, l, dr, db);
      if (id !== undefined) {
        o.id = id;
        o.sh = lin(l) / (levels[id] as number);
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
      o.id = levels.length + (Math.round(h * steps) % (6 * steps));
      // 各成分に共通の分は光源色。残る色差は顔料の反射率の幅（約 0.85）に合わせる。
      o.sh = c / 0.85;
      o.sp = lo;
    },
  };
}
