/**
 * しくみの工程。絵は viewBox 0 0 160 86 の SVG の中身で、線と塗りの class は style.css の .wi-how にある:
 * wi-h-dv・wi-h-dl 機器の面と線、wi-h-l 色付きの線、wi-h-f 色付きの塗り、wi-h-s 色付きの薄い塗り、wi-h-c 色付きの文字、wi-h-i 塗りの上の文字。
 * 色は包む g の wi-h-a（ノート PC）・wi-h-b（スマホ）・wi-h-bad（衝突した送信）・wi-h-ok（親機の確認応答）で決める。
 * 押すと動く部品には wi-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import type { HowStep } from '@lib/ui/how';

type Tone = 'a' | 'b' | 'bad' | 'ok';
const text = (x: number, y: number, s: string | number, c = '', anchor = 'middle'): string =>
  `<text class="${c}" x="${x}" y="${y}" text-anchor="${anchor}">${s}</text>`;
const path = (c: string, d: string, more = ''): string => `<path class="${c}" d="${d}"${more}/>`;
const rect = (c: string, x: number, y: number, w: number, h: number, more = ''): string =>
  `<rect class="${c}" x="${x}" y="${y}" width="${w}" height="${h}"${more}/>`;
const tone = (t: Tone, s: string): string => `<g class="wi-h-${t}">${s}</g>`;
/** 1 周の a% から b% までの間に動かす */
const span = (a: number, b: number): string => `--how-e:linear(0,0 ${a}%,1 ${b}%,1)`;
/** 途中から現れる部品 */
const appear = (a: number, s: string): string => `<g class="wi-k-in" style="${span(a, a + 4)}">${s}</g>`;
/** 左から伸びるバー。中の文字は、伸び終わる前に出す */
const grow = (x: number, y: number, w: number, h: number, a: number, b: number, s = ''): string =>
  rect('wi-h-f wi-k-gr', x, y, w, h, ` rx="2" style="${span(a, b)}"`) +
  (s && appear(b - 4, text(x + w / 2, y + h / 2 + 3.4, s, 'wi-h-i')));

const pc = (x: number, y: number): string =>
  path('wi-h-dv', `M${x - 11} ${y - 10}h22v14h-22z`) +
  path('wi-h-dl', `M${x - 15} ${y + 7}h30`) +
  path('wi-h-l', `M${x - 7} ${y - 5}h8M${x - 7} ${y - 1}h12`);
const phone = (x: number, y: number): string =>
  rect('wi-h-dv', x - 6, y - 12, 12, 21, ' rx="2"') +
  path('wi-h-l', `M${x - 2.5} ${y - 7}h5M${x - 2.5} ${y - 3}h3`) +
  path('wi-h-dl', `M${x - 1.5} ${y + 6}h3`);
/** 親機。2 本のアンテナを立てた箱 */
const ap = (x: number, y: number): string =>
  path('wi-h-dl', `M${x - 9} ${y - 3}l-3 -13M${x + 9} ${y - 3}l3 -13`) +
  rect('wi-h-dv', x - 15, y - 4, 30, 11, ' rx="2"') +
  path('wi-h-dl', `M${x - 10} ${y + 1.5}h1M${x - 5} ${y + 1.5}h1M${x} ${y + 1.5}h1`);
/** (x, y) から広がる弧。dir は右へ 1、左へ -1。a% から順に現れる */
const arcs = (x: number, y: number, dir: 1 | -1, n: number, a: number): string =>
  Array.from({ length: n }, (_, i) => {
    const r = 9 + i * 8,
      dx = r * 0.8,
      dy = r * 0.6;
    return appear(
      a + i * 5,
      path('wi-h-l', `M${x + dir * dx} ${y - dy}A${r} ${r} 0 0 ${dir > 0 ? 1 : 0} ${x + dir * dx} ${y + dy}`),
    );
  }).join('');
/** 残りの数を階段にした図。1 段の幅は w、数 1 つの高さは k */
const stairs = (x: number, y: number, from: number, to: number, w: number, k: number): string => {
  let d = `M${x} ${y}`;
  for (let i = from; i > to; i--) d += `V${y - i * k}h${w}`;
  return path('wi-h-s', `${d}V${y}Z`);
};

