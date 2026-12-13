/**
 * カードの図柄: マウスを乗せている間（タッチでは指が触れている間）だけ、図柄の時刻を進めて描き直す。
 * 離すと時刻を逆に戻して止まっている絵へ帰る。1 周より長く動かしたときは、1 周で割った余りの分だけ戻す。
 * 図柄の式（lib/cards/arts/<キー>.ts と tools/<id>/card-<キー>.ts）は、その図柄に初めて乗せたときに読み込む。
 * 読めなければ止まっている絵のまま何も知らせず、次に乗せたときに読み直す。
 * Safari は失敗した import() を覚えて取り直せないので、import() に失敗したら Worker（card-worker.ts）に絵を頼む。
 * 動きを減らす設定では動かさない
 */
import type { ArtModule } from '@lib/cards/draw';
import { perfNow } from '@lib/num/clock';
import { $$ } from '@lib/ui/dom';
import { RM } from '@lib/ui/motion';
import { LOAD } from './card-arts';
import type { CardReply } from './card-worker';

/** 戻すのにかける最長の時間 [s]。それより短く動かしたときは同じ速さで戻す */
const BACK = 0.6;

/** 動かしている図柄。進めているときは t = t1 + (now − at)、戻しているときは t1 から back 秒かけて 0 へ */
interface Live {
  at: number;
  t1: number;
  back: number;
}

/** 読み込み中か、読み込み終えた図柄 */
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

/** import() に失敗した図柄の絵を作る Worker（作ったら使い続ける） */
let helper: Worker | null = null;
/** Worker の返事を待っている図柄（key → 返事の受け取り） */
const replies = new Map<string, (r: CardReply) => void>();

/** Worker に key の図柄の時刻 t の絵を頼む。Worker が落ちたら絵のない返事になる */
function ask(key: string, t: number): Promise<CardReply> {
  return new Promise((resolve) => {
    if (!helper) {
      const w = new Worker(new URL('./card-worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (e: MessageEvent<CardReply>) => {
        replies.get(e.data.key)?.(e.data);
        replies.delete(e.data.key);
      };
      w.onerror = (e) => {
        e.preventDefault();
        w.terminate();
        helper = null;
        for (const f of replies.values()) f({ key });
        replies.clear();
      };
      helper = w;
    }
    replies.set(key, resolve);
    helper.postMessage({ key, t });
  });
}

/**
 * Worker に絵を頼む図柄。描くのは直前に届いた絵で、次の時刻の絵をその場で頼んでおく
 * （Worker の返事は 1 コマほど遅れる）。読めなければ拒否する
 */
async function fromWorker(key: string): Promise<ArtModule> {
  const first = await ask(key, 0);
  if (first.svg === undefined || first.loop === undefined) throw new Error(`図柄 ${key} を読めません`);
  let svg = first.svg,
    busy = false;
  return {
    loop: first.loop,
    art(t) {
      if (!busy) {
        busy = true;
        void ask(key, t).then((r) => {
          busy = false;
          if (r.svg !== undefined) svg = r.svg;
        });
      }
      return svg;
    },
  };
}

/** 図柄のファイルを読み込む（同じ図柄は 1 回だけ。失敗は覚えない）。import() に失敗したら Worker に絵を頼む形にする */
function load(key: string): Promise<void> {
  let p = loading.get(key);
  if (!p) {
    p = (LOAD[key]?.() ?? Promise.resolve(undefined))
      .catch(() => fromWorker(key))
      .then((a) => {
        if (a) arts.set(key, a);
      });
    loading.set(key, p);
    p.catch(() => loading.delete(key));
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
  void load(svg.dataset.art ?? '').then(kick, () => {});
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
