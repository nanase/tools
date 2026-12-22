import { mod, P, r1 } from '../draw';

export const loop = 6;

/** 歩行者用灯器の人の形。中心 x と足もとの y。walk は歩く姿 */
const man = (x: number, y: number, walk: boolean, c: string): string =>
  `<circle class="${c}" cx="${x}" cy="${r1(y - 8.6)}" r="1.5"/>` +
  P(
    c,
    `M${x} ${r1(y - 6.6)}` +
      (walk
        ? 'l3.4 2.2l-0.7 1.1l-1.8 -1l0.4 1.4l2 2.9h-1.9l-1.5 -2.2l-1.5 2.2h-2l2.2 -3.4v-1.2l-1.8 1.2l-0.7 -1.1Z'
        : 'h2.2v3.6h-0.8v3h-2.8v-3h-0.8v-3.6Z'),
  );

/** 柱と、押す人が待つ位置の x */
const PX = 106,
  WX = 94.6,
  V = 26;

/* ステートマシン: 押しボタン式信号機。1 人が横断歩道を渡り終えると歩行者の青が点滅して車の青へ戻る。
   次の人が柱の後ろから来てボタンを押すと、少し待って車が黄、赤になり、歩行者の青で渡る。止まっている絵は渡っている途中 */
export function art(t: number): string {
  const u = mod(t, loop),
    ped = u < 1.7 || u >= 4,
    blink = u > 1 && u < 1.7 && mod(u * 6, 1) < 0.5,
    car = ped ? 2 : u < 3.45 ? 0 : 1,
    pushed = u >= 3 && u < 4,
    /* 渡る人の x。2 秒までに左へ抜け、そこから次の人が右から入る */
    first = u < 2,
    x = first ? WX - V * (2 + u) : u < 2.85 ? WX + 28 * (1 - (u - 2) / 0.85) : u < 4 ? WX : WX - V * (u - 4),
    moving = first || u < 2.85 || u >= 4,
    op = first ? Math.max(0, Math.min(1, (x + 2) / 9)) : Math.max(0, Math.min(1, (120 - x) / 7)),
    w = moving ? Math.sin((x / 6.6) * Math.PI) * 3.4 + 0.2 : 0.9;
  let zebra = '';
  for (let i = 0; i < 8; i++) zebra += `M${6 + i * 9.6} 39h5.4l-1.4 5.6h-5.4Z`;
  let s = `<g opacity=".6">${P('fc', zebra)}</g>${P('c', 'M85 44.5H116')}`;
  /* 人。柱と灯器の後ろを通る */
  const X = r1(x),
    f = (d: number): number => r1(x + d),
    arm = u >= 2.85 && u < 3.3 ? 'L99.4 35.4' : `L${f(moving ? -w * 0.8 : 2.2)} 33.6`;
  s +=
    `<g opacity="${r1(op)}"><circle class="fc" cx="${X}" cy="24.6" r="2.7"/>` +
    P('c w', `M${X} 28V35.4`) +
    P('c', `M${f(w)} 43.6L${X} 35.4L${f(-w)} 43.6M${f(moving ? w * 0.8 : -2.2)} 33.6L${X} 29.4${arm}`) +
    '</g>';
  s += P('c w', `M${PX} 4V44.5`) + P('c', `M${PX} 9.5H82`);
  /* 車用の灯器。左から青・黄・赤 */
  s += '<rect class="fs" x="20" y="3.6" width="62" height="16" rx="7"/>';
  s += '<g opacity=".25"><rect class="fc" x="20" y="3.6" width="62" height="16" rx="7"/></g>';
  [32, 51, 70].forEach((cx, i) => {
    s += `<circle class="fs" cx="${cx}" cy="11.6" r="5.6"/>`;
    if (i === car) s += `<circle class="${['fb', 'fa', 'fr'][i]}" cx="${cx}" cy="11.6" r="5.6"/>`;
  });
  /* 歩行者用の灯器。上が赤、下が青 */
  s += P('fs', `M${PX - 7.5} 4h15v13h-15ZM${PX - 7.5} 17h15v13h-15Z`);
  const lamp = (y: number, on: boolean, walk: boolean): string => {
    const face = `M${PX - 6.8} ${r1(y - 11.4)}h13.6v11.6h-13.6Z`;
    return on
      ? P(walk ? 'fb' : 'fr', face) + man(PX, y - 0.8, walk, 'hd')
      : `<g opacity=".45">${man(PX, y - 0.8, walk, 'fc')}</g>`;
  };
  s += lamp(16.2, !ped, false) + lamp(29.2, ped && !blink, true);
  /* 柱の左に付いた押しボタンの箱 */
  s += `${P(pushed ? 'ka' : 'fa', 'M99.4 32h6v7.4h-6Z')}<circle class="hd" cx="102.2" cy="35.7" r="1.5"/>`;
  return s;
}
