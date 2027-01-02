/** 白熱電球: 電球の全体。電圧が上がると、フィラメントが橙から黄へ変わって明るくなる */
import { ease, mod, P } from '../draw';
export const loop = 5;
const op = (a: number, s: string): string => (a <= 0.02 ? '' : `<g opacity="${Math.min(1, a).toFixed(2)}">${s}</g>`);
/** 明るさ。0.9 秒で消え、1.9 秒から赤く光り始めて元の明るさへ戻る */
const lit = (u: number): number =>
  u < 0.9 ? 1 : u < 1.25 ? 1 - ease((u - 0.9) / 0.35) : u < 1.9 ? 0 : ease((u - 1.9) / 1.9);
/** 温度の色。低いと橙、高いと黄 */
const heat = (v: number, d: string, w = ''): string =>
  op(ease(v * 3) * (1 - ease((v - 0.35) / 0.5)), P(`kr${w}`, d)) + op(ease((v - 0.3) / 0.5), P(`a${w}`, d));
export function art(t: number): string {
  const v = lit(mod(t, 5)),
    B = 'M53.500 34.500C53.500 29 46 26.500 46 17A14 14 0 0 1 74 17C74 26.500 66.500 29 66.500 34.500Z',
    F = 'M53.500 16.500L55 13.500L57 18L59 13.500L61 18L63 13.500L65 18L66.500 15.500';
  const rays =
    'M38 17H29M82 17H91M42 6.500L35 2.500M78 6.500L85 2.500M42 27.500L35 31.500M78 27.500L85 31.500M24 17H17M96 17H103';
  return (
    op(v * 0.12, `<circle class="fa" cx="60" cy="23.500" r="23"/>`) +
    op(v * 0.16, `<circle class="fa" cx="60" cy="18" r="17.500"/>`) +
    P('hd', B) +
    op(v * 0.28, P('fa', B)) +
    P('c', 'M57 34V24L53.500 16.500M63 34V24L66.500 15.500') +
    op(1 - v, P('c', F)) +
    heat(v, F, ' w') +
    P('c', B) +
    P('fs', 'M53 34.500H67V38H53ZM53.500 38H66.500V41.500H53.500ZM55 41.500H65L62.500 45.500H57.500Z') +
    op((v - 0.35) * 1.6, P('a', rays))
  );
}
