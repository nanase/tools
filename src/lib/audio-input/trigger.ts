/** 波形の表示のトリガ（DOM に依存しない）。オシロスコープとチューナーで使う */

/** トリガのスロープ: 立ち上がり・立ち下がり・両方向（どちら向きでもレベルを横切れば） */
export type Slope = 'up' | 'down' | 'both';

/**
 * トリガの位置を探す。a がレベル lv を slope の向きに横切った点のうち、
 * lo 以上 hi 以下で最も新しいものを、サンプルの番号（小数で補間）で返す。なければ −1。
 * hy（ノイズ除去）: 波形がレベルから hy だけ反対側へ離れるまで、その向きの次のトリガを受け付けない
 */
export function findTrig(a: ArrayLike<number>, lv: number, slope: Slope, hy: number, lo: number, hi: number): number {
  const end = Math.min(a.length - 1, Math.floor(hi)),
    up = slope !== 'down',
    dn = slope !== 'up';
  let armUp = false,
    armDn = false,
    best = -1;
  for (let i = 1; i <= end; i++) {
    const x0 = a[i - 1],
      x1 = a[i];
    if (x0 < lv - hy) armUp = true;
    if (x0 > lv + hy) armDn = true;
    let c = -1;
    if (up && armUp && x0 < lv && x1 >= lv) {
      c = i - 1 + (lv - x0) / (x1 - x0);
      armUp = false;
    } else if (dn && armDn && x0 > lv && x1 <= lv) {
      c = i - 1 + (x0 - lv) / (x0 - x1);
      armDn = false;
    }
    if (c >= lo) best = c;
  }
  return best;
}
