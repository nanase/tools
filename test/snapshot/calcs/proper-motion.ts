/**
 * proper-motion の計算の固定。format（星の表のバイト配置の定数・天の川の格子・銀河座標への回転）・
 * model（星の表の読み込み・年ごとの位置と向きと等級・全星の一括計算・北極・速さの分解）・
 * fixed（しくみの図に使う 17 星の表）を通す。星の表は場面の中で 40 星ぶんのバイト列を作って読む。
 * 対象外: client・how・view・steps・Theory・描画
 */
import { FIXED } from '../../../src/lib/cards/shared/proper-motion-fixed';
import { BV_Q, FAR, GAL, MAG_Q, MAG0, MW_H, MW_STEP, MW_W, REC, V_Q } from '../../../src/tools/proper-motion/format';
import {
  angDeg,
  decode,
  dirAt,
  fillAt,
  KMS,
  LY,
  magAt,
  NOW,
  poleAt,
  posAt,
  speeds,
  Y_SPAN,
  YMAX,
  YMIN,
} from '../../../src/tools/proper-motion/model';
import type { Scenes } from '../support';

const scenes: Scenes = {};

/** 格納する 1 星の値 */
interface Rec {
  ra: number;
  de: number;
  mag: number;
  bv: number;
  /** pc。0 なら距離不明 */
  d: number;
  v: [number, number, number];
  con: number;
}

/** 決まった式で作る 40 星（距離不明を 5 個ごとに混ぜ、両極と赤経の端も含める） */
const recs = (): Rec[] =>
  Array.from({ length: 40 }, (_, i) => ({
    ra: (i * 137.5) % 360,
    de: i === 0 ? 90 : i === 1 ? -90 : ((i * 53) % 170) - 85,
    mag: -1.4 + i * 0.17,
    bv: -0.4 + (i % 9) * 0.25,
    d: i % 5 === 4 ? 0 : 2 + i ** 2 * 1.3,
    v: [Math.sin(i) * 0.05, Math.cos(i * 2) * 0.04, (i % 7) * 0.01 - 0.03],
    con: i % 12,
  }));

/** format.ts の表のとおりにバイト列へ書く */
const encode = (rs: Rec[]): ArrayBuffer => {
  const buf = new ArrayBuffer(rs.length * REC),
    dv = new DataView(buf);
  rs.forEach((r, i) => {
    const o = i * REC;
    dv.setUint16(o, Math.round((r.ra / 360) * 65536) % 65536, true);
    dv.setInt16(o + 2, Math.round((r.de / 90) * 32767), true);
    dv.setUint8(o + 4, Math.round((r.mag - MAG0) / MAG_Q));
    dv.setInt8(o + 5, Math.round(r.bv / BV_Q));
    dv.setUint16(o + 6, r.d ? Math.round((Math.log10(r.d) / 4) * 65535) : 0, true);
    for (let k = 0; k < 3; k++) dv.setInt16(o + 8 + k * 2, Math.round(r.v[k] * V_Q), true);
    dv.setUint8(o + 14, r.con);
  });
  return buf;
};

