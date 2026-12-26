import { gbDot, P, r1, TAU } from '../draw';

export const loop = 6;

const HY = 33,
  SX = 66,
  NEAR = 'M4 33V26Q10 22 16 23.5L24 17.5L31 24L38 28L46 33Z',
  FAR = 'M84 33Q90 29 95 29.5L103 24L109 27L116 25.5V33Z';

/* 空の色: 海に沈む太陽と空。太陽が高いときは空が一面に青く、低いときは地平線の近くだけ黄色から橙になる */
export function art(t: number): string {
  const h = 0.5 - 0.5 * Math.cos((TAU * t) / loop),
    day = Math.min(1, h * 1.5),
    sy = HY - 3.4 - 21 * h;
  let sky = '',
    sea = '';
  for (let i = 0; i < 8; i++) {
    const y = 3.5 + i * 4,
      k = i / 7,
      blue = day + (1 - day) * Math.max(0, 1 - k * 1.7),
      warm = (1 - day) * Math.max(0, Math.min(1, k * 1.7 - 0.45)),
      l = `M4 ${y}H116`;
    if (blue > 0.05) sky += P('b w', l, ` opacity="${r1(blue * (0.95 - 0.45 * k * day))}"`);
    if (warm > 0.05) sky += P(k > 0.8 ? 'kr w' : 'a w', l, ` opacity="${r1(warm)}"`);
  }
  for (let i = 0; i < 3; i++) {
    const y = 36.5 + i * 3.6,
      w = 5 + i * 3.4 + 1.6 * Math.sin((TAU * 3 * t) / loop + i * 2),
      x = SX + 1.4 * Math.sin((TAU * 2 * t) / loop + i * 1.7);
    sea +=
      P('c', `M${r1(8 + i * 5)} ${y}H${r1(x - w - 5)}M${r1(x + w + 5)} ${y}H${r1(112 - i * 4)}`, ' opacity=".45"') +
      P(day > 0.5 ? 'a' : 'kr', `M${r1(x - w)} ${y}H${r1(x + w)}`);
  }
  return `<svg width="120" height="${HY}" viewBox="0 0 120 ${HY}">${sky}${gbDot('hd', SX, sy, 8)}${gbDot('fa', SX, sy, 6)}</svg>${P('hd', NEAR + FAR)}${P('fc', NEAR + FAR, ' style="opacity:.55"')}${P('c', `${NEAR.replace('Z', '')}${FAR.replace('Z', '')}`)}${P('c', `M4 ${HY}H116`)}${sea}`;
}
