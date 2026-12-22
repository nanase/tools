import { P, r1, TAU } from '../draw';

export const loop = 6;

/* デモザイク: 花の写真と拡大鏡。鏡の中はセンサーの画素（ベイヤー配列）で、1 画素は 1 色の明るさだけを持つ。
   鏡は 3 倍で、中の画素の明るさは真下の絵の色から決める */
const FX = [17, 45.5, 74, 102.5],
  R = 19.5,
  CY = 24,
  PITCH = 2.5,
  MAG = 3,
  S = 6.4;
/** 絵の上の点の赤・緑・青の強さ */
const scene = (x: number, y: number): [number, number, number] => {
  const d = Math.min(...FX.map((f) => Math.abs(x - f)));
  if (y > 13 && y < 27 && d < 6.6) return [1, 0.12, 0.2];
  if (y >= 27 && (d < 1.6 || (y > 31 && d < 7))) return [0.15, 1, 0.2];
  return [0.4, 0.5, 0.65];
};
const STEM = FX.map((x) => `M${x} 26V45M${x - 6.5} 32Q${x - 5} 41 ${x} 43.5Q${x + 5} 41 ${x + 6.5} 32`).join(''),
  CUP = FX.map(
    (x) =>
      `M${x - 6.5} 13L${x - 3.2} 17L${x} 12L${x + 3.2} 17L${x + 6.5} 13V20Q${x + 6} 27 ${x} 27Q${x - 6} 27 ${x - 6.5} 20Z`,
  ).join('');
const PHOTO =
  P('w4', 'M4 3H116V45H4Z', ' fill-opacity=".13"') +
  P('s3', STEM, ' opacity=".5"') +
  P('hd', CUP) +
  P('fr', CUP, ' opacity=".5"') +
  P('c', CUP);

export function art(t: number): string {
  const lx = 60 + 26 * Math.cos((TAU * t) / loop + 1),
    g = new Map<string, string>(),
    n = Math.ceil(R / MAG / PITCH) + 1,
    ci = Math.round(lx / PITCH),
    cj = Math.round(CY / PITCH);
  for (let j = cj - n; j <= cj + n; j++)
    for (let i = ci - n; i <= ci + n; i++) {
      const px = i * PITCH,
        py = j * PITCH,
        x = lx + (px - lx) * MAG,
        y = CY + (py - CY) * MAG,
        /* 縁に近い画素はレンズの縁へ溶け込ませる */
        fade = Math.min(1, (R - 1.5 - Math.hypot(x - lx, y - CY)) / 4);
      if (fade <= 0.1) continue;
      const k = j % 2 === 0 ? (i % 2 === 0 ? 0 : 1) : i % 2 === 0 ? 1 : 2,
        q = Math.round(fade * (0.15 + 0.85 * scene(px, py)[k]) * 6) / 6;
      if (q < 0.1) continue;
      const x0 = r1(x - S / 2),
        y0 = y - S / 2,
        key = `${k} ${r1(q)}`,
        /* 緑は塗りのクラスがないので、太い線 3 本で埋める */
        d =
          k === 1
            ? [1.3, 3.2, 5.1].map((o) => `M${x0} ${r1(y0 + o)}h${S}`).join('')
            : `M${x0} ${r1(y0)}h${S}v${S}h-${S}Z`;
      g.set(key, (g.get(key) ?? '') + d);
    }
  let s = PHOTO + P('c t', 'M4 3H116V45H4Z');
  const hx = lx + R * 0.72,
    hy = CY + R * 0.72;
  s += P('hl', `M${r1(hx)} ${r1(hy)}l5.5 5.5`) + P('c w', `M${r1(hx)} ${r1(hy)}l5.5 5.5`);
  s += `<circle class="hd" cx="${r1(lx)}" cy="${CY}" r="${R + 1}"/>`;
  for (const [key, d] of g) {
    const [k, q] = key.split(' ');
    s += P(['fr', 's3 w', 'w4'][+k], d, ` opacity="${r1(+q * 0.6)}"`);
  }
  return `${s}<circle class="c w" cx="${r1(lx)}" cy="${CY}" r="${R}"/>`;
}
