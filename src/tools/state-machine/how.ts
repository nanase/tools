/**
 * ステートマシンのしくみの工程。押すと動く部品には sm-k-*（動き）と sm-e-*（動く時間の窓）を付ける
 * （keyframes は style.css、決まりは styles/how.css）
 */
import type { HowStep } from '@lib/ui/how';

/** 状態の丸と名前。k は丸に、kt は名前に足すクラス */
const st = (x: number, y: number, t: string, on = false, k = '', kt = ''): string =>
  `<circle class="hs${on ? ' on' : ''}${k ? ` ${k}` : ''}" cx="${x}" cy="${y}" r="17"/><text class="ht${on ? ' on' : ''}${kt ? ` ${kt}` : ''}" x="${x}" y="${y + 4.5}" text-anchor="middle">${t}</text>`;
/** 今の状態の印が来る状態（止まった絵では印のない状態）と、印が去る状態（止まった絵で印のある状態） */
const lit = (e: string): [string, string] => [`sm-k-on ${e}`, `sm-k-ont ${e}`];
const unlit = (e: string): [string, string] => [`sm-k-off ${e}`, `sm-k-offt ${e}`];
const ar = (d: string, cls = 'ha'): string => `<path class="${cls}" d="${d}" marker-end="url(#sm-hwa)"/>`;
/** 始めから順に引かれる線（長さを 1 にして破線で隠す） */
const draw = (c: string, d: string, e = ''): string =>
  `<path class="${c} sm-k-draw${e ? ` ${e}` : ''}" pathLength="1" d="${d}"/>`;
/** 右向きの矢じり（先が x, y）。線を引き終えたときに出す（e はその時間の窓）。marker の矢じりと同じ大きさ */
const tip = (x: number, y: number, e: string, on = false): string =>
  `<path class="hah${on ? ' on' : ''} sm-k-tip ${e}" d="M${x - 9} ${y - 4.5}L${x} ${y}L${x - 9} ${y + 4.5}Z"/>`;
/* 矢印の marker は図ごとに別の id にする。同じ id が 2 つあると参照は最初の図へ向き、その図を隠すとほかの図の矢印が消える。
   矢じり（marker の中）には動きを付けない（Chrome では marker の中の動きが描き直されず、始まりの姿のまま止まる） */
let figs = 0;
const fig = (s: string): string => {
  const hwa = `sm-hwa${figs++}`;
  return `<svg class="sm-mini" viewBox="0 0 200 80" aria-hidden="true"><defs><marker id="${hwa}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path class="hah" d="M0 0L10 5L0 10Z"/></marker></defs>${s.replaceAll('url(#sm-hwa)', `url(#${hwa})`)}</svg>`;
};

/** 押すと動く。anim は動きの 1 周の秒数 */
export const HOW: readonly HowStep[] = [
  {
    h: '状態',
    /* 今の状態の印が 青 → 待ち → 黄 → 青 と 1 つずつ移り、いつも 1 つだけにある */
    fig: fig(
      `${st(40, 40, '青', true, ...unlit('sm-e-a'))}${st(100, 40, '待ち', false, ...lit('sm-e-b'))}${st(160, 40, '黄', false, ...lit('sm-e-c'))}`,
    ),
    anim: 4,
    p: '機械の今の段階を状態といい、常に決まった状態のどれか 1 つにあります。',
  },
  {
    h: '入力で移る',
    /* 「押す」が来て、矢印をたどり、印が青から待ちへ移る */
    fig: fig(
      `${st(36, 46, '青', false, ...lit('sm-e-sw'))}${st(164, 46, '待ち', true, ...unlit('sm-e-sw'))}${draw('ha', 'M55 46H138', 'sm-e-go')}${tip(146, 46, 'sm-e-tip')}<text class="ht sm-k-in sm-e-in" x="100" y="36" text-anchor="middle">押す</text>`,
    ),
    anim: 4,
    p: '押す・入れるといった入力を受けると矢印の先の状態へ移ります。',
  },
  {
    h: '時間で移る',
    /* 待ちに入ってからの時間を輪が 1 周刻み、印が待ちから黄へ移ると輪は消える（止まった絵に輪は無い） */
    fig: fig(
      `${st(36, 46, '待ち', false, ...lit('sm-e-sw'))}<g class="sm-k-gone sm-e-gone">${draw('hring', 'M36 22A24 24 0 1 1 36 70A24 24 0 1 1 36 22', 'sm-e-tm')}</g>${st(164, 46, '黄', true, ...unlit('sm-e-sw'))}${ar('M64 46H145', 'ha hd')}<text class="ht" x="103" y="36" text-anchor="middle">2.5 秒</text>`,
    ),
    anim: 4,
    p: '状態に入ってから 2.5 秒のような決めた時間がたつと次の状態へ移ります。',
  },
  {
    h: '受け付けない入力',
    /* 「押す」が来て、×で退けられ、「変化なし」が出る。待ちの印は動かない */
    fig: fig(
      `${st(64, 48, '待ち', true)}<text class="ht nc sm-k-in sm-e-nc" x="64" y="20" text-anchor="middle">変化なし</text><path class="hx sm-k-pop sm-e-x" d="M114 42l14 12M128 42l-14 12"/><text class="ht sm-k-push sm-e-in" x="140" y="53">押す</text>`,
    ),
    anim: 4,
    p: '現在の状態から矢印の出ていない入力を受けても状態は変わりません。',
  },
  {
    h: '回路にする',
    /* 入力（上の入口）と FF の今の状態（下の入口・橙）がゲートに届き、ゲートの出す次の状態が FF に入る。
       AND の形なので、入力 0（灰）と今の状態 1（橙）から出力は 0（灰） */
    fig: fig(
      `${draw('hw2', 'M8 38H40', 'sm-e-in2')}${tip(48, 38, 'sm-e-h1')}<text class="ht" x="8" y="32">入力</text><path class="gb" d="M48 30H66A16 16 0 0 1 66 62H48Z"/>` +
        `${draw('hw2', 'M82 46H108', 'sm-e-nx')}${tip(116, 46, 'sm-e-h2')}<rect class="gb" x="116" y="26" width="44" height="40" rx="2"/><text class="ht" x="138" y="51" text-anchor="middle">FF</text>` +
        `${draw('hw2 on', 'M160 46H184V74H30V54H40', 'sm-e-in2')}${tip(48, 54, 'sm-e-h1', true)}`,
    ),
    anim: 4,
    p: 'フリップフロップ（FF）が状態を記憶し、入力と現在の状態からゲートが次の状態を決めます。',
  },
];
