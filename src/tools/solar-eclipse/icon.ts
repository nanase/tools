/** 日食の一覧に添える、食の最大のときの太陽の形の小さな絵（SVG の文字列） */

export interface IconDisks {
  sun: number;
  moon: number;
  /** 太陽と月の中心の間隔（sun・moon と同じ単位） */
  sep: number;
  /** 月の向き [rad]（天頂が 0、反時計回り） */
  ang: number;
}

/** 太陽の半径（32 × 32 の絵の中） */
const R = 9;
/** 細い部分食でも見えるように残す、光っている所の幅 */
const MIN_LIT = 1.6;

const wrap = (body: string) =>
  `<svg class="se-ico" viewBox="-16 -16 32 32" aria-hidden="true"><rect x="-16" y="-16" width="32" height="32" rx="6"/>${body}</svg>`;

export function eclipseIcon(kind: 'total' | 'annular' | 'partial', d: IconDisks): string {
  if (kind === 'total')
    return wrap(
      `<circle class="se-ico-halo" r="13"/><circle class="se-ico-ring" r="10.6"/><circle class="se-ico-moon" r="${R}"/>`,
    );
  const k = R / d.sun;
  const rm = d.moon * k;
  const sep = kind === 'partial' ? Math.max(d.sep * k, MIN_LIT + rm - R) : d.sep * k;
  const at = (v: number) => (v * sep).toFixed(2);
  return wrap(
    `<circle class="se-ico-sun" r="${R}"/><circle class="se-ico-moon" cx="${at(-Math.sin(d.ang))}" cy="${at(-Math.cos(d.ang))}" r="${rm.toFixed(2)}"/>`,
  );
}

/** 観測地を決めずに、種類と食分だけから描く形（月は右上から重なる） */
export const typicalDisks = (kind: 'total' | 'annular' | 'partial', mag: number): IconDisks =>
  kind === 'annular' ? { sun: 1, moon: 0.94, sep: 0, ang: 0 } : { sun: 1, moon: 1, sep: 2 - 2 * mag, ang: -0.8 };