/* 1: ほかの端末が送っている間は待つ */
const listen = (): string =>
  tone('a', pc(30, 44) + arcs(44, 42, 1, 7, 4)) +
  tone('b', phone(136, 44)) +
  tone('a', text(30, 70, '送信中', 'wi-h-c')) +
  appear(44, tone('b', text(136, 70, '待つ', 'wi-h-c')));

/* 2: 0〜15 の目盛りから 1 つを引く */
const CELL = 8.8;
const cell = (n: number): number => 9.6 + n * CELL;
const draw = (): string => {
  const pick = (t: Tone, n: number, a: number): string =>
    tone(t, appear(a, rect('wi-h-f', cell(n), 52, CELL, 14) + path('wi-h-l', `M${cell(n) + CELL / 2} 38V49`)));
  return (
    Array.from({ length: 16 }, (_, i) => rect('wi-h-dv', cell(i), 52, CELL, 14)).join('') +
    pick('b', 3, 14) +
    pick('a', 7, 32) +
    [0, 3, 7, 15].map((n) => text(cell(n) + CELL / 2, 78, n, 'wi-h-n')).join('') +
    tone('b', phone(cell(3) + CELL / 2, 24)) +
    tone('a', pc(cell(7) + CELL / 2, 24))
  );
};

/* 3: 9 マイクロ秒ごとに 1 つ減る */
const countdown = (): string => {
  const row = (t: Tone, from: number, y: number): string =>
    tone(
      t,
      [0, 1, 2, 3]
        .map((k) =>
          appear(
            4 + k * 15,
            rect('wi-h-s', 44 + k * 28, y, 24, 20, ' rx="3"') +
              text(56 + k * 28, y + 14.6, from - k, 'wi-h-c wi-h-n wi-h-lg'),
          ),
        )
        .join(''),
    );
  return (
    tone('a', pc(20, 32)) +
    tone('b', phone(20, 65)) +
    row('a', 7, 20) +
    row('b', 3, 54) +
    path('wi-h-dl', 'M56 11V15M84 11V15M56 13H84') +
    text(88, 16, '9 マイクロ秒', '', 'start')
  );
};

/* 4: 先に 0 になった端末が送り、残りは数を保つ */
const first = (): string =>
  tone(
    'a',
    pc(20, 27) +
      `<g class="wi-k-rv" style="${span(4, 24)}">${stairs(42, 39, 7, 3, 7, 3)}</g>` +
      appear(28, rect('wi-h-hd', 70, 27, 82, 12) + text(111, 22, '4 のまま待つ', 'wi-h-c')),
  ) +
  tone(
    'b',
    phone(20, 62) +
      `<g class="wi-k-rv" style="${span(4, 24)}">${stairs(42, 71, 3, 0, 7, 3)}</g>` +
      grow(70, 53, 82, 18, 26, 62, '送信'),
  ) +
  path('wi-h-dl', 'M42 39H152M42 71H152');

/* 5: 親機の確認応答 */
const answer = (): string =>
  tone(
    'b',
    phone(24, 46) +
      path('wi-h-l wi-h-dr wi-k-dr', 'M40 36H112', ` pathLength="1" style="${span(4, 26)}"`) +
      appear(25, path('wi-h-l', 'M107 32L112 36L107 40')) +
      text(76, 28, 'データ', 'wi-h-c'),
  ) +
  ap(136, 47) +
  tone(
    'ok',
    path('wi-h-l wi-h-dr wi-k-dr', 'M112 54H40', ` pathLength="1" style="${span(36, 56)}"`) +
      appear(55, path('wi-h-l', 'M45 50L40 54L45 58M18 68l4 4l8 -9')) +
      text(76, 70, '確認応答', 'wi-h-c'),
  );

/* 6: 同時に 0 になると重なる */
const burst = (x: number, y: number): string =>
  path(
    'wi-h-l',
    Array.from({ length: 10 }, (_, i) => {
      const t = (i * Math.PI) / 5 + 0.2,
        p = (r: number): string => `${(x + Math.cos(t) * r).toFixed(1)} ${(y + Math.sin(t) * r * 0.8).toFixed(1)}`;
      return `M${p(10)}L${p(17)}`;
    }).join(''),
  );