scenes['format/定数'] = () => ({ REC, MAG0, MAG_Q, BV_Q, V_Q, FAR, MW_STEP, MW_W, MW_H, GAL });
scenes['format/GAL は回転行列'] = () => {
  const dot = (a: readonly number[], b: readonly number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  return {
    直交: [dot(GAL[0], GAL[1]), dot(GAL[0], GAL[2]), dot(GAL[1], GAL[2])].map((v) => Math.round(v * 1e8) / 1e8),
    長さ: GAL.map((r) => dot(r, r)),
  };
};
scenes['fixed/FIXED'] = () => FIXED;

scenes['model/定数'] = () => ({ NOW, Y_SPAN, YMIN, YMAX, KMS, LY });
scenes['model/decode'] = () => {
  const s = decode(encode(recs()));
  return { ...s };
};
scenes['model/decode 境目'] = () => ({
  空: decode(new ArrayBuffer(0)).n,
  端数あり: decode(new ArrayBuffer(REC * 3 + 7)).n,
  一星: ((s) => ({ n: s.n, p: s.p, v: s.v, d: s.d, known: s.known, mag: s.mag, con: s.con }))(
    decode(encode([{ ra: 0, de: 0, mag: 0, bv: 0, d: 10, v: [0.01, 0, 0], con: 3 }])),
  ),
  不明の距離: ((s) => ({ d: s.d, known: s.known, p: s.p }))(
    decode(encode([{ ra: 90, de: 0, mag: 5, bv: 1, d: 0, v: [0, 0, 0], con: 0 }])),
  ),
  最大値: ((s) => ({ mag: s.mag, bv: s.bv, con: s.con, d: s.d }))(
    decode(encode([{ ra: 359, de: 89, mag: 11, bv: -3, d: 9000, v: [0, 0, 0], con: 255 }])),
  ),
});
scenes['model/posAt と dirAt'] = () => {
  const s = decode(encode(recs()));
  const years = [-100000, -10000, 1000, 2000, 2026, 5000, 100000];
  return {
    pos: [0, 5, 13, 24].map((i) => years.map((y) => posAt(s, i, y))),
    dir: [0, 5, 13, 24].map((i) => years.map((y) => dirAt(s, i, y))),
    単位ベクトル: years.map((y) => Math.hypot(...dirAt(s, 7, y))),
  };
};
scenes['model/magAt'] = () => {
  const s = decode(encode(recs()));
  return [0, 3, 9, 20, 33].map((i) => [-100000, 0, 2026, 50000].map((y) => magAt(s, i, y)));
};
scenes['model/angDeg'] = () => {
  const x: [number, number, number] = [1, 0, 0],
    y: [number, number, number] = [0, 1, 0];
  return {
    直角: angDeg(x, y),
    同じ: angDeg(x, x),
    反対: angDeg(x, [-1, 0, 0]),
    斜め: angDeg(x, [Math.SQRT1_2, Math.SQRT1_2, 0]),
    丸めの誤差: angDeg([0.6, 0.8, 1e-17], [0.6, 0.8, 0]),
    ほぼ同じ: angDeg([Math.cos(1e-3), Math.sin(1e-3), 0], [1, 0, 0]),
  };
};
scenes['model/fillAt'] = () => {
  const s = decode(encode(recs())),
    out = new Float64Array(s.n * 3),
    mag = new Float32Array(s.n);
  const r: Record<string, unknown> = {};
  for (const y of [-50000, 2026, 30000]) {
    fillAt(s, y, out, mag);
    r[`y ${y}`] = { out: out.slice(), mag: mag.slice() };
  }
  fillAt(s, 2000, out, mag);
  r.個別と一致 = [0, 11, 39].map((i) => ({
    向き: [out[i * 3], out[i * 3 + 1], out[i * 3 + 2]],
    向き個別: dirAt(s, i, 2000),
    等級差: Math.abs(mag[i] - magAt(s, i, 2000)) < 1e-6,
  }));
  return r;
};
scenes['model/poleAt'] = () => [-100000, -26000, -10000, 0, 2000, 2026, 5000, 13000, 26000, 100000].map(poleAt);
scenes['model/speeds'] = () => {
  const kms = KMS;
  return {
    視線だけ: speeds([10, 0, 0], [kms * 20, 0, 0]),
    横だけ: speeds([10, 0, 0], [0, kms * 30, 0]),
    近づく: speeds([0, 5, 0], [0, -kms * 15, 0]),
    斜め: speeds([3, 4, 0], [kms * 3, kms * 4, kms * 12]),
    固定の星: FIXED.map(([name, p, v]) => [name, speeds([p[0], p[1], p[2]], [v[0], v[1], v[2]])]),
  };
};

export default scenes;
