/**
 * 数値の行の欄を、値ごとの状態の色で塗る（よく働く範囲を見せる）。
 * 欄の下端に細いバーを置き、欄の背景を薄く、今の値までの塗り（.sc-f）を少し濃く同じ色で塗る
 */

/**
 * 欄 sc を塗る。colors[i] は並びの i 番目の値の色、pos[i] はその値の欄の上の位置（0〜1）。
 * 隣どうしの値の中ほどで色を切り替える。今の値が変わったら、塗りの幅に合わせて呼び直す
 */
export function paintBand(sc: HTMLElement, colors: readonly string[], pos: readonly number[]): void {
  const n = colors.length;
  if (n < 2) return;
  let band = sc.querySelector<HTMLElement>('.sc-band');
  if (!band) {
    band = document.createElement('span');
    band.className = 'sc-band';
    band.setAttribute('aria-hidden', 'true');
    sc.appendChild(band);
  }
  const stops: string[] = [];
  for (let i = 0; i < n; i++) {
    const a = i ? (pos[i - 1] + pos[i]) / 2 : 0,
      b = i < n - 1 ? (pos[i] + pos[i + 1]) / 2 : 1;
    /* 同じ色が続くところは 1 つの区間にまとめる */
    const last = stops.length - 1;
    if (last >= 0 && colors[i] === colors[i - 1])
      stops[last] = stops[last].replace(/ \S+%$/, ` ${(b * 100).toFixed(2)}%`);
    else stops.push(`${colors[i]} ${(a * 100).toFixed(2)}% ${(b * 100).toFixed(2)}%`);
  }
  band.style.background = `linear-gradient(90deg,${stops.join(',')})`;
  const mix = (pct: number) =>
    `linear-gradient(90deg,${stops.map((x) => x.replace(/^(\S+)/, `color-mix(in srgb,$1 ${pct}%,transparent)`)).join(',')})`;
  sc.classList.add('sc-tint');
  sc.style.setProperty('--sc-tint', mix(22));
  sc.style.setProperty('--sc-tint2', mix(55));
  /* 塗りの幅と始まりに合わせて伸ばしてずらし、欄の全体と同じ位置に色が来るようにする。± の量の塗りは 0 の位置から始まる */
  const fill = sc.querySelector<HTMLElement>('.sc-f');
  if (!fill) return;
  const w = Number.parseFloat(fill.style.width || '0'),
    x = Number.parseFloat(fill.style.left || '0');
  fill.style.backgroundSize = w > 0.5 ? `${(100 / w) * 100}% 100%` : '0 0';
  fill.style.backgroundPosition = x > 0 && w < 100 ? `${(x / (100 - w)) * 100}% 0` : '';
}
