import { onContextLoss } from '@lib/gfx/context-loss';
import { initToolPage } from '@lib/page/tool-page';
import { $, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { PickMenu } from '@lib/ui/pick-menu';
import { Desk, type Press } from './desk';
import { Film, type Trace } from './film';
import { copySnap, Flow, type View } from './flow';
import { FACE, fromKeyboard, SAMPLES, SAY } from './keys';
import { type Key, N, type Snap } from './machine';
import { Stage } from './stage';
import { caption, howNo, pressLine, tally } from './words';

initToolPage();
const box = $('#cal-film'),
  solid = $<HTMLCanvasElement>('#cal-gl'),
  go = $<HTMLButtonElement>('#cal-go'),
  step = $<HTMLButtonElement>('#cal-step'),
  end = $<HTMLButtonElement>('#cal-end'),
  bar = $('#cal-bar'),
  film = new Film(box, $<HTMLCanvasElement>('#cal-over'));

/** ゆっくり再生。実際の速さで動かしている間は null */
let flow: Flow | null = null,
  playing = false,
  slow = 0;

/* ---------- 実際の速さの電卓 ---------- */
const desk = new Desk();
let last: Press | null = null;
/** 答えが表示に出る時刻 [ms]。それまでは押す前の数を出しておく */
let ready = 0;
/** 押しているキーと、沈めたままにしておく時刻 [ms]。速く打っても、沈むのが見えるようにする */
let held: Key | null = null,
  up = 0;
/** 押したままのポインタ。離すまでキーを沈めておく */
const downs = new Set<number>();
const SINK_MS = 110;
const none = (): number[] => Array<number>(N).fill(0);
const trace = { key: null as Key | null, line: 0, fresh: { A: none(), B: none(), C: none() }, work: 0 };
/** 例を打つ間に残っているキー */
let queue: Key[] = [],
  next = 0;

function press(key: Key): void {
  flow = null;
  const now = performance.now(),
    p = desk.press(key);
  held = key;
  up = now + SINK_MS;
  trace.key = key;
  trace.line = 1;
  if (p) {
    last = p;
    ready = now + p.secs * 1000;
    const { regs } = desk,
      n = tally(p.evs);
    for (const r of ['A', 'B', 'C'] as const)
      for (let i = 0; i < N; i++) if (regs[r].m[i] !== p.prev[r].m[i]) trace.fresh[r][i] = 1;
    if (n.add || n.sub) trace.work = 1;
  }
  sync();
  setText('#cal-out', spoken());
  wake();
}
const spoken = (): string => {
  /* 演算は押した直後だけ読む。数を打つ間も読むと、数の後に押したように聞こえる */
  const op = last?.key === desk.regs.op ? desk.regs.op : null;
  return `${desk.error ? 'エラー ' : ''}${desk.text.replace(/\.$/, '').replace('-', 'マイナス ')}${op ? ` ${SAY[op]}` : ''}`;
};
/** 人が押したキー。例を打っている途中なら、残りをやめる */
function tap(key: Key): void {
  queue = [];
  menu.set('');
  press(key);
}
function fade(dt: number): boolean {
  let live = false;
  const down = (v: number, s: number): number => {
    const q = RM.matches ? 0 : Math.max(0, v - dt / s);
    if (q > 0) live = true;
    return q;
  };
  trace.line = down(trace.line, 0.45);
  trace.work = down(trace.work, 0.9);
  for (const a of Object.values(trace.fresh)) for (let i = 0; i < N; i++) a[i] = down(a[i], 0.7);
  return live;
}
/** 跡は、消え際をなめらかにして渡す */
const soft = (v: number): number => v * v * (3 - 2 * v);
const traced = (): Trace => ({
  key: trace.key,
  line: soft(trace.line),
  work: soft(trace.work),
  fresh: { A: trace.fresh.A.map(soft), B: trace.fresh.B.map(soft), C: trace.fresh.C.map(soft) },
});

/* ---------- ゆっくり再生 ---------- */
function replay(run: boolean): void {
  while (queue.length) press(queue.shift() as Key);
  const { take } = desk;
  if (!take) return;
  held = null;
  flow = new Flow(take);
  slow = 0;
  playing = run;
  sync();
  wake();
}
function toEnd(): void {
  flow = null;
  sync();
  wake();
}
go.onclick = () => {
  if (!flow) replay(!RM.matches);
  else {
    playing = !playing;
    sync();
    wake();
  }
};
step.onclick = () => {
  if (!flow) replay(false);
  playing = false;
  flow?.stepOne();
  if (flow && !flow.busy) flow = null;
  sync();
  wake();
};
end.onclick = toEnd;

/* ---------- 計算の例 ---------- */
const menu = new PickMenu($('#cal-pick'), sample);
function sample(v: string): void {
  const keys = SAMPLES.find((s) => s.v === v)?.keys ?? '';
  menu.set(v);
  press('C');
  queue = [...keys] as Key[];
  next = performance.now() + 250;
  if (RM.matches) while (queue.length) press(queue.shift() as Key);
  wake();
}
$('#cal-how').addEventListener('click', () => {
  sample('carry');
  replay(!RM.matches);
  box.scrollIntoView({ block: 'center', behavior: RM.matches ? 'auto' : 'smooth' });
});

/* ---------- 文とボタン ---------- */
function sync(): void {
  const b = flow?.beat ?? null,
    over = desk.error ? (last?.evs.some((e) => e.why === 'zero') ? 'zero' : 'over') : null;
  if (b?.slow) slow = Number(b.slow.toPrecision(2));
  setText('#cal-line', b ? caption(b) : pressLine(last, over));
  setText('#cal-rate', flow ? (slow ? `約 ${slow.toLocaleString('ja-JP')} 倍遅く表示` : '') : '実際の速さ');
  const no = b ? howNo(b) : 0;
  setText('#cal-no', no ? `しくみ ${String(no).padStart(2, '0')}` : '');
  bar.classList.toggle('cal-on', !!flow);
  setText('#cal-go-t', flow ? (playing ? '一時停止' : '再生') : 'ゆっくり再生');
  go.classList.toggle('cal-pp', !!flow && playing);
  go.classList.toggle('cal-hot', !flow && desk.done);
  go.disabled = step.disabled = !desk.take && !queue.length;
  end.disabled = !flow;
}

/* ---------- 1 コマごとの描き直し ---------- */
let seen = true,
  dirty = true;
const loop = frameLoop(
  (dt) => {
    const now = performance.now();
    if (film.resize()) place();
    if (!seen) return false;
    if (queue.length && now >= next) {
      press(queue.shift() as Key);
      next = now + 150;
    }
    if (flow && playing) {
      const was = flow.beat;
      flow.tick(dt);
      if (!flow.busy) flow = null;
      if (flow?.beat !== was) sync();
    }
    if (held && !downs.size && now >= up) held = null;
    const live = fade(dt),
      wait = now < ready,
      blink = desk.error && !flow && !wait;
    film.draw(
      flow ? { ...flow.view, held: held ?? flow.view.held } : still(wait),
      flow ? null : traced(),
      /* 点滅は 1.25 秒の周期で、消えきらない明るさまで落とす */
      blink && !RM.matches ? 0.68 + 0.32 * Math.cos((now / 1250) * 2 * Math.PI) : 1,
    );
    solid.classList.toggle('cal-wait', !film.ready);
    const again = dirty || live || wait || blink || !!held || queue.length > 0 || (!!flow && playing);
    dirty = false;
    return again;
  },
  { maxDt: 0.05 },
);
/** 実際の速さのときの姿 */
function still(wait: boolean): View {
  const regs: Snap = wait && last ? last.prev : copySnap(desk.regs);
  return { beat: null, u: 0, regs, shown: regs.A, op: regs.op, error: desk.error && !wait, held };
}
function wake(): void {
  dirty = true;
  loop.resume();
}

/* ---------- キー ---------- */
const btns = new Map<Key, HTMLButtonElement>();
/** 映像のキーに、見えないボタンを重ねる */
function place(): void {
  for (const r of film.keyRects()) {
    let b = btns.get(r.key);
    if (!b) {
      b = button(r.key);
      btns.set(r.key, b);
      box.append(b);
    }
    Object.assign(b.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
  }
}
function button(key: Key): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'cal-key';
  b.setAttribute('aria-label', SAY[key] ?? FACE[key]);
  /* マウスとペンは押した瞬間に入れる。指は、画面を送る動きと分けるために離したときに入れる。
     2 本の指で続けて押しても、それぞれの指が離れたときに入る */
  const touches = new Set<number>();
  b.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    e.preventDefault();
    if (e.pointerType === 'touch') {
      touches.add(e.pointerId);
      held = key;
    } else tap(key);
    downs.add(e.pointerId);
    wake();
  });
  const lift = (e: PointerEvent): void => {
    if (!downs.delete(e.pointerId)) return;
    if (touches.delete(e.pointerId) && e.type === 'pointerup') tap(key);
    wake();
  };
  for (const t of ['pointerup', 'pointercancel', 'pointerleave'] as const) b.addEventListener(t, lift);
  /* キーボードと読み上げソフトから押したとき。ポインタの click は上で済んでいる */
  b.addEventListener('click', (e) => {
    if (!e.detail) tap(key);
  });
  return b;
}
/* ページのどこにいても、電卓が見えていれば数字を打てる。検索を開く「/」より先に受ける */
document.addEventListener(
  'keydown',
  (e) => {
    const t = e.target as HTMLElement;
    if (!seen || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    if (menu.open || t.closest('input,select,textarea,[contenteditable],#menu,dialog')) return;
    if (e.key === 'Enter' && t.closest('button,a,summary')) return;
    /* 吹き出しやメニューを閉じる Esc は、電卓を消さない */
    if (e.key === 'Escape' && document.querySelector('[aria-expanded="true"]:not(.fold)')) return;
    const key = fromKeyboard(e.key);
    if (!key) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.repeat) return;
    /* ボタンにフォーカスが残っていると、次の Enter が「=」にならない */
    if (t.closest('button')) box.focus({ preventScroll: true });
    tap(key);
  },
  true,
);

/* ---------- 始まり ---------- */
new ResizeObserver(wake).observe(box);
new IntersectionObserver((es) => {
  seen = es[es.length - 1].isIntersecting;
  if (seen) wake();
}).observe(box);
/* 立体を用意する間と、描けないときは、同じ配置の平らな図を出す */
onContextLoss(solid, {
  lost: () => {
    solid.hidden = true;
    film.use(null);
    wake();
  },
});
void Stage.open(solid).then(
  (st) => {
    if (solid.hidden) return;
    film.use(st);
    wake();
  },
  () => {
    solid.hidden = true;
  },
);
sync();
wake();
