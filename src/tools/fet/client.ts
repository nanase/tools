import { CycleSound } from '@lib/audio/cycle-sound';
import { onPick } from '@lib/audio/gesture';
import { Rig } from '@lib/circuit/board/rig';
import { open as openChart } from '@lib/circuit/charts';
import { flowSpeed } from '@lib/circuit/flow';
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { autoPause } from '@lib/music/auto-pause';
import { initToolPage } from '@lib/page/tool-page';
import { Choice, choice } from '@lib/ui/choice';
import { $, $$, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { PickMenu } from '@lib/ui/pick-menu';
import { mark } from '@lib/ui/reset';
import { forget, store } from '@lib/ui/store';
import { storedOneOf } from '@lib/ui/stored';
import { MODES, paint } from './bands';
import { Circuit } from './circuit';
import { DEMOS, type DemoId, demoOf, HZ, S } from './demos';
import { Inside } from './inside';
import type { Mode, Pol } from './mos';
import { Opened, REALS, type RealId } from './opened';
import { P, VG_SUB, VG_SUB_P } from './params';
import type { Scene } from './scene';

initToolPage();
const fig = $('#fet-fig'),
  box = $('#fet-rig'),
  over = $<HTMLCanvasElement>('#fet-cv'),
  msg = $('#fet-msg'),
  two = $('#fet-two'),
  charts = [1, 2].map((k) => ({
    cv: $<HTMLCanvasElement>(`#fet-c${k}`),
    title: $(`#hd-c${k}`),
    keys: $(`#fet-k${k}`),
    was: '',
  })),
  modes = (['off', 'sat', 'lin'] as const).map((m: Mode) => [m, $(`#fet-m-${m}`)] as const);

/* ---------- 場面と描画 ---------- */
const inside = new Inside(),
  circuit = new Circuit(),
  opened = new Opened(),
  /* 初めの設定の出力信号が −26 LUFS になる音量 */
  snd = new CycleSound({ hz: HZ, volume: -16.5 });
let scene: Scene = inside,
  /** 前の描画から進んだ時間 [s] */
  dt = 0,
  playing = true,
  /** 組み立てた図の幅。0 なら、まだ組み立てていない */
  width = 0,
  /** 組み立てた回数 */
  made = 0,
  framed = '',
  /** 保存した値を戻し終えたか */
  ready = false;
inside.place(fig.clientWidth);
const rig = new Rig(box, inside.frame, {
  /* 0.5 µA 未満は止める */
  speed: (i) => (Math.abs(i) < 5e-7 ? 0 : flowSpeed((i * 0.0069) / scene.full, 0, 0)),
  msg,
});
/** 開いている図の名前。同じ間は視点を保つ */
const keyOf = (): string => {
  if (scene === inside) return 'in';
  return scene === circuit ? circuit.demo.id : `k-${opened.kind.id}`;
};
/** 図を今の条件と幅で組み立てる */
function place(): void {
  width = fig.clientWidth;
  scene.place(width);
  box.style.height = `${scene.top}px`;
  over.style.height = fig.style.height = `${scene.h}px`;
  const b = scene.built;
  if (!b) return;
  rig.frame(scene.frame);
  const key = keyOf(),
    same = key === framed;
  if (!same) rig.view.home();
  framed = key;
  rig.show(`${key} ${++made}`, () => b.kit, same);
  legend();
}
opened.onMove = () => {
  if (scene === opened) place();
};
function draw(): void {
  const b = scene.built;
  if (b) {
    for (const [k, t] of Object.entries(b.texts())) rig.text(k, t);
    rig.update({
      n: b.volts(),
      I: b.amps(),
      vmax: b.vmax,
      dt,
      down: {},
      lit: scene.lit,
      off: scene.off,
      turn: scene.turn,
    });
  }
  const g = fitContext(over, width, scene.h, pixelRatio(2));
  if (g) {
    g.clearRect(0, 0, width, scene.h);
    scene.over(g, rig.view, width);
    /* 立体がないときは、立体の上に重ねる線を消し、下の図だけを残す */
    if (rig.failed) g.clearRect(0, 0, width, scene.top);
  }
  scene.charts().forEach((c, n) => {
    const q = charts[n],
      key = c.title + c.keys.join();
    if (q.was !== key) {
      q.was = key;
      setText(q.title, c.title);
      q.cv.setAttribute('aria-label', `${c.title}のグラフ`);
      q.keys.replaceChildren(
        ...c.keys.map(([name, color]) => {
          const s = document.createElement('span');
          s.style.setProperty('--c', `var(${color})`);
          s.append(document.createElement('i'), name);
          return s;
        }),
      );
    }
    const o = openChart(q.cv);
    if (o) c.draw(o);
  });
  const { state } = scene;
  if (!state) return;
  for (const [m, el] of modes) el.classList.toggle('on', m === state.mode);
  $('#fet-ms').hidden = !state.mode;
  setText($('#fet-mode'), state.mode ? `${MODES[state.mode]}。` : '');
  setText($('#fet-x'), state.text);
}
const loop = frameLoop(
  (sec) => {
    dt = playing ? sec : 0;
    /* 分解は、止まっている間も終わりの形にする */
    if (dt || scene === opened) scene.step(dt);
    draw();
  },
  { maxDt: 0.05, noNegative: true },
);
/** 図もグラフも画面の外にある間は止める */
const seen = new Set<Element>(),
  watch = new IntersectionObserver((es) => {
    for (const e of es) {
      if (e.isIntersecting) seen.add(e.target);
      else seen.delete(e.target);
    }
    if (seen.size) loop.resume();
    else loop.cancel();
  });
watch.observe(fig);
watch.observe(two);
new ResizeObserver(() => {
  if (fig.clientWidth && fig.clientWidth !== width) place();
}).observe(fig);

/** 場面にあるものだけを、凡例と図の下に出す */
function legend(): void {
  const ki = scene === opened,
    neg = scene === inside ? S.ch === 'p' : scene === circuit && circuit.demo.id === 'rev' && !S.right;
  for (const el of $$('#fet-lg [data-in]')) el.hidden = scene === circuit;
  $('#fet-lv').hidden = $('#fet-li').hidden = ki;
  setText($('#fet-v0'), neg ? '−6 V' : '0 V');
  setText($('#fet-v1'), neg ? '0 V' : `+${scene.built?.vmax} V`);
  $('#fet-lg .fet-v').classList.toggle('fet-neg', neg);
  setText($('#t-vg'), S.ch === 'p' ? VG_SUB_P : VG_SUB);
  $('#fet-st').hidden = !scene.state;
  /* 動きを減らす設定では、どの場面も止まって始まる。動かせるようにボタンを出す */
  $('#fet-tp').hidden = !scene.live && !RM.matches;
  $('#fet-rate').replaceChildren(
    ...scene.rate.map((s) => Object.assign(document.createElement('span'), { textContent: s })),
  );
  hearB.hidden = !audible();
  actB.hidden = !ki;
  setText(actB, opened.to ? '元に戻す' : '分解');
}

/* ---------- 再生 ---------- */
const pp = $<HTMLButtonElement>('#fet-pp');
function play(on: boolean): void {
  playing = on;
  pp.classList.toggle('on', on);
  pp.title = on ? '一時停止' : '再生';
  pp.setAttribute('aria-label', pp.title);
}
pp.addEventListener('click', () => play(!playing));
/* 開いた後に動きを減らす設定にしたら、その場で止めて落ち着いた状態を出す。戻したら動かす */
RM.addEventListener('change', () => {
  play(!RM.matches);
  if (RM.matches) scene.settle();
  legend();
});
/** 操作の結果を見せる。止めていれば動かし、動きを減らす設定では落ち着いた状態だけを出す */
function react(): void {
  if (!RM.matches) play(true);
  /* 増幅の回路は実際の 1/1000 の速さなので、変化を待たずに落ち着いた波を出す */
  if (!playing || audible()) scene.settle();
  if (snd.on) snd.set(wave());
  paintRow();
  legend();
}
const actB = $<HTMLButtonElement>('#fet-act');
actB.addEventListener('click', () => {
  opened.to = opened.to ? 0 : 1;
  legend();
});

/* ---------- 音 ---------- */
const hearB = $<HTMLButtonElement>('#fet-hear'),
  sndMsg = $('#fet-snd-msg'),
  FAILED = '音を出せませんでした。',
  audible = (): boolean => scene === circuit && circuit.demo.id === 'amp',
  wave = (): readonly number[] => circuit.loop[rows.ear.value as 'in' | 'out'];
function hear(on: boolean): void {
  const ok = !on || snd.start(wave());
  if (!on) snd.stop();
  hearB.setAttribute('aria-pressed', String(on && ok));
  setText(sndMsg, ok ? '' : FAILED);
}

/* ---------- 操作 ---------- */
const params = new ParamGroup<keyof typeof P>(Object.values(P), (v) => {
  Object.assign(S, v, { duty: v.duty / 100 });
  if (ready) react();
});
/** ゲート側の電源電圧の欄を、図と同じ計算の領域で塗る */
function paintRow(): void {
  if (scene === inside) paint($('#p-vg .sc'), S.ch, params.list('vg'), params.get('vg'), (v) => inside.at(v).mode);
}
/* 打ち込みを Esc で取り消したときなど、値が変わらずに読み上げの文だけが書き直される場合にも、領域を付け直す */
new MutationObserver(paintRow).observe($('#p-vg .sc'), { attributes: true, attributeFilter: ['aria-valuetext'] });

/* 触れている金属板は、開き直したら離した状態に戻す */
$('#p-pad').dataset.nosave = '';
/** 選択の行。値を反映してから after を呼ぶ */
const row = (k: string, set: (v: string) => void, after: () => void = () => {}): Choice =>
    choice(k, (v) => {
      if (!ready) return;
      set(v);
      after();
      react();
    }),
  /** 回路のつながりが変わった */
  renew = (): void => {
    circuit.fresh();
    place();
    circuit.settle();
  },
  put = {
    pol: (v: string): void => {
      S.pol = v as Pol;
    },
    sw: (v: string): void => {
      S.sw = v === '1';
    },
    pad: (v: string): void => {
      S.pad = v as typeof S.pad;
    },
    right: (v: string): void => {
      S.right = v === '1';
    },
    gate: (v: string): void => {
      opened.high = v === '1';
    },
  },
  rows = {
    pol: row('pol', put.pol, renew),
    sw: row('sw', put.sw),
    pad: row('pad', put.pad),
    right: row('right', put.right),
    ear: row('ear', () => undefined),
    gate: row('gate', put.gate),
  };
hearB.addEventListener('click', () => hear(!snd.on));
/* 止まっている間に選んだら鳴らし始める */
onPick($('#p-ear'), () => {
  if (!snd.on) hear(true);
});
snd.onFail = () => {
  hear(false);
  setText(sndMsg, FAILED);
};
autoPause(snd, { pause: () => hear(false), hidden: () => undefined });

/** 図の部品 k（スイッチか金属板）を押した */
function press(k: string): void {
  const choose = (r: 'sw' | 'pad', v: string): void => {
    put[r](v);
    rows[r].choose(v);
    react();
  };
  if (k === 'sw') choose('sw', S.sw ? '0' : '1');
  else if (k === 'up' || k === 'down') choose('pad', S.pad === k ? 'none' : k);
}
const hitOf = (e: Event): string | undefined => (e.target as Element).closest<SVGElement>('.cb-hit')?.dataset.btn;
box.addEventListener('click', (e) => {
  const k = hitOf(e);
  if (k) press(k);
});
box.addEventListener('keydown', (e) => {
  const k = hitOf(e);
  if (!k || (e.key !== 'Enter' && e.key !== ' ')) return;
  e.preventDefault();
  if (!e.repeat) press(k);
});

/* ---------- 場面の切り替え ---------- */
type Tab = 'in' | 'ci' | 'ki';
const kinds = new PickMenu<Pol>($('#fet-kind'), (v) => look(v)),
  demos = new PickMenu<DemoId>($('#fet-demo'), (v) => example(v)),
  reals = new PickMenu<RealId>($('#fet-real'), (v) => real(v)),
  tabs = new Choice<Tab>($('#fet-scene'), (v) => {
    if (v === 'in') look(S.ch);
    else if (v === 'ci') example(circuit.demo.id);
    else real(opened.kind.id);
  });
/** 初めの値なら保存から消し、違えば保存する */
const keep = (k: string, v: string, first: string): void => (v === first ? forget(k) : store(k, v));
/** 場面 s を開く。ks は出す行 */
function show(t: Tab, s: Scene, ks: readonly string[]): void {
  hear(false);
  scene = s;
  $('#fet-kind').hidden = t !== 'in';
  $('#fet-demo').hidden = t !== 'ci';
  $('#fet-real').hidden = t !== 'ki';
  two.hidden = t === 'ki';
  tabs.set(t);
  for (const k of [...Object.keys(P), ...Object.keys(rows)]) $(`#p-${k}`).hidden = !ks.includes(k);
  keep('scene', t, 'in');
  keep('kind', S.ch, 'n');
  keep('demo', circuit.demo.id, DEMOS[0].id);
  keep('real', opened.kind.id, REALS[0].id);
  place();
  scene.settle();
  play(!RM.matches);
  paintRow();
  mark();
}
/** 「中を見る」を型 v で開く */
function look(v: Pol): void {
  S.ch = v;
  kinds.set(v);
  setText(kinds.btn, `${v} チャネル`);
  show('in', inside, ['vg']);
}
/** 回路例 id を開く */
function example(id: DemoId): void {
  const d = demoOf(id);
  demos.set(id);
  setText(demos.btn, d.name);
  circuit.use(d);
  show('ci', circuit, d.rows);
}
/** 種類 id の構造を開く */
function real(id: RealId): void {
  opened.kind = REALS.find((r) => r.id === id) ?? REALS[0];
  reals.set(id);
  setText(reals.btn, opened.kind.name);
  show('ki', opened, ['gate']);
}

for (const k of ['pol', 'sw', 'right', 'gate'] as const) put[k](rows[k].value);
S.ch = storedOneOf('kind', ['n', 'p'] as const) ?? 'n';
const demo0 = storedOneOf(
    'demo',
    DEMOS.map((d) => d.id),
  ),
  real0 = storedOneOf(
    'real',
    REALS.map((r) => r.id),
  );
if (demo0) circuit.demo = demoOf(demo0);
opened.kind = REALS.find((r) => r.id === real0) ?? REALS[0];
const tab0 = storedOneOf('scene', ['in', 'ci', 'ki'] as const);
if (tab0 === 'ci') example(circuit.demo.id);
else if (tab0 === 'ki') real(opened.kind.id);
else look(S.ch);
/* 保存した値を戻す通知は、この後のマイクロタスクで届く。値はもう使ったので、そこまでは聞かない */
queueMicrotask(() => {
  ready = true;
});
