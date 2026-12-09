/**
 * カードの図柄: マウスを乗せている間（タッチでは指が触れている間）だけ、図柄の時刻を進めて描き直す。
 * 離すと時刻を逆に戻して止まっている絵へ帰る。1 周より長く動かしたときは、1 周で割った余りの分だけ戻す。
 * 図柄の式（lib/cards/arts/<キー>.ts と tools/<id>/card-<キー>.ts）は、その図柄に初めて乗せたときに読み込む。
 * 動きを減らす設定では動かさない
 */
import type { ArtModule } from '@lib/cards/draw';
import { perfNow } from '@lib/num/clock';
import { $$ } from '@lib/ui/dom';
import { RM } from '@lib/ui/motion';

/** 図柄のキー（data-art）から、その図柄のファイルを読み込む関数。キーはファイル名から取る */
const LOAD: Record<string, () => Promise<ArtModule>> = Object.fromEntries(
  Object.entries(import.meta.glob<ArtModule>(['@lib/cards/arts/*.ts', '../tools/*/card-*.ts'])).map(([p, f]) => [
    p.replace(/^.*\/(card-)?|\.ts$/g, ''),
    f,
  ]),
);

/** 戻すのにかける最長の時間 [s]。それより短く動かしたときは同じ速さで戻す */
const BACK = 0.6;

/** 動かしている図柄。進めているときは t = t1 + (now − at)、戻しているときは t1 から back 秒かけて 0 へ */
interface Live {
  at: number;
  t1: number;
  back: number;
}

/** 読み込み始めた図柄 */
const loading = new Map<string, Promise<void>>();
/** 読み込み終えた図柄の式 */
const arts = new Map<string, ArtModule>();
const live = new Map<SVGSVGElement, Live>();
/** ビルド時に出した、止まっているときの図柄 */
const still = new Map<SVGSVGElement, string>();
let raf = 0,
  tick = 0;

/** 図柄の今の時刻 [s]。戻し終えたら null */
function timeOf(m: Live, now: number): number | null {
  const s = Math.max(0, (now - m.at) / 1000);
  if (!m.back) return m.t1 + s;
  if (s >= m.back) return null;
  const p = s / m.back;
  return m.t1 * (1 - p * p * (3 - 2 * p));
}

function step(now: number): void {
  tick = perfNow();
  for (const [svg, m] of live) {
    const t = timeOf(m, now),
      key = svg.dataset.art ?? '';
    if (t === null) {
      live.delete(svg);
      svg.innerHTML = still.get(svg) ?? svg.innerHTML;
    } else if (arts.has(key) || !LOAD[key]) svg.innerHTML = arts.get(key)?.art(t) ?? '';
    /* 読み込み中の図柄は、届くまで止まっている絵のまま */
  }
  raf = live.size ? requestAnimationFrame(step) : 0;
}

/** 描画を予約する。予約したまま描画が届かなくなっていたら（画面が隠れた間に落ちたなど）予約し直す */
function kick(): void {
  if (!live.size || (raf && perfNow() - tick < 250)) return;
  if (raf) cancelAnimationFrame(raf);
  tick = perfNow();
  raf = requestAnimationFrame(step);
}

/** 図柄のファイルを読み込む（同じ図柄は 1 回だけ） */
function load(key: string): Promise<void> {
  let p = loading.get(key);
  if (!p) {
    p = (LOAD[key]?.() ?? Promise.resolve(undefined)).then((a) => {
      if (a) arts.set(key, a);
    });
    loading.set(key, p);
  }
  return p;
}

export function play(svg: SVGSVGElement): void {
  if (RM.matches) return;
  if (!still.has(svg)) still.set(svg, svg.innerHTML);
  const m = live.get(svg),
    now = perfNow();
  /* 戻している途中なら、その時刻から進め直す */
  live.set(svg, { at: now, t1: m ? (timeOf(m, now) ?? 0) : 0, back: 0 });
  void load(svg.dataset.art ?? '').then(kick);
}

function stop(svg: SVGSVGElement): void {
  const m = live.get(svg);
  if (!m || m.back) return;
  const now = perfNow(),
    t = timeOf(m, now) ?? 0,
    /* t と t + 1 周は同じ絵なので、余りへ移しても見た目は変わらない */
    loop = arts.get(svg.dataset.art ?? '')?.loop,
    t1 = loop ? t % loop : t;
  if (t1 > 0) live.set(svg, { at: now, t1, back: Math.min(BACK, t1) });
  else {
    live.delete(svg);
    svg.innerHTML = still.get(svg) ?? svg.innerHTML;
  }
}

/** 図柄を動かすのをやめて忘れる（図柄の要素を捨てるとき） */
export function drop(svg: SVGSVGElement): void {
  live.delete(svg);
  still.delete(svg);
}

for (const svg of $$<SVGSVGElement>('a.unit svg[data-art]')) {
  const card = svg.closest('a') as HTMLAnchorElement;
  /* タッチでは指を置いたときに pointerenter、離すか画面を動かしたときに pointerleave が届く。
     トップの一覧では行の小さな図柄を止めたままにし、浮かべたカード（scripts/home.ts）で動かす */
  card.addEventListener('pointerenter', () => {
    if (!card.closest('[data-view="list"]')) play(svg);
  });
  card.addEventListener('pointerleave', () => stop(svg));
}
