import { fx, mod, P, r1 } from '../draw';

/* ---------- エンジン: 内径 50・行程 63.1・連接棒 100 mm の比の単気筒 ---------- */
const EN = { cx: 22, cy: 35, r: 4, l: 12.7 };

const pinY = (th: number): number => EN.cy - (EN.r * Math.cos(th) + Math.sqrt(EN.l ** 2 - (EN.r * Math.sin(th)) ** 2));

/** 排気の圧力。deg はクランク角 [°]（0 = 燃焼の上死点）。排気弁は 140° で開く */
const exhP = (deg: number): number => {
  const ph = mod(deg - 140, 720),
    q = mod(ph - 200, 720);
  return Math.exp(-ph / 90) * Math.sin(ph / 14) + 0.25 * Math.exp(-q / 60) * Math.sin(q / 10);
};

export const loop = 720 / 400;

/* エンジン: シリンダー・ピストン・クランクと、マフラーへの排気管、排気の圧力。
     クランクが回り、圧縮上死点で点火し、2 回転に 1 回の排気の脈動が流れる */
export function art(t: number): string {
  const deg = (t + 0.04) * 400,
    th = (deg * Math.PI) / 180,
    py = pinY(th),
    cpx = r1(EN.cx + EN.r * Math.sin(th)),
    cpy = r1(EN.cy - EN.r * Math.cos(th)),
    cd = mod(deg + 360, 720) - 360,
    ph = mod(cd - 140, 720);
  let s =
    P('c t', 'M9 2.5H35M9 5H35M9 7.5H35') +
    P('c', 'M14 9V27M30 9V27M14 27C11 47 33 47 30 27') +
    `<rect class="c" x="15" y="${r1(py - 3)}" width="14" height="6" rx="0.6"/><circle class="c" cx="${EN.cx}" cy="${EN.cy}" r="5.2"/>` +
    P('a', `M${cpx} ${cpy}L${EN.cx} ${r1(py)}`) +
    `<circle class="a" cx="${cpx}" cy="${cpy}" r="1.1"/>`;
  if (cd > -12 && cd < 30) s += P('a', 'M22 9.5V12M19.5 11L21 12M24.5 11L23 12');
  s += `${P('c', 'M30 10.5H92M30 14.5H92M117 12.5H112')}<rect class="c" x="92" y="6" width="20" height="13" rx="4"/>`;
  const xp = 32 + ph * 0.22;
  if (xp < 92) s += P('b', `M${r1(Math.max(31, xp - 7))} 12.5H${r1(xp)}`, ' style="stroke-width:3"');
  return (
    s +
    P('c d', 'M40 34H116') +
    P(
      'b',
      fx((x) => 34 - 9 * exhP(deg - (116 - x) * 19), 40, 116, 152),
    )
  );
}
