/** 器具の図に重ねる、点灯管と安定器の拡大図・電流の点・部品の名前・引きひも */
import { mod } from '@lib/num/mod';
import type { View } from './camera';
import { drawSection } from './fixture';
import { caption, type Lens, lens, tag } from './notes';
import { ballastInside, starterInside } from './parts';
import { ball, disc, font, HALO, line, type Path, rgba, text, unit } from './pen';
import type { Scene } from './scene';
import { BALLAST, BASE, CEILING, CORD, STARTER, SWITCH, TERMINAL, VIA_STARTER, VIA_TUBE } from './wires';

/** 電流の点の間隔 [px] と、強さごとの濃さ */
const GAP = 26,
  FULL = 0.8,
  THIN = 0.18;
const DOT = 'rgb(255 178 26)',
  DOT_EDGE = 'rgb(70 34 0)';
/** 高い電圧が出ていると見なす、火花の強さ */
const KICKING = 0.24;
/** 100 V 単位に丸めた、いちばん高い電圧 */
export const peakVolts = (s: Pick<Scene, 'run'>): number => Math.round(s.run.peak / 100) * 100;

function flowDots(v: View, p: Path, amount: number, shift: number): void {
  if (amount < 0.02) return;
  const { g } = v,
    n = Math.floor(p.len / GAP),
    r = v.phone ? 1.35 : 2.2,
    a = unit(amount * 1.6);
  for (let i = 0; i <= n; i++) {
    const [x, y] = p.at(mod(i * GAP + shift, n * GAP));
    for (const [size, c] of [
      [r * 1.38, [70, 34, 0]],
      [r, [255, 178, 26]],
    ] as const) {
      disc(g, v.x(x), v.y(y), size);
      g.fillStyle = rgba(c, a);
      g.fill();
    }
  }
}
/** 点灯の前は点灯管を通る輪、点灯の後は管の中の放電を通る */
function current(v: View, s: Scene): void {
  if (!s.on || s.wear === 'cut') return;
  const lit = !!s.run.lit[s.j];
  /* 高い電圧を見せてから光らせるので、その間は電流も見せない */
  if (lit && s.lit < 0.05) return;
  const amount = lit ? 0.6 : s.run.closed[s.j] ? FULL : THIN;
  for (const p of lit ? VIA_TUBE : VIA_STARTER) flowDots(v, p, amount, s.shift);
}
/** 点灯管の今の働き */
function starterSays(s: Scene): string {
  if (!s.on) return '接点は開いている';
  if (s.wear === 'cut') return '放電しない';
  if (s.run.closed[s.j]) return '接点が閉じている';
  if (s.spark > KICKING) return '接点が開いた';
  if (!s.run.lit[s.j]) return '放電で温まる';
  return s.wear === 'failing' ? '消えるとまた働く' : '点灯後は使わない';
}
function ballastSays(s: Scene): string {
  if (!s.on) return '鉄心とコイル';
  if (s.wear === 'cut') return '電流が流れない';
  if (s.spark > KICKING) return `約 ${peakVolts(s)} V を出す`;
  if (s.run.closed[s.j]) return 'エネルギーを蓄える';
  return s.run.lit[s.j] ? '電流を抑える' : '電流は小さい';
}
function lenses(v: View, s: Scene): void {
  const { g, w, h, phone } = v,
    r = phone ? 54 : 100,
    y = phone ? 262 : h * 0.745,
    closed = !!s.run.closed[s.j],
    lit = !!s.run.lit[s.j],
    live = s.on && s.wear !== 'cut',
    starter: Lens = {
      x: phone ? w - r - 6 : w * 0.735,
      y,
      r,
      to: [v.x(STARTER.x), v.y(STARTER.y + 20)],
    },
    ballast: Lens = {
      x: phone ? w - 3 * r - 14 : w * 0.455,
      y,
      r,
      to: [v.x(BALLAST.x + 45), v.y(BALLAST.y + BALLAST.h)],
    };
  lens(g, starter, () =>
    starterInside(g, starter.x, y, r * 0.86, {
      bend: s.on ? s.run.bend[s.j] : 0,
      closed: live && closed,
      glowing: live && !closed && !lit,
      spark: s.spark,
    }),
  );
  caption(v, starter, '点灯管', starterSays(s));
  lens(g, ballast, () =>
    ballastInside(
      g,
      ballast.x,
      y,
      r * 0.98,
      live ? (closed || lit ? 0.85 : 0.08) * Math.cos(s.phase) : 0,
      s.spark,
      s.shift / 40,
    ),
  );
  caption(v, ballast, '安定器', ballastSays(s));
}
function names(v: View): void {
  const { g, phone } = v,
    size = phone ? 11 : 12.5,
    top = v.y(CEILING) - (phone ? 24 : 34),
    up = (name: string, x: number, y: number, dx = 0): void => tag(g, name, [v.x(x), v.y(y)], [v.x(x) + dx, top], size);
  up('スイッチ', SWITCH.x + 15, SWITCH.y + 6, phone ? -9 : 0);
  up('端子台', TERMINAL.x + 14, TERMINAL.y + 6, phone ? 9 : 0);
  if (!phone) {
    up('ソケット', -300, -46);
    up('反射板', 262, BASE - 1);
    up('電源の線', 0, CEILING - 8, 44);
  }
  /* 電流の点の凡例 */
  const x = v.x(-78),
    y = v.y(21) + (phone ? 12 : 14);
  g.fillStyle = DOT;
  g.strokeStyle = DOT_EDGE;
  g.lineWidth = 1;
  disc(g, x, y, phone ? 2.6 : 3.4);
  g.fill();
  g.stroke();
  text(g, '電流', x + (phone ? 8 : 10), y, { font: font(size, 500), halo: HALO });
}
/** 押すと拡大する所 */
function target(v: View): void {
  const { g, phone } = v;
  g.strokeStyle = 'rgb(255 255 255/.8)';
  g.lineWidth = 1.5;
  g.setLineDash([5, 4]);
  g.beginPath();
  g.roundRect(v.x(-288), v.y(-19), (phone ? 62.4 : 104) * v.s, 38 * v.s, 5);
  g.stroke();
  g.setLineDash([]);
  text(g, '押すと拡大', v.x(-286), v.y(21) + (phone ? 12 : 14), { font: font(phone ? 11.5 : 12.5, 500), halo: HALO });
}
export function drawOverview(v: View, s: Scene, alpha: number): void {
  if (alpha < 0.01) return;
  const { g } = v;
  g.save();
  g.globalAlpha = alpha;
  current(v, s);
  lenses(v, s);
  names(v);
  drawSection(v, s);
  target(v);
  g.restore();
}
/** 引きひもの位置 [px]。上に重ねるボタンの大きさにも使う */
export function cordAt(v: View, tug: number): { x: number; top: number; end: number } {
  const top = v.y(CORD.y);
  return { x: v.x(CORD.x), top, end: top + (v.phone ? 52 : 112) + Math.sin(tug * Math.PI) * 16 };
}
export function drawCord(v: View, s: Scene, alpha: number): void {
  if (alpha < 0.01) return;
  const { g } = v,
    { x, top, end } = cordAt(v, s.tug),
    says =
      s.wear === 'cut'
        ? s.on
          ? '引くとスイッチが切れる'
          : '引くとスイッチが入る'
        : s.on
          ? '引くと消える'
          : '引くと点く';
  g.save();
  g.globalAlpha = alpha;
  for (const [w, c] of [
    [3.4, 'rgb(20 24 28/.5)'],
    [1.6, '#e2ddce'],
  ] as const) {
    g.strokeStyle = c;
    g.lineWidth = w;
    line(g, x, top, x, end);
  }
  ball(g, x, end + 6, 7, [226, 214, 184]);
  text(g, says, x, end + (v.phone ? 24 : 28), { font: font(v.phone ? 11.5 : 12.5, 500), align: 'center', halo: HALO });
  g.restore();
}
