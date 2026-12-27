/** 可動橋のページのエントリポイント。橋の選択・視点・再生と、立体の映像・ラベル・汽笛をつなぐ */
import { showGLNotice, watchGLLoss } from '@lib/gfx/context-loss';
import { initToolPage } from '@lib/page/tool-page';
import { $, $$, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { initFullscreen } from '@lib/ui/fullscreen';
import { RM } from '@lib/ui/motion';
import { PickMenu } from '@lib/ui/pick-menu';
import { onThemeChange } from '@lib/ui/theme';
import { Toggle } from '@lib/ui/toggle';
import type { Pick } from './camera';
import { type BridgeId, CALL, INFOS, infoOf, isBridgeId } from './catalog';
import { Gfx } from './gfx';
import { Horns } from './horn';
import { mountHow } from './how';
import { Marks } from './marks';
import type { Phase } from './sim';
import { Stage } from './stage';

initToolPage();
mountHow($('#mvb-how'));

const fig = $('#mvb-fig'),
  canvas = $<HTMLCanvasElement>('#mvb-cv'),
  busy = $('#mvb-busy'),
  msg = $('#mvb-msg'),
  cap = $('#mvb-cap'),
  call = $<HTMLButtonElement>('#mvb-call'),
  play = $<HTMLButtonElement>('#mvb-play'),
  pick = $<HTMLButtonElement>('#mvb-pick'),
  sheet = $('#mvb-sheet');
const horn = new Horns();
let stage: Stage | null = null,
  id: BridgeId = 'tower',
  /** 汽笛を鳴らすか。自分から来た船では鳴らさない */
  mine = false,
  shown = true,
  /** 橋を選んだ回数。後から選んだ橋だけを画面に反映する */
  asked = 0;

/* ---------- 橋を選ぶ ---------- */
function facts(): void {
  const b = infoOf(id);
  for (const e of $$('[data-fact]')) e.classList.toggle('on', e.dataset.fact === id);
  setText($('span', pick), b.name);
  setText(call, b.call ?? CALL);
  for (const e of $$('[data-bridge]')) {
    const on = e.dataset.bridge === id;
    if (on) e.setAttribute('aria-current', 'true');
    else e.removeAttribute('aria-current');
  }
}
async function go(next: BridgeId): Promise<void> {
  const n = ++asked;
  id = next;
  horn.hush();
  mine = false;
  facts();
  if (!stage) return;
  msg.hidden = true;
  /* 読み終わるまで前の橋を映しておく。すぐ終わるときは、待ちの表示を出さない */
  const wait = setTimeout(() => {
    if (n === asked) busy.hidden = false;
  }, 180);
  try {
    if (await stage.load(next)) call.disabled = !stage.sim?.ready;
  } catch (e) {
    if (n !== asked) return;
    const text = '橋の形を読み込めませんでした。ページを再読み込みしてください。';
    if (!stage?.id) gl.fail(e, text);
    else {
      /* 前の橋は映したままにして、選択だけを戻す */
      id = stage.id;
      facts();
      showGLNotice({ msg, view: fig, busy }, text, false);
    }
  } finally {
    clearTimeout(wait);
    if (n === asked) busy.hidden = true;
  }
}
const open = (on: boolean): void => {
  sheet.hidden = !on;
  pick.setAttribute('aria-expanded', String(on));
  (on ? $<HTMLElement>('[aria-current]', sheet) : pick).focus({ preventScroll: !on });
};
pick.addEventListener('click', () => open(true));
$('#mvb-shut').addEventListener('click', () => open(false));
sheet.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  e.preventDefault();
  open(false);
});
for (const e of $$('[data-bridge]', sheet))
  e.addEventListener('click', () => {
    const v = e.dataset.bridge;
    if (isBridgeId(v)) void go(v);
    open(false);
  });
/* 地図は点が込み合うので、押した位置に最も近い橋を選ぶ。キーボードでは一覧から選ぶ */
for (const map of $$('.mvb-map')) {
  const dots = $$('[data-bridge]', map),
    near = (x: number, y: number): HTMLElement | null => {
      let best: HTMLElement | null = null,
        d = 44;
      for (const e of dots) {
        const r = e.getBoundingClientRect(),
          v = Math.hypot(x - r.left - r.width / 2, y - r.top - r.height / 2);
        if (v < d) [best, d] = [e, v];
      }
      return best;
    },
    aim = (to: HTMLElement | null): void => {
      for (const e of dots) e.classList.toggle('mvb-aim', e === to);
      map.classList.toggle('mvb-aim', !!to);
      map.title = to ? infoOf(to.dataset.bridge as BridgeId).name : '';
    };
  map.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') aim(near(e.clientX, e.clientY));
  });
  map.addEventListener('pointerleave', () => aim(null));
  map.addEventListener('click', (e) => {
    const v = near(e.clientX, e.clientY)?.dataset.bridge;
    if (isBridgeId(v)) void go(v);
  });
}
const next = (k: number): void => {
  const i = INFOS.findIndex((b) => b.id === id);
  void go(INFOS[(i + k + INFOS.length) % INFOS.length].id);
};
$('#mvb-prev').addEventListener('click', () => next(-1));
$('#mvb-next').addEventListener('click', () => next(1));

