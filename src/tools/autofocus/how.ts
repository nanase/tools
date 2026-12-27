/**
 * しくみの工程。絵は viewBox 0 0 160 86 の SVG の中身で、線と塗りの class は style.css の .af-how にある:
 * af-h-l 光や像の線、af-h-f 光の当たった点、af-h-c 色付きの文字、af-h-g レンズ、af-h-w 部品の線、af-h-d 補助線。
 * 色は包む g の af-h-left（レンズの左側を通った光）・af-h-right（右側）・af-h-key（求める量）で決める。
 * 押すと動く部品には af-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import type { HowStep } from '@lib/ui/how';

type Side = 'left' | 'right' | 'key';
const text = (x: number, y: number, s: string, c = '', anchor = 'middle'): string =>
  `<text class="${c}" x="${x}" y="${y}" text-anchor="${anchor}">${s}</text>`;
const path = (c: string, d: string, more = ''): string => `<path class="${c}" d="${d}"${more}/>`;
const dot = (x: number, y: number, r = 2.6): string => `<circle class="af-h-f" cx="${x}" cy="${y}" r="${r}"/>`;
const side = (t: Side, s: string): string => `<g class="af-h-${t}">${s}</g>`;
/** 1 周の a% から b% までの間に動かす */
const span = (a: number, b: number): string => `--how-e:linear(0,0 ${a}%,1 ${b}%,1)`;
/** 途中から現れる部品と、途中で消える部品 */
const appear = (a: number, s: string): string => `<g class="af-k-in" style="${span(a, a + 5)}">${s}</g>`;
const vanish = (b: number, s: string): string => `<g class="af-k-out" style="${span(b, b + 5)}">${s}</g>`;
/** 引いていく線 */
const drawn = (d: string, a: number, b: number): string =>
  path('af-h-l af-h-dr af-k-dr', d, ` pathLength="1" style="${span(a, b)}"`);
/** (dx, dy) だけずれた所から動いてくる部品 */
const slide = (s: string, dx: number, dy: number, a: number, b: number): string =>
  `<g class="af-k-go" style="--af-x:${dx}px;--af-y:${dy}px;${span(a, b)}">${s}</g>`;

/** 光軸の高さと、半円の重心を通る光の、レンズの面での高さ（光軸から） */
const Y = 45;
const H = 17;
const lens = (x: number): string => path('af-h-g', `M${x} ${Y - 27}q8 27 0 54q-8 -27 0 -54z`);
const sensor = (x: number): string => path('af-h-w', `M${x} ${Y - 25}V${Y + 25}`);
/** 物の 1 点 (12, Y) からレンズ x を通り、focus で交わる光。撮像素子 at まで描く */
const rays = (x: number, focus: number, at: number, a: number, b: number): string => {
  const end = (H * (focus - at)) / (focus - x),
    m = a + (b - a) * 0.45,
    ray = (t: Side, k: number): string =>
      side(
        t,
        drawn(`M12 ${Y}L${x} ${Y + k * H}`, a, m) +
          drawn(`M${x} ${Y + k * H}L${at} ${(Y + k * end).toFixed(1)}`, m, b) +
          appear(b, dot(at, Y + k * end)),
      );
  return (
    ray('left', -1) + ray('right', 1) + (end ? '' : appear(b, `<circle class="af-h-o" cx="${at}" cy="${Y}" r="3"/>`))
  );
};
const names = (x: number, at: number): string => text(x, 12, 'レンズ') + text(at, 12, '撮像素子');

/* 1: 合っているとき。左右の光が 1 点に集まる */
const together = (): string =>
  names(66, 128) +
  lens(66) +
  sensor(128) +
  `<circle class="af-h-o" cx="12" cy="${Y}" r="3"/>` +
  rays(66, 128, 128, 4, 50);

/* 2: 外れているとき。撮像素子の上で 2 つに離れる */
const apart = (): string =>
  names(66, 116) +
  lens(66) +
  sensor(116) +
  `<circle class="af-h-o" cx="12" cy="${Y}" r="3"/>` +
  path('af-h-d', `M116 ${Y - 8}L146 ${Y}L116 ${Y + 8}`) +
  rays(66, 146, 116, 4, 44) +
  side(
    'key',
    appear(52, path('af-h-l', `M125 ${Y - 8}h5v16h-5`) + text(133, Y + 24, 'ずれ', 'af-h-c af-h-b', 'start')),
  );

/* 3: 半分ずつ覆った 2 つの画素が、片側の光だけを受ける */
const halves = (): string => {
  const pixel = (x: number, t: 'left' | 'right'): string => {
    const k = t === 'left' ? 1 : -1;
    return (
      side(
        t,
        drawn(`M${x - k * 25} 17L${x + k * 9} 62`, 4, 34) +
          appear(36, `<rect class="af-h-f" x="${x + (k > 0 ? 0 : -18)}" y="62" width="18" height="9"/>`),
      ) +
      side(t === 'left' ? 'right' : 'left', drawn(`M${x + k * 25} 17L${x - k * 5} 53`, 4, 34)) +
      path('af-h-w', `M${x - 18} 62h36v9h-36z`) +
      path('af-h-m', `M${x - (k > 0 ? 19 : 0)} 52h19v5h-19z`)
    );
  };
  return (
    pixel(42, 'left') +
    pixel(118, 'right') +
    text(80, 58, '遮光膜') +
    path('af-h-d', 'M68 55H63M92 55H97') +
    text(80, 70, '画素')
  );
};

