/**
 * しくみの工程。絵は viewBox 0 0 160 86 の SVG の中身で、線と塗りの class は style.css の .ev-how にある:
 * ev-h-bg 建物の面、ev-h-dl 建物の線、ev-h-gh 初めの位置の破線、ev-h-l 色付きの線、ev-h-f 色付きの塗り、ev-h-s 色付きの薄い塗り、ev-h-c 色付きの文字。
 * 色は包む g の ev-h-eta・ev-h-zone・ev-h-dest（割り当て方の色）と ev-h-lamp（ランプ）・ev-h-n（灰）で決める。
 * 押すと動く部品には ev-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import type { HowStep } from '@lib/ui/how';

type Tone = 'near' | 'eta' | 'zone' | 'dest' | 'lamp';
const text = (x: number, y: number, s: string, c = '', anchor = 'middle'): string =>
  `<text class="${c}" x="${x}" y="${y}" text-anchor="${anchor}">${s}</text>`;
const path = (c: string, d: string, more = ''): string => `<path class="${c}" d="${d}"${more}/>`;
const rect = (c: string, x: number, y: number, w: number, h: number, more = ''): string =>
  `<rect class="${c}" x="${x}" y="${y}" width="${w}" height="${h}"${more}/>`;
const tone = (t: Tone, s: string): string => `<g class="ev-h-${t}">${s}</g>`;
/** (dx, dy) だけずれた所から、e の速さの変わり方で動く部品 */
const from = (dx: number, dy: number, e: string, s: string): string =>
  `<g class="ev-k-mv" style="--ev-dx:${dx}px;--ev-dy:${dy}px;--how-e:linear(${e})">${s}</g>`;
/** 1 周の a% から現れる部品 */
const appear = (a: number, s: string): string =>
  `<g class="ev-k-in" style="--how-e:linear(0,0 ${a}%,1 ${a + 4}%,1)">${s}</g>`;
/** a% から b% の間に描く線 */
const line = (d: string, a: number, b: number): string =>
  path('ev-h-l ev-h-dr ev-k-dr', d, ` pathLength="1" style="--how-e:linear(0,0 ${a}%,1 ${b}%,1)"`);
/** 足もとが (x, y) の人 */
const man = (x: number, y: number, k = 1, c = 'ev-h-f'): string =>
  `<circle class="${c}" cx="${x}" cy="${y - 11 * k}" r="${2.4 * k}"/>` +
  path(c, `M${x - 2.8 * k} ${y}v${-5 * k}a${2.8 * k} ${2.8 * k} 0 0 1 ${5.6 * k} 0v${5 * k}z`);

/* 1: 乗り場のボタンを押す */
const call = (): string =>
  path('ev-h-dl', 'M10 76H150') +
  rect('ev-h-bg', 98, 24, 38, 52) +
  path('ev-h-dl', 'M117 24V76') +
  rect('ev-h-bg', 74, 38, 13, 24, ' rx="2"') +
  tone('near', path('ev-h-s', 'M80.5 54L77 48.5H84z')) +
  tone('near', from(-34, 0, '0,1 35%,1', man(60, 76, 2.2))) +
  tone('lamp', appear(42, path('ev-h-f', 'M80.5 42L84.5 48H76.5zM117 9L123 18H111z')));

/* 2・3: 4 階で呼んだ人と 2 つの箱。A は近いが 1 回止まり、B は遠いが止まらない */
const y = (f: number): number => 79 - f * 13.5;
const SHAFT = { a: 64, b: 98 } as const;
const box = (x: number, f: number, c = 'ev-h-f'): string => rect(c, x + 1.5, y(f) - 12, 13, 12, ' rx="1"');
const pair = (): string =>
  [SHAFT.a, SHAFT.b].map((x) => rect('ev-h-bg', x, y(5) + 1, 16, y(0) - y(5) - 1)).join('') +
  path('ev-h-dl', `M8 ${y(0)}H${SHAFT.a - 4}M30 ${y(4)}H${SHAFT.a - 4}`) +
  tone('near', man(50, y(4))) +
  text(SHAFT.a + 8, 8, 'A') +
  text(SHAFT.b + 8, 8, 'B');
const near = (): string =>
  pair() +
  box(SHAFT.a, 2, 'ev-h-gh') +
  tone('near', from(0, 27, '0,.5 20%,.5 48%,1 65%,1', box(SHAFT.a, 4)) + box(SHAFT.b, 1)) +
  text(SHAFT.b + 20, y(1) - 3, '3 階分', '', 'start') +
  tone('near', text(8, y(2) - 3, 'A は 2 階分', 'ev-h-c', 'start'));
const early = (): string =>
  pair() +
  box(SHAFT.a, 2, 'ev-h-gh') +
  box(SHAFT.b, 1, 'ev-h-gh') +
  tone('near', from(0, 13.5, '0,1 20%,1', box(SHAFT.a, 3))) +
  tone(
    'eta',
    from(0, 40.5, '0,1 48%,1', box(SHAFT.b, 4)) + text(SHAFT.b + 20, y(4) - 3, '先に着く', 'ev-h-c', 'start'),
  ) +
  text(8, y(2) - 3, 'A は途中で', '', 'start') +
  text(8, y(1) - 3, '止まる', '', 'start');

/* 4: 高さと時間の図。止まるたびに 1 段ずつ遅れる */
const STOPS = 8;
const stairs = (): string => {
  let d = 'M18 76';
  for (let i = 0; i < STOPS; i++) d += 'l3.5 -7.5h11.5';
  return (
    path('ev-h-dl', 'M18 8V76H152') +
    text(12, 14, '階', '', 'middle') +
    text(152, 85, '時間', '', 'end') +
    path('ev-h-gh', 'M18 76L42 16') +
    text(46, 14, '止まらない', '', 'start') +
    tone('zone', line(d, 4, 62) + text(150, 64, '8 回止まる', 'ev-h-c', 'end'))
  );
};

