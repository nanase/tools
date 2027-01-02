/**
 * しくみの工程。図は viewBox 0 0 160 86 の SVG で、線と塗りのクラスは style.css の .arq-how にある:
 * arq-h-w 通信の線、arq-h-dv・arq-h-dl 機器の面と線、arq-h-l 色付きの線、arq-h-f 色付きの塗り、arq-h-c 色付きの文字、arq-h-r 残り時間のバーの背景。
 * 色は囲む g の arq-c-req（ARP リクエスト）・arq-c-rep（ARP リプライ）・arq-c-data（データ）で決める。
 * 押すと動く部品には arq-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import type { HowStep } from '@lib/ui/how';
import { type Frame, HOSTS, type Tone } from './core';

const text = (x: number, y: number, s: string, c = '', anchor = 'middle'): string =>
  `<text class="${c}" x="${x}" y="${y}" text-anchor="${anchor}">${s}</text>`;
const path = (c: string, d: string, more = ''): string => `<path class="${c}" d="${d}"${more}/>`;
const tone = (t: Tone, s: string): string => `<g class="arq-c-${t}">${s}</g>`;
/** 1 周の a% から b% までの間に動かす */
const span = (a: number, b: number): string => `--how-e:linear(0,0 ${a}%,1 ${b}%,1)`;
/** 途中から現れる部品 */
const appear = (a: number, s: string): string => `<g class="arq-k-in" style="${span(a, a + 4)}">${s}</g>`;
/** 伸びる矢印。線を引き終えてから矢じりを出す */
function arrow(x0: number, y0: number, x1: number, y1: number, a: number, b: number): string {
  const th = Math.atan2(y1 - y0, x1 - x0),
    p = (d: number): string => `${(x1 - 6 * Math.cos(th + d)).toFixed(1)} ${(y1 - 6 * Math.sin(th + d)).toFixed(1)}`;
  return (
    path('arq-h-l arq-h-dr arq-k-dr', `M${x0} ${y0}L${x1} ${y1}`, ` pathLength="1" style="${span(a, b)}"`) +
    appear(b - 1, path('arq-h-l', `M${p(0.6)}L${x1} ${y1}L${p(-0.6)}`))
  );
}
/** (dx, dy) だけ離れた位置から進んでくる封筒 */
const fly = (x: number, y: number, dx: number, dy: number, a: number, b: number): string =>
  `<g class="arq-k-go" style="--arq-x:${dx}px;--arq-y:${dy}px;${span(a, b)}">${appear(
    a,
    path('arq-h-f', `M${x - 7} ${y - 5}h14v10h-14z`) + path('arq-h-fl', `M${x - 6} ${y - 4}l6 5l6 -5`),
  )}</g>`;

const pc = (x: number, y: number): string =>
  path('arq-h-dv', `M${x - 9} ${y - 7}h18v12h-18z`) + path('arq-h-dl', `M${x - 12} ${y + 8}h24`);
const server = (x: number, y: number): string =>
  path('arq-h-dv', `M${x - 8} ${y - 11}h16v20h-16z`) +
  path('arq-h-dl', `M${x - 8} ${y - 4.3}h16M${x - 8} ${y + 2.4}h16M${x - 4} ${y - 7.6}h3M${x - 4} ${y - 1}h3`);
const router = (x: number, y: number): string =>
  `<ellipse class="arq-h-dv" cx="${x}" cy="${y}" rx="13" ry="8"/>` +
  path('arq-h-dl', `M${x - 7} ${y}h14M${x + 4} ${y - 2.5}l3 2.5l-3 2.5M${x - 4} ${y - 2.5}l-3 2.5l3 2.5`);
const hub = (x: number, y: number): string =>
  path('arq-h-dv', `M${x - 13} ${y - 6}h26v12h-26z`) +
  path('arq-h-dl', `M${x - 9} ${y + 2}h3M${x - 2} ${y + 2}h3M${x + 5} ${y + 2}h3`);

const Y = [15, 43, 71];
/** スイッチにつながるパソコンと 3 台の機器。only の機器だけを濃く描く */
const lan = (only?: number): string =>
  path('arq-h-w', `M20 43H72${Y.map((y) => `M72 43L106 ${y}`).join('')}`) +
  pc(20, 42) +
  text(20, 62, HOSTS.pc.name) +
  hub(72, 43) +
  (['pr', 'tv', 'nas'] as const)
    .map(
      (id, i) =>
        `<g${only === undefined || only === i ? '' : ' class="arq-h-dim"'}>${path('arq-h-dv', `M106 ${Y[i] - 10}h48v20h-48z`)}${text(130, Y[i] + 3.2, HOSTS[id].name, 'arq-h-b')}</g>`,
    )
    .join('');
const PR: Pick<Frame, 'dst' | 'tpa'> = { dst: HOSTS.pr.mac, tpa: HOSTS.pr.ip };
const TAIL = `…${PR.dst.slice(-5)}`;

/* 1: IP アドレスは分かっていて、宛先 MAC が空いている */
const blank = (): string =>
  pc(20, 42) +
  text(20, 62, HOSTS.pc.name) +
  tone(
    'data',
    `<g class="arq-k-go" style="--arq-x:-20px;--arq-y:0px;${span(4, 24)}">${appear(
      4,
      path('arq-h-l', 'M44 18h110v50h-110z') +
        text(50, 35, '宛先 IP', '', 'start') +
        text(149, 35, PR.tpa, 'arq-h-b arq-h-mono', 'end') +
        text(50, 56, '宛先 MAC', '', 'start'),
    )}</g>${appear(34, path('arq-h-l arq-h-da', 'M95 45h54v16h-54z') + text(122, 56.5, '？', 'arq-h-c arq-h-b'))}`,
  );

