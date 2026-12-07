/**
 * カードの図柄: マウスを乗せている間（タッチでは指が触れている間）だけ、図柄の時刻を進めて描き直す。
 * 離すと時刻を逆に戻して止まっている絵へ帰る。1 周より長く動かしたときは、1 周で割った余りの分だけ戻す。
 * 図柄の式（lib/cards/card-art.ts）は、初めて乗せたときに読み込む。動きを減らす設定では動かさない
 */
import { perfNow } from '@lib/num/clock';
import { $$ } from '@lib/ui/dom';
import { RM } from '@lib/ui/motion';

type Arts = typeof import('@lib/cards/card-art');

/** 戻すのにかける最長の時間 [s]。それより短く動かしたときは同じ速さで戻す */
const BACK = 0.6;

/** 動かしている図柄。進めているときは t = t1 + (now − at)、戻しているときは t1 から back 秒かけて 0 へ */
interface Live {
  at: number;
  t1: number;
  back: number;
}

let arts: Promise<Arts> | undefined;
/** 読み込み終えた図柄の式 */
let lib: Arts | undefined;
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

function step(now: number, A: Arts['ART']): void {
  tick = perfNow();
  for (const [svg, m] of live) {
    const t = timeOf(m, now);
    if (t === null) {
      live.delete(svg);
      svg.innerHTML = still.get(svg) ?? svg.innerHTML;
    } else svg.innerHTML = A[svg.dataset.art ?? '']?.(t) ?? '';
  }
  raf = live.size ? requestAnimationFrame((n) => step(n, A)) : 0;
}

/** 描画を予約する。予約したまま描画が届かなくなっていたら（画面が隠れた間に落ちたなど）予約し直す */
function kick(A: Arts['ART']): void {
  if (!live.size || (raf && perfNow() - tick < 250)) return;
  if (raf) cancelAnimationFrame(raf);
  tick = perfNow();
  raf = requestAnimationFrame((n) => step(n, A));
}

export function play(svg: SVGSVGElement): void {
  if (RM.matches) return;
  if (!still.has(svg)) still.set(svg, svg.innerHTML);
  const m = live.get(svg),
    now = perfNow();
  /* 戻している途中なら、その時刻から進め直す */
  live.set(svg, { at: now, t1: m ? (timeOf(m, now) ?? 0) : 0, back: 0 });
  arts ??= import('@lib/cards/card-art');
  void arts.then((a) => {
    lib = a;
    kick(a.ART);
  });
}

export function stop(svg: SVGSVGElement): void {
  const m = live.get(svg);
  if (!m || m.back) return;
  const now = perfNow(),
    t = timeOf(m, now) ?? 0,
    /* t と t + 1 周は同じ絵なので、余りへ移しても見た目は変わらない */
    loop = lib?.LOOP[svg.dataset.art ?? ''],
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