/* ---------- 動きと視点 ---------- */
const run = (on: boolean): void => {
  if (stage) stage.playing = on;
  play.toggleAttribute('data-on', on);
  play.setAttribute('aria-label', on ? '一時停止' : '再生');
  play.title = on ? '一時停止' : '再生';
  if (!on) horn.hush();
};
play.addEventListener('click', () => run(!stage?.playing));
const fast = new Toggle($('#mvb-x2'), {
  onChange: (on) => {
    if (stage) stage.speed = on ? 2 : 1;
  },
});
const how = new Toggle($('#mvb-xray'), { onChange: (on) => stage?.setXray(on) });
new Toggle($('#mvb-snd'), {
  onChange: (on) => {
    horn.on = on;
    if (!on) horn.hush();
  },
});
const VIEW: Readonly<Record<Exclude<Pick, 'free'>, string>> = {
  sky: '空から',
  auto: 'おまかせ',
  shore: '岸から',
  ship: '船から',
  deck: '橋の上から',
};
const view = new PickMenu<Exclude<Pick, 'free'>>($('#mvb-view'), (v) => stage?.cam.choose(v));
const showView = (): void => {
  if (!stage) return;
  const { pick: p, mech } = stage.cam;
  view.set((mech || p === 'free' ? '' : p) as Exclude<Pick, 'free'>);
  const name = mech ? '視点' : p === 'free' ? '手動' : VIEW[p];
  setText(view.btn, name);
  view.btn.setAttribute('aria-label', mech ? name : `視点 ${name}`);
};

/* ---------- 今の段階 ---------- */
const SAY: Readonly<Record<Exclude<Phase, 'open' | 'close'>, string>> = {
  free: '',
  warn: '船が来た',
  clear: '渡り終えるのを待つ',
  gate: '遮断機が下りる',
  pass: '船が通る',
  lift: '遮断機が上がって通行再開',
};
function say(p: Phase): void {
  const b = stage?.bridge;
  if (!b) return;
  const text = b.say[p] ?? (p === 'open' || p === 'close' ? '' : SAY[p]),
    real = infoOf(id).real;
  cap.hidden = !text;
  setText($('b', cap), text);
  setText(
    $('small', cap),
    real && (p === 'open' || p === 'close') ? `実際は${/^\d/.test(real) ? ' ' : ''}${real}` : '',
  );
}
call.addEventListener('click', () => {
  const sim = stage?.sim;
  if (!sim?.ready) return;
  sim.call();
  run(true);
  mine = true;
  if (sim.boat) horn.play(sim.spec.ships[sim.boat.kind].len, false);
});
/** 呼んだ船が橋にさしかかったら、もう一度鳴らす */
function whistle(): void {
  const sim = stage?.sim,
    o = sim?.boat;
  if (!mine || !sim) return;
  if (!o) {
    if (sim.phase === 'free') mine = false;
    return;
  }
  const { len } = sim.spec.ships[o.kind];
  if (sim.phase !== 'pass' || o.dir * o.y + len / 2 < -3) return;
  mine = false;
  horn.play(len, true);
}

/* ---------- 毎フレーム ---------- */
const loop = frameLoop(
  (dt) => {
    if (!stage || !shown) return false;
    stage.step(dt);
    stage.draw(Math.min(canvas.clientWidth < 700 ? 2 : 1.75, devicePixelRatio || 1));
    marks?.update();
    whistle();
    const off = !stage.sim?.ready;
    if (call.disabled !== off) call.disabled = off;
    return true;
  },
  { maxDt: 0.1 },
);
let marks: Marks | null = null;
const gl = watchGLLoss(
  canvas,
  { msg, view: fig, busy },
  {
    kept: () => false,
    stop: () => {
      stage = null;
      horn.hush();
    },
  },
);
const paper = (): void => {
  if (stage) stage.paper = getComputedStyle(fig).getPropertyValue('--mvb-paper').trim() === 'dark' ? 0.86 : 1;
};
async function start(): Promise<void> {
  const gfx = new Gfx(canvas);
  await gfx.prepare();
  if (gl.lost) return;
  const st = new Stage(canvas, gfx, RM.matches);
  st.onPhase = say;
  st.onShot = showView;
  st.playing = !RM.matches;
  st.speed = fast.on ? 2 : 1;
  stage = st;
  marks = new Marks(st, $('#mvb-marks'));
  paper();
  await go(id);
  if (how.on) st.setXray(true);
  run(st.playing);
  loop.resume();
}
facts();
start().catch((e: unknown) => gl.fail(e, 'このブラウザでは WebGL2 を使えないため、立体の映像を表示できません。'));

onThemeChange(paper);
RM.addEventListener('change', (e) => {
  if (stage) stage.cam.calm = e.matches;
});
new IntersectionObserver((es) => {
  shown = es[es.length - 1].isIntersecting;
  if (shown && stage) loop.resume();
}).observe(fig);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) horn.hush();
});
initFullscreen({
  root: fig,
  btn: $<HTMLButtonElement>('#mvb-fs'),
  move: () => [[$('#mvb-snd'), $('#mvb-tr')]],
  esc: () => sheet.hidden !== false,
});
