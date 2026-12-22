import { mod, P, r1, TAU } from '../draw';

export const loop = 4;

const X0 = 4,
  KW = 8,
  YK = 26.5,
  YE = 45;
/** 弦を留める端の曲線。左の低い音ほど長い */
const top = (x: number): number => 6.5 + 10 * (0.5 - 0.5 * Math.cos((Math.PI * (x - X0)) / 112));
const BLACK = [0, 1, 3, 4, 5].flatMap((k) => [k, k + 7]).map((k) => X0 + KW * (k + 1));
const curve = (dy: number): string => {
  let d = '';
  for (let x = X0; x <= 116; x += 7) d += `${d ? 'L' : 'M'}${x} ${r1(top(x) + dy)}`;
  return d;
};
const back = ((): string => {
  let d = '';
  for (let x = 116; x >= X0; x -= 7) d += `L${x} ${r1(top(x) + 1.5)}`;
  return d;
})();
/** 弦は半音ごとに等しい間隔で張る。n は左端の鍵からの半音の数 */
const SX = (n: number): number => X0 + (112 * (n + 0.5)) / 24,
  ALL = Array.from({ length: 24 }, (_, n) => SX(n)),
  SEMI = [0, 2, 4, 5, 7, 9, 11];
const STR = ALL.map((x) => `M${r1(x)} ${YK}V${r1(top(x) + 1.5)}`).join('');
/** 弦を止めているダンパー。押した鍵のものは弦から離れるので描かない */
const DAMP = ALL.map((x) => `M${r1(x - 1.2)} 20.5h2.4v3h-2.4Z`);
/** 弾く白鍵。0.5 秒に 1 つ */
const NOTES = [2, 4, 7, 9, 11, 9, 7, 4];

/* ピアノ: 手前に 2 オクターブの鍵盤、奥に鉄骨・弦・ダンパー。押した鍵が黄になり、その弦が紡錘形に振れる。
   止まっているときは 1 つ目の鍵を打った直後 */
export function art(t: number): string {
  const u = mod(t, loop) + 0.06,
    n = Math.floor(u / 0.5 + 1e-9) % 8;
  const k = NOTES[n],
    semi = 12 * Math.floor(k / 7) + SEMI[k % 7],
    tau = mod(u, 0.5),
    a = 3.6 * Math.exp(-2 * tau) * (0.55 + 0.45 * Math.abs(Math.cos(TAU * 3 * (tau - 0.06)))),
    x = r1(SX(semi)),
    y = r1(top(x) + 1.5),
    m = r1((YK + y) / 2),
    vib = P('a', `M${x} ${YK}Q${r1(x + 2 * a)} ${m} ${x} ${y}Q${r1(x - 2 * a)} ${m} ${x} ${YK}Z`);
  let keys = '';
  for (let k = 1; k < 14; k++) keys += `M${X0 + KW * k} ${YK}V${YE}`;
  return (
    P('fc', `${curve(-3.5)}${back}Z`, ' fill-opacity=".45"') +
    P('c t', STR) +
    P('fb', DAMP.filter((_, i) => i !== semi).join('')) +
    vib +
    P('c', `M${X0} ${YE}V3${curve(-3.5).replace('M', 'L')}V${YE}Z`) +
    P('hd', `M${X0 + 0.7} ${YK}H115.300V44.300H${X0 + 0.7}Z`.replaceAll('00', '')) +
    P('fa', `M${X0 + KW * NOTES[n]} ${YK}h${KW}V${YE}h-${KW}Z`) +
    P('c t', keys) +
    P('c', `M${X0} ${YK}H116V${YE}H${X0}Z`) +
    P('fc', BLACK.map((x) => `M${x - 2.4} ${YK}h4.8v10.5h-4.8Z`).join(''), ' style="opacity:1"')
  );
}
