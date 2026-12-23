/**
 * 立体の図の景色（小川・海・木）の形の計算（DOM に依存しない）。守る決まりは次のとおり。
 * - 水の形は、その水の音源（小川・波）の位置だけで決まる。聞き手とほかの音源を動かしても変わらない
 * - 音源を少し動かしたときは、形も少しだけ変わる。場合分けで向きや寄せ方を切り替えない
 * - 木の位置は変えず、水・音源・聞き手・障害物に重なる木だけを縮める
 * 長さの単位 u は図の上の 12 px にあたる長さ [m]。シェーダ（shaders.ts の streamAt と seaAt）は同じ式で描く
 */
import type { Camera } from './camera';
import type { Listener, Obstacle, Place, Placed } from './model';
import type { Plant } from './setting';

/** 小川: 通る点（音源の位置）、上流と下流を横へ寄せる量、曲がりの長さ [m] */
export type Stream = readonly [x: number, y: number, pull: number, bend: number];
/** 波打ちぎわ: 通る点（音源の位置）と、浅瀬の大きさ（0〜1） */
export type Shore = readonly [x: number, y: number, islet: number];

const step = (a: number, b: number, v: number): number => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * 小川は音源を通って図の上下に流れる。音源から離れた所ほど中央へ寄せ、端に置いても流れが見えるようにする。
 * 道筋は場所の広さだけに合わせ、画面の幅によらず同じ所を通す
 */
export const streamsOf = (place: Place, srcs: readonly Placed[]): Stream[] =>
  hasGround(place)
    ? srcs
        .filter((s) => s.sound === 'brook')
        .map((s) => [s.x, s.y, -0.42 * s.x, Math.max(place.d * 0.3, place.w * 0.2)])
    : [];

/** 小川の中心線からの隔たり [u] */
export function streamGap([sx, sy, pull, bend]: Stream, x: number, y: number, u: number): number {
  const d = (y - sy) / bend,
    wave = (v: number): number => Math.sin((v / bend) * 2.4) * 0.09 * bend;
  return (x - sx - pull * (1 - Math.exp(-d * d * 0.35)) - wave(y) + wave(sy)) / u;
}

/** 沖の向き（いつも左上） */
export const SEA_X = -0.459,
  SEA_Y = 0.8884;
/** 1 つの波の音源が作る入り江。沖が正の隔たり [u] で、音源の位置が 0。両脇ほど岸が沖へ退く */
function cove([sx, sy]: Shore, x: number, y: number, u: number): number {
  const dx = (x - sx) / u,
    dy = (y - sy) / u,
    side = (dx * SEA_Y - dy * SEA_X) * 0.45;
  return dx * SEA_X + dy * SEA_Y + 2 - Math.sqrt(4 + side * side);
}
/** 入り江を滑らかにつないだ海。沖が正の隔たり [u] */
const open = (shores: readonly Shore[], x: number, y: number, u: number): number =>
  1.5 * Math.log(shores.reduce((a, s) => a + Math.exp(Math.max(-60, Math.min(60, cove(s, x, y, u) / 1.5))), 0));

/** ほかの波の音源が作る海の中に入った音源には、波の寄せる浅瀬を作る */
export function shoresOf(place: Place, srcs: readonly Placed[], u: number): Shore[] {
  if (!hasSea(place)) return [];
  const at = srcs.filter((s) => s.sound === 'waves').map((s): Shore => [s.x, s.y, 0]);
  return at.map(([x, y]) => [x, y, step(0.6, 3.6, open(at, x, y, u))]);
}
/** 浅瀬の半径 [u] */
export const ISLET = 3;
/** 波打ちぎわからの隔たり [u]（沖が正） */
export function seaAt(shores: readonly Shore[], x: number, y: number, u: number): number {
  if (!shores.length) return -1e5;
  let s = open(shores, x, y, u);
  for (const [sx, sy, k] of shores) {
    const r = ISLET * k,
      d = Math.hypot((x - sx) / u + SEA_X * r, (y - sy) / u + SEA_Y * r) - r + (1 - k) * 3,
      h = Math.max(0, 1.5 - Math.abs(s - d)) / 1.5;
    s = Math.min(s, d) - h * h * 0.375;
  }
  return s;
}

/** 地面に小川と水たまりを描ける場所か */
export const hasGround = (p: Place): boolean => p.walls === undefined;
/** 地面に海を描ける場所か（田んぼの水面には描かない） */
export const hasSea = (p: Place): boolean => hasGround(p) && !p.water;

/** 水の中にいる度合い（0 = 陸、1 = 水の上）。水の上の聞き手と音源は、この大きさの石に乗せる */
export function wetAt(streams: readonly Stream[], shores: readonly Shore[], x: number, y: number, u: number): number {
  let w = step(-1, 1, seaAt(shores, x, y, u) + 1.6);
  for (const s of streams) w = Math.max(w, 1 - step(1.3, 2.7, Math.abs(streamGap(s, x, y, u))));
  return w;
}

/** 木と茂みの大きさ。full は重なる物がないときの半径 [m]、k は縮める割合（0 で消える） */
export function plantSizes(
  plants: readonly Plant[],
  place: Place,
  cam: Camera,
  at: { srcs: readonly Placed[]; lis: Listener; obs: readonly Obstacle[]; head: number },
): { full: number; k: number }[] {
  const u = 12 / cam.k,
    rk = Math.min(place.w, place.d) / 40,
    streams = streamsOf(place, at.srcs),
    shores = shoresOf(place, at.srcs, u),
    near = [...at.srcs, at.lis].map((p) => cam.at(p.x, p.y, at.head));
  return plants.map((p) => {
    const x = (p.x * place.w) / 2,
      y = (p.y * place.d) / 2,
      px = Math.min(p.bush ? 15 : 46, Math.max(p.bush ? 6 : 15, p.r * rk * (p.bush ? 2.5 : 3.2) * cam.k)),
      full = px / cam.k,
      [cx, cy] = cam.at(x, y, (p.bush ? 0.5 : 1.35) * full);
    let k = 1 - step(-10, -7, seaAt(shores, x, y, u));
    for (const s of streams) k *= step(2.4, 4.6, Math.abs(streamGap(s, x, y, u)));
    for (const [a, b] of near) k *= step(0.3, 1.15, (Math.hypot(cx - a, (cy - b) * 0.9) - 22) / px);
    for (const o of at.obs) {
      const d = Math.hypot(Math.max(0, Math.abs(x - o.x) - o.w / 2), Math.max(0, Math.abs(y - o.y) - o.d / 2));
      k *= step(0.1, 0.9, d / full);
    }
    return { full, k };
  });
}