const clash = (): string =>
  tone('a', pc(24, 48) + appear(4, text(24, 28, 0, 'wi-h-c wi-h-n wi-h-lg')) + arcs(34, 46, 1, 3, 14)) +
  tone('b', phone(136, 48) + appear(4, text(136, 28, 0, 'wi-h-c wi-h-n wi-h-lg')) + arcs(130, 46, -1, 3, 14)) +
  ap(80, 50) +
  tone('bad', appear(34, burst(80, 30) + text(80, 74, '重なって読めない', 'wi-h-c')));

/* 7: くじの範囲を広げる */
const widen = (): string =>
  [15, 31, 63]
    .map((m, i) => {
      const y = 12 + i * 23,
        w = (m + 1) * 1.15;
      return (
        text(6, y + 11.5, `${i + 1} 回目`, '', 'start') +
        tone(
          'b',
          grow(40, y, w, 16, 4 + i * 20, 18 + i * 20) +
            appear(18 + i * 20, text(44 + w, y + 12, `0〜${m}`, 'wi-h-c wi-h-n', 'start')),
        )
      );
    })
    .join('');

/* 8: 同じ量を送る時間。長さは 802.11g で 1,500 バイトを送る 0.25 ミリ秒と 2.1 ミリ秒の比 */
const slower = (): string =>
  tone(
    'a',
    text(8, 16, '近くの端末', 'wi-h-c', 'start') +
      grow(8, 22, 17.6, 14, 4, 10) +
      appear(10, text(30, 33, '54 Mbps', 'wi-h-c wi-h-n', 'start')),
  ) + tone('b', text(8, 55, '遠くの端末', 'wi-h-c', 'start') + grow(8, 61, 144, 14, 14, 62, '6 Mbps'));

const fig = (label: string, body: string): string =>
  `<svg viewBox="0 0 160 86" role="img" aria-label="${label}">${body}</svg>`;

export const STEPS: readonly HowStep[] = [
  {
    h: '空きを待つ',
    fig: fig('ノート PC が電波を出している間、スマホが待つ図', listen()),
    p: '端末は送信の前に電波を受信して、ほかの端末の送信が終わるまで待ちます。',
    anim: 4,
  },
  {
    h: 'カウントダウンの数を決める',
    fig: fig('0〜15 の数の中からスマホが 3、ノート PC が 7 を選ぶ図', draw()),
    p: '同時に送信を始めないように、端末ごとに 0〜15 の数をランダムに決めます。',
    anim: 4,
  },
  {
    h: 'カウントダウンする',
    fig: fig('ノート PC の数が 7 から 4 まで、スマホの数が 3 から 0 まで減る図', countdown()),
    p: '電波が止まっている間は 9 マイクロ秒ごとに数を 1 ずつ減らします。',
    anim: 4.5,
  },
  {
    h: '0 になったら送信する',
    fig: fig('先に 0 になったスマホが送信し、ノート PC は残りの数 4 を保って待つ図', first()),
    p: '先に 0 になった端末が送信し、ほかの端末は残りの数を保って待ちます。',
    anim: 4.5,
  },
  {
    h: '確認応答を受け取る',
    fig: fig('スマホがデータを送り、親機が短い確認応答を返す図', answer()),
    p: '親機はデータを受け取るとすぐに「届いた」という短い確認応答（ACK）を返します。',
    anim: 4,
  },
  {
    h: '送信が衝突する',
    fig: fig('ノート PC とスマホの数が同時に 0 になり、電波が親機の位置で重なる図', clash()),
    p: '2 台が同時に 0 になると電波が重なり、親機はどちらも読み取れません。',
    anim: 4,
  },
  {
    h: '数の範囲を広げる',
    fig: fig('数を選ぶ範囲が 1 回目は 0〜15、2 回目は 0〜31、3 回目は 0〜63 と広がる図', widen()),
    p: '確認応答が来なければ、数を選ぶ範囲を約 2 倍に広げて再送します。',
    anim: 4.5,
  },
  {
    h: '電波が弱いとき',
    fig: fig('同じ量のデータを送る時間の比較。54 Mbps のバーは短く、6 Mbps のバーはその約 8 倍の長さ', slower()),
    p: '電波の弱い端末は伝送速度（1 秒に送るビット数）を下げるので、同じ量のデータを送る時間が長くなります。',
    anim: 4.5,
  },
];