/* 2: ARP リクエストが全員に届く */
const asking = (): string =>
  lan() +
  tone(
    'req',
    text(6, 16, `${PR.tpa} は？`, 'arq-h-c arq-h-b', 'start') +
      `<g class="arq-k-out" style="--how-e:linear(0,0 32%,1 32%,1)">${fly(58, 43, -26, 0, 4, 32)}</g>` +
      Y.map((y) => fly(92, 43 + ((y - 43) * 20) / 34, -20, ((43 - y) * 20) / 34, 32, 60)).join(''),
  );

/* 3: プリンタだけが応答する */
const answer = (): string =>
  lan(0) +
  tone(
    'rep',
    arrow(103, 21, 84, 36, 6, 28) +
      arrow(58, 47, 34, 47, 32, 54) +
      appear(54, text(6, 80, PR.dst, 'arq-h-c arq-h-b arq-h-mono', 'start')),
  );

/* 4: 保存した MAC アドレスで、2 回目はすぐに送る */
const saved = (): string =>
  text(8, 12, 'ARP テーブル', '', 'start') +
  '<rect class="arq-h-r" x="8" y="31" width="144" height="5" rx="2.5"/>' +
  tone(
    'rep',
    text(8, 26, PR.tpa, 'arq-h-b arq-h-mono', 'start') +
      text(152, 26, TAIL, 'arq-h-c arq-h-b arq-h-mono', 'end') +
      `<rect class="arq-h-f arq-k-bar" style="${span(4, 64)}" x="8" y="31" width="90" height="5" rx="2.5"/>`,
  ) +
  pc(20, 59) +
  text(20, 79, HOSTS.pc.name) +
  path('arq-h-dv', 'M106 50h48v20h-48z') +
  text(130, 63.2, HOSTS.pr.name, 'arq-h-b') +
  tone('data', arrow(36, 60, 102, 60, 22, 56) + appear(22, text(69, 53, 'データ', 'arq-h-c arq-h-b')));

/* 5: 区間ごとに宛先 MAC が変わり、宛先 IP は変わらない */
const outside = (): string => {
  const col = (x: number, m: string, a: number): string =>
    appear(a, text(x, 60, m, 'arq-h-c arq-h-b') + text(x, 77, HOSTS.web.ip, 'arq-h-b arq-h-mono arq-h-sm'));
  return (
    pc(18, 18) +
    text(20, 38, HOSTS.pc.name) +
    router(82, 18) +
    text(82, 38, HOSTS.rt.name) +
    server(142, 18) +
    text(134, 38, HOSTS.web.name) +
    path('arq-h-dl arq-h-thin', 'M4 46H156M4 66H156') +
    text(4, 60, 'MAC', '', 'start') +
    text(4, 77, 'IP', '', 'start') +
    tone(
      'data',
      arrow(34, 17, 65, 17, 6, 26) +
        col(56, HOSTS.rt.name, 6) +
        arrow(99, 17, 130, 17, 34, 56) +
        col(122, '次の機器', 34),
    )
  );
};

/* 6: スイッチは宛先のポートだけに送る */
const ports = (): string =>
  lan(0) +
  text(97, 20, '2', 'arq-h-b') +
  tone(
    'data',
    arrow(34, 39, 57, 39, 6, 24) +
      appear(26, text(6, 80, `${TAIL} → ポート 2`, 'arq-h-c arq-h-b', 'start')) +
      arrow(84, 33, 103, 17, 36, 58),
  );

const fig = (label: string, body: string): string =>
  `<svg viewBox="0 0 160 86" role="img" aria-label="${label}">${body}</svg>`;

export const STEPS: readonly HowStep[] = [
  {
    h: '宛先 MAC が必要になる',
    fig: fig('パソコンが送るデータに宛先 IP の 192.0.2.20 は入っているが、宛先 MAC が空いている図', blank()),
    p: '同じネットワーク内では宛先を MAC アドレスで指定するので、IP アドレスだけではデータを送信できません。',
    anim: 4,
  },
  {
    h: '全員に問い合わせる',
    fig: fig('パソコンの ARP リクエストがスイッチで分かれ、プリンタ・テレビ・NAS に届く図', asking()),
    p: '送信元は IP アドレスを書いた ARP リクエストをネットワーク内の全員に送信します。',
    anim: 4.5,
  },
  {
    h: '本人だけが応答する',
    fig: fig('プリンタだけが自分の MAC アドレスをパソコンに返す図', answer()),
    p: 'その IP アドレスの機器だけが自分の MAC アドレスを ARP リプライで返します。',
    anim: 4.5,
  },
  {
    h: '結果を保存する',
    fig: fig('ARP テーブルの残り時間のバーが短くなる間に、パソコンがプリンタへデータを直接送る図', saved()),
    p: '調べた MAC アドレスは有効期間が過ぎるまで ARP テーブルに保存し、次の送信で使います。',
    anim: 4.5,
  },
  {
    h: '家の外はルータに渡す',
    fig: fig('宛先 MAC はルータ、次の機器の順に変わり、宛先 IP は Web サーバのまま変わらない図', outside()),
    p: '外のサーバに送信するときはルータの MAC アドレスを宛先にし、宛先 IP はサーバのままにします。',
    anim: 4.5,
  },
  {
    h: '宛先のポートに送る',
    fig: fig('スイッチが宛先の MAC アドレスからポート 2 を選び、プリンタだけにデータを送る図', ports()),
    p: 'スイッチは MAC アドレスとポート番号の対応を記録し、宛先の機器がつながるポートだけに送信します。',
    anim: 4.5,
  },
];
