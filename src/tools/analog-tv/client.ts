/** アナログテレビの操作: もしも・つまみ・速さ・映像 → 受像機 → 図 */
import { type GLWatch, watchGLLoss } from '@lib/gfx/context-loss';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { PickMenu } from '@lib/ui/pick-menu';
import { forget, store } from '@lib/ui/store';
import { storedBoolean, storedOneOf } from '@lib/ui/stored';
import { toast } from '@lib/ui/toast';
import { Toggle } from '@lib/ui/toggle';
import { Figure } from './figure';
import { FIELD, FRAME } from './ntsc';
import {
  AIR,
  ALL,
  type CaseId,
  caseOf,
  condOf,
  DEFAULTS,
  type Key,
  matchCase,
  RATE,
  RATE_TEXT,
  type Speed,
} from './params';
import { FIRST, load, PICS, type PicId } from './pictures';
import { ScreenGL } from './screen-gl';
import { Tv, VIEW } from './tv';

initToolPage();

/** 初めに見せる走査線と、その中の位置 */
const ROW = 344;
const X0 = 0.45;
const els = { msg: $('#tv-msg'), view: $('#tv-stage'), busy: $('#tv-busy') };

function start(gl: ScreenGL, loss: GLWatch): void {
  const hit = $('#tv-hit');
  const tv = new Tv();
  const fig = new Figure(els.view, gl, $<HTMLCanvasElement>('#tv-ov'), hit);
  let speed: Speed = 'line';
  let run = !RM.matches;
  let held = false;
  /** 速い 2 つの速さでは光点を出さず、選んだ走査線を見せる */
  const fast = (): boolean => speed === 'live' || speed === 'slow';
  /** 選んだ走査線の中の位置 */
  let at = X0;
  let acc = 0;
  let need = true;
  /** 条件を替えた。動いていなければ、数画面ぶん先まで計算して結果を見せる */
  let stale = false;
  /** 押した位置の行と横の位置。計算は重いので、1 フレームに 1 回だけ移る */
  let want: [number, number] | null = null;

  const loop = frameLoop(
    (dt) => {
      if (loss.lost) return false;
      const go = run && !held;
      if (stale) {
        stale = false;
        need = true;
        if (!go || speed !== 'live') settle();
      }
      if (want) {
        const [row, x] = want;
        want = null;
        tv.sel = Math.max(VIEW.r0, Math.min(VIEW.r1 - 1, Math.round(row)));
        at = x;
        tv.frozen(() => (fast() ? tv.advance(FRAME * 1.02) : tv.seek(tv.sel, x)));
        need = true;
      }
      if (go) {
        acc += dt * RATE[speed];
        if (speed !== 'live') {
          tv.advance(acc);
          acc = 0;
          need = true;
        } else if (acc >= FIELD) {
          tv.advance(FIELD);
          acc -= FIELD;
          /* 計算が間に合わなければ、2 フィールドを組にして飛ばす */
          if (acc > 2 * FIELD) {
            tv.skip();
            acc = Math.min(acc - 2 * FIELD, FIELD);
          }
          need = true;
        }
      }
      if (need) {
        need = false;
        fig.draw(tv, { spot: !fast(), prev: fast() ? 1 : 0.5, x: at });
      }
      return go || need || stale;
    },
    { maxDt: 0.1 },
  );
  const redraw = (): void => {
    need = true;
    loop.start();
  };
  const settle = (): void => {
    const { row, x } = tv.beam;
    tv.frozen(() => {
      tv.advance(FIELD * 5);
      if (!fast()) tv.seek(row, x);
    });
  };
  const change = (): void => {
    stale = true;
    loop.start();
  };

  /* 条件の行と「もしも」 */
  let none = storedBoolean('none') ?? false;
  let busy = true;
  const rows = new ParamGroup<Key>(ALL, () => apply());
  const menu = new PickMenu<CaseId>($('#tv-case'), (id) => {
    none = id === 'none';
    if (none) store('none', true);
    else forget('none');
    busy = true;
    const { set } = caseOf(id);
    for (const { k } of ALL) rows.set(k as Key, set[k as Key] ?? DEFAULTS[k as Key]);
    busy = false;
    apply(true);
  });
  function apply(align = false): void {
    if (busy) return;
    const v = rows.values();
    for (const { k } of AIR) rows.setOff(k as Key, none, '電波なし');
    tv.set(condOf(v, none), align);
    const c = matchCase(v, none);
    menu.set(c?.v ?? ('' as CaseId), c?.v !== 'good');
    setText($('#tv-say'), c?.say ?? '');
    change();
  }

  /* 映す映像 */
  const pics = new PickMenu<PicId>($('#tv-pic'), (id) => {
    if (id === FIRST) forget('pic');
    else store('pic', id);
    void show(id);
  });
  let ac = new AbortController();
  async function show(id: PicId): Promise<void> {
    ac.abort();
    ac = new AbortController();
    const { signal } = ac;
    pics.set(id);
    pics.btn.textContent = PICS.find((p) => p.v === id)?.name ?? '';
    els.busy.hidden = false;
    let shown = false;
    try {
      await load(id, signal, (p) => {
        if (signal.aborted) return;
        shown = true;
        tv.show(p);
        els.busy.hidden = true;
        change();
      });
    } catch {
      /* 途中まで読めた動画は、読めたところまでを繰り返す */
      if (signal.aborted || shown) return;
      toast('映像を読み込めませんでした。代わりに「港」を表示します。');
      void show('port');
    }
  }

  /* 走査 */
  const pace = (v: Speed): void => {
    const was = fast();
    speed = v;
    acc = 0;
    setText($('#tv-rate'), RATE_TEXT[v]);
    if (fast() && !was) tv.sel = Math.max(VIEW.r0, Math.min(VIEW.r1 - 1, tv.beam.row));
    /* 画面に出ない所から始めない */
    if (v === 'line' && (tv.beam.row < VIEW.r0 + 10 || tv.beam.row > VIEW.r1 - 10))
      tv.frozen(() => tv.seek(tv.sel, 0.12));
    change();
  };
  const speeds = new Choice<Speed>($('#tv-speed'), pace);
  const btn = new Toggle($('#tv-run'), {
    onChange(on) {
      run = on;
      redraw();
    },
  });
  btn.set(run);

  /** 画面の row の行へ移る */
  const go = (row: number, x: number): void => {
    want = [row, x];
    loop.start();
  };
  const point = (e: PointerEvent): void => {
    const r = hit.getBoundingClientRect();
    const k = (v: number): number => Math.max(0, Math.min(1, v));
    go(
      VIEW.r0 + k((e.clientY - r.top) / r.height) * (VIEW.r1 - VIEW.r0),
      VIEW.x0 + k((e.clientX - r.left) / r.width) * (VIEW.x1 - VIEW.x0),
    );
  };
  hit.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    hit.setPointerCapture(e.pointerId);
    held = true;
    point(e);
  });
  hit.addEventListener('pointermove', (e) => {
    if (hit.hasPointerCapture(e.pointerId)) point(e);
  });
  for (const k of ['pointerup', 'pointercancel'] as const)
    hit.addEventListener(k, () => {
      held = false;
      redraw();
    });
  hit.addEventListener('keydown', (e) => {
    /* 行は上から数えるので、上のキーで番号が小さくなる */
    const row = want?.[0] ?? (fast() ? tv.sel : tv.beam.row);
    const to = {
      ArrowUp: row - 4,
      ArrowDown: row + 4,
      PageUp: row - 40,
      PageDown: row + 40,
      Home: VIEW.r0,
      End: VIEW.r1 - 1,
    }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    go(to, at);
  });

  addEventListener('resize', redraw);
  void document.fonts?.ready.then(redraw);
  busy = false;
  tv.seek(ROW, X0);
  if (speeds.value !== speed) pace(speeds.value);
  apply();
  void show(
    storedOneOf(
      'pic',
      PICS.map((p) => p.v),
    ) ?? FIRST,
  );
}

const screen = $<HTMLCanvasElement>('#tv-gl');
const loss = watchGLLoss(screen, els, { kept: () => false, stop: () => {} });
let gl: ScreenGL | null = null;
try {
  gl = new ScreenGL(screen);
} catch (e) {
  loss.fail(e, 'このブラウザでは WebGL2 を使えないため、画面を表示できません。');
}
if (gl) start(gl, loss);
