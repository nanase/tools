/** 機器の図柄（24 × 24 の線画）。画面の選択肢（SVG）と配線図（canvas の Path2D）で同じ形を使う */

/**
 * 図柄の一式から、選択肢の SVG と canvas の描画を作る。
 * @param paths 図柄ごとの SVG の path の d
 * @param cls 選択肢の SVG の class の既定値
 */
export function defineIcons<K extends string>(paths: Readonly<Record<K, string>>, cls: string) {
  const cache = new Map<K, Path2D>();
  return {
    /** 選択肢に入れる SVG */
    iconSvg: (k: K, c = cls): string =>
      `<svg class="${c}" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[k]}"/></svg>`,
    /** canvas に描く（x, y は左上、s は一辺） */
    drawIcon(g: CanvasRenderingContext2D, k: K, x: number, y: number, s: number, col: string, lw = 1.8): void {
      let p = cache.get(k);
      if (!p) {
        p = new Path2D(paths[k]);
        cache.set(k, p);
      }
      g.save();
      g.translate(x, y);
      g.scale(s / 24, s / 24);
      g.strokeStyle = col;
      g.lineWidth = (lw * 24) / s;
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.stroke(p);
      g.restore();
    },
  };
}