/* 4: 片方の像をずらし、差が最も小さくなる所を探す */
const WAVE = Array.from({ length: 25 }, (_, i) => {
  const x = i * 3 - 36;
  return `${x} ${(-19 * Math.exp(-(((x + 9) / 8) ** 2)) - 12 * Math.exp(-(((x - 13) / 7) ** 2))).toFixed(1)}`;
}).join('L');
const sliding = (): string =>
  side('left', `<g transform="translate(66 33)">${path('af-h-l', `M${WAVE}`)}</g>`) +
  side('right', `<g transform="translate(66 34.5)">${slide(path('af-h-l', `M${WAVE}`), 34, 0, 8, 58)}</g>`) +
  path('af-h-d', 'M66 38V72') +
  path('af-h-w', 'M36 48L66 72L126 48') +
  side('key', slide(dot(66, 72, 3.6), 34, -13.6, 8, 58)) +
  text(133, 28, '像', '', 'start') +
  text(133, 53, '差', '', 'start') +
  text(66, 84, '差が最小');

/* 5: 2 つの三角形が相似なので、像のずれから動かす量が決まる */
const solving = (): string =>
  names(28, 92) +
  lens(28) +
  sensor(92) +
  side('left', path('af-h-l', `M28 ${Y - 24}L140 ${Y}`)) +
  side('right', path('af-h-l', `M28 ${Y + 24}L140 ${Y}`)) +
  side(
    'key',
    appear(
      14,
      path('af-h-l af-h-b2', `M92 ${Y - 10.3}V${Y + 10.3}`) + text(87, Y + 4, 'ずれ', 'af-h-c af-h-b', 'end'),
    ) +
      drawn('M92 74H140', 36, 58) +
      appear(56, path('af-h-l', 'M135 70l5 4l-5 4') + text(90, 85.5, '動かす量', 'af-h-c af-h-b', 'start')),
  );

/* 6: レンズを動かした後にもう一度測る */
const again = (): string =>
  text(118, 12, '撮像素子') +
  sensor(118) +
  slide(lens(46), 24, 0, 22, 44) +
  vanish(
    18,
    side('left', path('af-h-l', `M12 ${Y}L70 ${Y - H}L118 ${Y - 7}`) + dot(118, Y - 7)) +
      side('right', path('af-h-l', `M12 ${Y}L70 ${Y + H}L118 ${Y + 7}`) + dot(118, Y + 7)),
  ) +
  rays(46, 118, 118, 46, 60) +
  side(
    'key',
    path('af-h-l', 'M70 80H48M53 76l-5 4l5 4') + appear(62, text(126, Y + 4, 'ずれ 0', 'af-h-c af-h-b', 'start')),
  );

/* 7: ずらしても見え方が変わらない物と、1 つ隣でも重なる物 */
const hard = (): string => {
  const tile = (x: number, name: string, d: string, dx: number): string => {
    const one = (t: Side, c = ''): string => side(t, path(`af-h-tile ${c}`, 'M-15 -17h30v34h-30z') + path('af-h-l', d));
    return `<g transform="translate(${x} 38)">${one('left')}<g transform="translate(${dx} 0)">${slide(one('right'), 15, 0, 8, 56)}</g></g>${text(x + dx / 2, 76, name)}`;
  };
  return (
    tile(26, '模様なし', '', 6) +
    tile(76, '横じま', 'M-15 -9H15M-15 0H15M-15 9H15', 6) +
    tile(125, '繰り返し', 'M-10 -17V17M0 -17V17M10 -17V17', 10)
  );
};

const fig = (label: string, body: string): string =>
  `<svg viewBox="0 0 160 86" role="img" aria-label="${label}">${body}</svg>`;

export const STEPS: readonly HowStep[] = [
  {
    h: '光が集まる',
    fig: fig('被写体の 1 点から出てレンズの左側と右側を通った光が、撮像素子の 1 点に集まる図', together()),
    p: 'ピントが合うとレンズの左側と右側を通った光は撮像素子の同じ位置に集まります。',
    anim: 4,
  },
  {
    h: '像がずれる',
    fig: fig('左右の光が交わる前に撮像素子へ届き、2 つの点に分かれる図', apart()),
    p: 'ピントが外れると左右の光は別々の位置に届き、像が 2 つに分かれます。',
    anim: 4.5,
  },
  {
    h: '左右の光を分ける',
    fig: fig('遮光膜を付けた 2 つの画素。片方は左側の光だけ、もう片方は右側の光だけを受ける図', halves()),
    p: '画素の半分を遮光すると片側の光だけが届くので、左右の像を別々に記録できます。',
    anim: 4,
  },
  {
    h: 'ずれを測る',
    fig: fig('片方の像を動かして重ね、差が最も小さくなる位置を探す図', sliding()),
    p: '片方の像を少しずつ動かし、差が最も小さくなる位置から像のずれを求めます。',
    anim: 5,
  },
  {
    h: '動かす量を求める',
    fig: fig('左右の光が作る三角形から、像のずれを使って動かす量を求める図', solving()),
    p: 'ずれの向きと大きさからレンズを動かす向きと量が一度に決まります。',
    anim: 4.5,
  },
  {
    h: '動かして確かめる',
    fig: fig('レンズが動いて左右の光が 1 点に集まり、像のずれが 0 になる図', again()),
    p: 'レンズを動かした後にもう一度測り、ずれが残っていれば動かし直します。',
    anim: 5,
  },
  {
    h: '測れない物もある',
    fig: fig('模様なし・横じま・繰り返しの模様。左右の像をずらしても同じように重なる図', hard()),
    p: '模様のない壁や横じま、同じ模様の繰り返しでは正しいずれが 1 つに決まりません。',
    anim: 5,
  },
];
