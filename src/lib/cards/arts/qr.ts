import { mod, P, r1 } from '../draw';

export const loop = 4;

/* 「QR」という文字列の本物の QR コード（バージョン 1・M）を、右のスマートフォンが読む。
   暗いテーマでも読める向きになるよう、コードは明るい紙に濃いマスで描く。
   動かすと四隅のマークが開き、読み取りの線が上から下へ動き、マークが閉じて画面にチェックが出る */
const ROWS = [
  2081407, 1069889, 1525597, 1524317, 1529693, 1067585, 2086271, 0, 1394962, 497320, 618214, 1024955, 1459940, 7238,
  2083091, 1066052, 1528149, 1527466, 1531629, 1067963, 2088685,
];
const Q = 1.7,
  X0 = 9,
  Y0 = 24 - (21 * Q) / 2,
  X1 = X0 + 21 * Q,
  Y1 = Y0 + 21 * Q;
let code = '';
ROWS.forEach((b, y) => {
  for (let x = 0; x < 21; x++) {
    let w = 0;
    while (x + w < 21 && (b >> (20 - x - w)) & 1) w++;
    if (w) code += `M${r1(X0 + x * Q)} ${r1(Y0 + y * Q)}h${r1(w * Q)}v1.7h-${r1(w * Q)}Z`;
    x += w;
  }
});
const clamp = (v: number): number => Math.min(1, Math.max(0, v));
export function art(t: number): string {
  const u = mod(t, loop),
    open = clamp((u - 0.5) / 0.3) * (1 - clamp((u - 2.7) / 0.3)),
    scan = u > 0.8 && u < 2.7 ? (u - 0.8) / 1.9 : -1,
    ok = u < 0.5 ? 1 : clamp((u - 3) / 0.35),
    g = 2.2 + 0.9 * open,
    L = r1(X0 - g),
    R = r1(X1 + g),
    T = r1(Y0 - g),
    B = r1(Y1 + g);
  let s =
    P('fb', `M86 11L${r1(X1 + 4)} ${r1(Y0)}V${r1(Y1)}Z`, ' opacity=".16"') +
    P('b t', `M${r1(X1 + 4)} ${r1(Y0)}L86 11L${r1(X1 + 4)} ${r1(Y1)}`) +
    P('pl', `M${r1(X0 - 1.2)} ${r1(Y0 - 1.2)}H${r1(X1 + 1.2)}V${r1(Y1 + 1.2)}H${r1(X0 - 1.2)}Z`) +
    P('pd', code) +
    P(
      'a',
      `M${L} ${T + 6}V${T}H${L + 6}M${R - 6} ${T}H${R}V${T + 6}M${R} ${B - 6}V${B}H${R - 6}M${L + 6} ${B}H${L}V${B - 6}`,
    );
  if (scan >= 0) {
    const y = r1(Y0 + 21 * Q * scan);
    s += P('kr', `M${L} ${y}H${R}`);
  }
  s +=
    P('fs', 'M89 3.5H111Q115 3.5 115 7.5V40.5Q115 44.5 111 44.5H89Q85 44.5 85 40.5V7.5Q85 3.5 89 3.5Z') +
    P('c', 'M97 40.8H103') +
    P('c t', 'M88.5 8H111.5V37H88.5Z') +
    '<circle class="b" cx="86.5" cy="11" r="1.6"/>';
  if (ok > 0) {
    s += `<circle class="a" cx="100" cy="18.5" r="${r1(7 * ok)}"/>`;
    if (ok === 1) s += P('a', 'M96.6 18.8L99 21.2L103.6 16.2') + P('fc', 'M92 28.5h16v2.4h-16ZM92 32.6h10v2.4h-10Z');
  } else s += P('c', 'M94 16V12.5H97.5M102.5 12.5H106V16M106 21V24.5H102.5M97.5 24.5H94V21');
  return s;
}