/* 5: 低い階の箱と高い階の箱 */
const zones = (): string => {
  const x = (i: number): number => 56 + i * 17,
    shaft = (i: number, lo: number, hi: number): string => rect('ev-h-s', x(i), y(hi) + 1, 14, y(lo) - y(hi) - 1);
  return (
    path('ev-h-dl', `M8 ${y(0)}H${x(0) - 4}`) +
    [0, 1].map((i) => rect('ev-h-bg', x(i), y(3) + 1, 14, y(0) - y(3) - 1)).join('') +
    [2, 3].map((i) => rect('ev-h-bg', x(i), y(5) + 1, 14, y(0) - y(5) - 1)).join('') +
    tone(
      'eta',
      shaft(0, 0, 3) +
        shaft(1, 0, 3) +
        man(47, y(0)) +
        man(40, y(0)) +
        from(0, 27, '0,.5 25%,.5 45%,1 65%,1', rect('ev-h-f', x(0) + 1.5, y(2) - 12, 11, 12, ' rx="1"')) +
        text(x(0) + 15, y(3) - 4, '低い階', 'ev-h-c'),
    ) +
    tone(
      'zone',
      shaft(2, 3, 5) +
        shaft(3, 3, 5) +
        man(27, y(0)) +
        man(20, y(0)) +
        man(13, y(0)) +
        from(0, 54, '0,1 60%,1', rect('ev-h-f', x(2) + 1.5, y(4) - 12, 11, 12, ' rx="1"')) +
        text(x(3) + 17, y(4) + 2, '高い階', 'ev-h-c', 'start'),
    )
  );
};

/* 6: 行き先の同じ人を同じ箱へ集める */
const gather = (): string => {
  const TONES = ['eta', 'zone', 'dest'] as const,
    FLOORS = ['4 階', '7 階', '10 階'],
    X = (k: number): number => 14 + k * 47;
  return (
    [0, 1, 2].map((k) => rect('ev-h-bg', X(k), 40, 38, 30) + text(X(k) + 19, 82, FLOORS[k])).join('') +
    [0, 1, 2, 3, 4, 5]
      .map((i) => {
        const k = i % 3,
          to = X(k) + 11 + Math.floor(i / 3) * 16,
          at = 30 + i * 20,
          a = 6 + i * 6;
        return tone(
          TONES[k],
          man(at, 27, 1.6, 'ev-h-s') + from(at - to, -42, `0,0 ${a}%,1 ${a + 28}%,1`, man(to, 69, 1.6)),
        );
      })
      .join('')
  );
};

/* 7: 混み具合と待ち時間 */
const cross = (): string =>
  path('ev-h-dl', 'M12 8V72H152') +
  text(14, 83, '空いている', '', 'start') +
  text(152, 83, '混んでいる', '', 'end') +
  tone('dest', line('M14 58C60 54 100 50 150 42', 4, 60) + text(152, 34, '行き先でまとめる', 'ev-h-c', 'end')) +
  tone('eta', line('M14 68C42 66 60 56 76 14', 4, 60) + text(67, 20, '早く着くかご', 'ev-h-c', 'end'));

const fig = (label: string, body: string): string =>
  `<svg viewBox="0 0 160 86" role="img" aria-label="${label}">${body}</svg>`;

export const STEPS: readonly HowStep[] = [
  {
    h: 'ボタンを押す',
    fig: fig('乗り場の人が上向きのボタンを押し、扉の上のランプがつく図', call()),
    p: '一般的な乗り場のボタンで伝わるのは上か下かだけです。行き先の階は、かご（人が乗る箱）に乗るまで分かりません。',
    anim: 4,
  },
  {
    h: '最も近いかごを送る',
    fig: fig('呼ばれた階まで 2 階分のかご A が途中で 1 回止まってから着く図', near()),
    p: '離れていくかごを後回しにして階の近さで選ぶ方式です。近いかごでも途中で止まれば着くのは遅くなります。',
    anim: 4,
  },
  {
    h: '早く着くかごを送る',
    fig: fig('3 階分離れたかご B が、途中で止まっているかご A より先に着く図', early()),
    p: '途中で止まる時間も含めて選びます。遅れそうになったら別のかごに替えます。',
    anim: 4,
  },
  {
    h: '止まる回数',
    fig: fig('横軸が時間、縦軸が階の図。8 回止まるかごは止まらないかごの何倍もの時間がかかる', stairs()),
    p: '1 回止まるたびに約 10 秒遅れます。朝に 12 人を乗せたかごは平均 7〜8 回止まります。',
    anim: 4.5,
  },
  {
    h: '階を分ける',
    fig: fig('2 台は低い階だけ、残りの 2 台は途中を飛ばして高い階だけに止まる図', zones()),
    p: '低い階用のかごと高い階用のかごに分けると、1 台が止まる階が減って早く 1 階へ戻れます。',
    anim: 4,
  },
  {
    h: '行き先でまとめる',
    fig: fig('行き先のまざった 6 人が、4 階・7 階・10 階のかごへ 2 人ずつ分かれる図', gather()),
    p: '乗る前に行き先の階を聞き、同じ階へ行く人を同じかごに集めて止まる回数を減らします。',
    anim: 4.5,
  },
  {
    h: '空いているとき',
    fig: fig('横軸が混み具合、縦軸が待ち時間の図。空いていると早く着くかご、混むと行き先でまとめるほうが短い', cross()),
    p: '人が少なければまとめる相手がいません。すぐ来られるかごを送るほうが早く乗れます。',
    anim: 4,
  },
];
