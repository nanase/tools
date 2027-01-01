/** 「面の振動」の 1 打。音と同じ計算で求めた面の動きを、立体の面と、上から見た小さな図に描く */
import { NR } from './disc';
import type { PieceId } from './pieces';
import { spread } from './plate';
import type { SoundId } from './syn/kit';
import type { Scan } from './syn/scan';

export interface Run {
  id: PieceId;
  sound: SoundId;
  r: number;
  th: number;
  v: number;
  /** 強さを変えても、そのままにする例 */
  fixed?: boolean;
  /** 初めから並べてある例（利用者が叩いたものではない） */
  example?: boolean;
  data: Scan | null;
}

/** 描く高さの基準。初期値の設定で強く叩いたときの、面の高さの最大（単位は計算の中のもの） */
const PEAK: Record<SoundId, number> = {
  k22: 0.08594,
  sn: 0.0028005,
  sno: 0.0034475,
  t1: 0.01512,
  t2: 0.014768,
  fl: 0.0055677,
  hc: 1.774,
  hh: 1.4978,
  ho: 2.3191,
  hp: 0.21592,
  cr: 0.47847,
  rd: 0.10919,
};

/** 時刻 t [s] の、波の数 m × 半径の刻み i の形。計算した範囲の終わりでは 0 へ近づける */
function rowsAt(s: Scan, t: number): Float32Array {
  const x = Math.min(s.N - 1.001, t / s.dt),
    k = Math.floor(x),
    u = x - k,
    w = s.NM * s.NR,
    fade = Math.max(0, Math.min(1, (s.N * s.dt - t) / 0.02));
  return Float32Array.from({ length: w }, (_, i) => (s.p[k * w + i] * (1 - u) + s.p[(k + 1) * w + i] * u) * fade);
}

/** 立体の面へ、基準の高さが gain [mm] になる大きさで書く */
export function fillFace(out: Float32Array, r: Run, s: Scan, t: number, gain: number): void {
  const R = rowsAt(s, t);
  out.fill(0);
  for (let m = 0; m < s.NM; m++) spread(out, m, R, r.th, gain / PEAK[r.sound], m * s.NR);
}

/** 小さな図の一辺 [画素] */
export const MAP = 60;
/** 図の円の中の画素: 配列の位置・半径の刻みとその先の割合・向き */
const CELLS = Array.from({ length: MAP * MAP }, (_, q) => {
  const x = (((q % MAP) + 0.5) / MAP) * 2 - 1,
    y = ((Math.floor(q / MAP) + 0.5) / MAP) * 2 - 1,
    f = (Math.hypot(x, y) / 0.97) * NR,
    i = Math.min(NR - 1, Math.floor(f));
  return { p: q * 4, in: f < NR, i, u: f - i, th: Math.atan2(y, x) };
}).filter((c) => c.in);
const WARM = [255, 138, 76],
  COOL = [77, 163, 238],
  REST = 38;

/** 上から見た図。盛り上がった部分は橙、へこんだ部分は青。2 つの図で色の濃さの基準は同じ */
export function drawMap(cv: HTMLCanvasElement, r: Run, t: number): void {
  const c = cv.getContext('2d');
  if (!c) return;
  const im = c.createImageData(MAP, MAP),
    { data: d } = im,
    s = r.data,
    R = s && rowsAt(s, t);
  for (const q of CELLS) {
    let y = 0;
    if (R && s)
      for (let m = 0; m < s.NM; m++) {
        const o = m * s.NR + q.i;
        y += (R[o] * (1 - q.u) + R[o + 1] * q.u) * Math.cos(m * (q.th - r.th));
      }
    const a = Math.max(-1, Math.min(1, (-7 * y) / PEAK[r.sound])),
      k = Math.abs(a) ** 0.6,
      E = a > 0 ? WARM : COOL;
    for (let j = 0; j < 3; j++) d[q.p + j] = REST + (E[j] - REST) * k;
    d[q.p + 3] = 255;
  }
  c.putImageData(im, 0, 0);
  /* 叩いた場所 */
  c.strokeStyle = '#f2f2ee';
  c.lineWidth = 1.5;
  c.beginPath();
  c.arc(MAP / 2 + Math.cos(r.th) * r.r * MAP * 0.48, MAP / 2 + Math.sin(r.th) * r.r * MAP * 0.48, 3, 0, 7);
  c.stroke();
}
