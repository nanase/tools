import { onPick } from '@lib/audio/gesture';
import { Rig } from '@lib/circuit/board/rig';
import { open as openChart } from '@lib/circuit/charts';
import { flowSpeed } from '@lib/circuit/flow';
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { isUnsupportedGL } from '@lib/gfx/gl';
import { autoPause } from '@lib/music/auto-pause';
import { initToolPage } from '@lib/page/tool-page';
import { Choice, choice } from '@lib/ui/choice';
import { $, $$, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { PickMenu } from '@lib/ui/pick-menu';
import { mark } from '@lib/ui/reset';
import { forget, store, stored } from '@lib/ui/store';
import { storedOneOf } from '@lib/ui/stored';
import { MODES, paint } from './bands';
import type { Mode, Pol } from './bjt';
import { Circuit } from './circuit';
import { DEMOS, type DemoId, demoOf, S } from './demos';
import { Inside } from './inside';
import { P, VB_SUB, VB_SUB_PNP } from './params';
import type { Scene } from './scene';
import { Sound } from './sound';

initToolPage();
const fig = $('#tst-fig'),
  box = $('#tst-rig'),
  over = $<HTMLCanvasElement>('#tst-cv'),
  msg = $('#tst-msg'),
  charts = [1, 2].map((k) => ({
    cv: $<HTMLCanvasElement>(`#tst-c${k}`),
    title: $(`#hd-c${k}`),
    keys: $(`#tst-k${k}`),
    was: '',
  })),
  modes = (['off', 'act', 'sat'] as const).map((m: Mode) => [m, $(`#tst-m-${m}`)] as const);

/* ---------- 場面と描画 ---------- */
const inside = new Inside(),
  circuit = new Circuit(),
  snd = new Sound();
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
const say = (s: string): void => {
  setText(msg, s);
  msg.hidden = !s;
};
const rig = new Rig(box, inside.frame, {
  /* 0.5 µA 未満は止める */
  speed: (i) => (Math.abs(i) < 5e-7 ? 0 : flowSpeed((i * 0.0069) / scene.full, 0, 0)),
  ready: () => {
    box.classList.remove('cb-wait');
    say('');
  },
  lost: () => box.classList.add('cb-wait'),
  fail: (e) =>
    say(
      isUnsupportedGL(e)
        ? 'このブラウザでは WebGL2 を使えないため、回路図を表示できません。'
        : '回路図を準備できませんでした。ページを再読み込みしてください。',
    ),
});
/** 図を今の条件と幅で組み立てる */
function place(): void {
  width = fig.clientWidth;
  scene.place(width);
  box.style.height = `${scene.top}px`;
  over.style.height = fig.style.height = `${scene.h}px`;
  const b = scene.built;
  if (!b) return;
  rig.frame(scene.frame);
  /* 回路が変わったときだけ、視点を最初に戻す */
  const key = scene === inside ? 'in' : circuit.demo.id,
    same = key === framed;
  if (!same) rig.view.home();
  framed = key;
  rig.show(`${key} ${++made}`, () => b.kit, same);
  legend();
}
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
  setText($('#tst-mode'), `${MODES[state.mode]}。`);
  setText($('#tst-x'), state.text);
}
const loop = frameLoop(
  (sec) => {
    dt = playing ? sec : 0;
    if (dt) scene.step(dt);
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
watch.observe($('#tst-two'));
new ResizeObserver(() => {
  if (fig.clientWidth && fig.clientWidth !== width) place();
}).observe(fig);

/** 場面にあるものだけを、凡例と図の下に出す */
function legend(): void {
  const a = scene === inside,
    pnp = a && S.pol === 'pnp';
  for (const el of $$('#tst-lg [data-in]')) el.hidden = !a || (el.dataset.in === 'thick' && S.w < 2);
  setText($('#tst-v0'), pnp ? '−6 V' : '0 V');
  setText($('#tst-v1'), pnp ? '0 V' : `+${scene.built?.vmax} V`);
  $('#tst-lg .tst-v').classList.toggle('tst-neg', pnp);
  setText($('#t-vb'), S.pol === 'pnp' ? VB_SUB_PNP : VB_SUB);
  $('#tst-st').hidden = !scene.state;
  $('#tst-tp').hidden = !scene.live;
  setText($('#tst-rate'), scene.rate);
  hearB.hidden = !audible();
}

/* ---------- 再生 ---------- */
const pp = $<HTMLButtonElement>('#tst-pp');
function play(on: boolean): void {
  playing = on;
  pp.classList.toggle('on', on);
  pp.title = on ? '一時停止' : '再生';
  pp.setAttribute('aria-label', pp.title);
}
pp.addEventListener('click', () => play(!playing));
/* 開いた後に動きを減らす設定にしたら、その場で止めて落ち着いた状態を出す */
RM.addEventListener('change', () => {
  if (!RM.matches) return;
  play(false);
  scene.settle();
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

/* ---------- 音 ---------- */
const hearB = $<HTMLButtonElement>('#tst-hear'),
  sndMsg = $('#tst-snd-msg'),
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
const params = new ParamGroup<keyof typeof P>(Object.values(P), (v, k) => {
  Object.assign(S, v);
  if (!ready) return;
  /* 部品の形と文字が変わる */
  if (k === 'rb' || k === 'cap') place();
  react();
});
/** ベース側の電源電圧の欄を、図と同じ計算の状態で塗る */
function paintRow(): void {
  if (scene === inside)
    paint($('#p-vb .sc'), `${S.pol} ${S.w}`, params.list('vb'), params.get('vb'), (v) => inside.at(v).mode);
}
/* 打ち込みを Esc で取り消したときなど、値が変わらずに読み上げの文だけが書き直される場合にも、状態を付け直す */
new MutationObserver(paintRow).observe($('#p-vb .sc'), { attributes: true, attributeFilter: ['aria-valuetext'] });

/** 選択の行。値を S に入れてから after を呼ぶ */
const row = (k: string, put: (v: string) => void, after: () => void = () => {}): Choice =>
    choice(k, (v) => {
      if (!ready) return;
      put(v);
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
    w: (v: string): void => {
      S.w = Number(v);
    },
    pol: (v: string): void => {
      S.pol = v as Pol;
    },
    sw: (v: string): void => {
      S.sw = v === '1';
    },
    touch: (v: string): void => {
      S.touch = v === '1';
    },
    two: (v: string): void => {
      S.two = v === '2';
    },
  },
  rows = {
    w: row('w', put.w),
    pol: row('pol', put.pol, renew),
    sw: row('sw', put.sw),
    touch: row('touch', put.touch),
    two: row('two', put.two, renew),
    ear: row('ear', () => undefined),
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

/** 図の部品 k（スイッチか指）を押した */
function press(k: string): void {
  if (k !== 'sw' && k !== 'touch') return;
  const v = S[k] ? '0' : '1';
  put[k](v);
  rows[k].choose(v);
  react();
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
/** 「中を見る」で選んだ型。「電球のスイッチ」の型の行とは別に覚える */
let kind: Pol = 'npn';
const kinds = new PickMenu<Pol>($('#tst-kind'), (v) => look(v)),
  demos = new PickMenu<DemoId>($('#tst-demo'), (v) => example(v)),
  tabs = new Choice<'in' | 'ci'>($('#tst-scene'), (v) => {
    if (v === 'in') look(kind);
    else example(circuit.demo.id);
  });
/** 初めの値なら保存から消し、違えば保存する */
const keep = (k: string, v: string, first: string): void => (v === first ? forget(k) : store(k, v));
/** 場面 s を開く。ks は出す行 */
function show(s: Scene, ks: readonly string[]): void {
  const a = s === inside;
  hear(false);
  scene = s;
  $('#tst-kind').hidden = !a;
  $('#tst-demo').hidden = a;
  tabs.set(a ? 'in' : 'ci');
  for (const k of [...Object.keys(P), ...Object.keys(rows)]) $(`#p-${k}`).hidden = !ks.includes(k);
  keep('scene', a ? 'in' : 'ci', 'in');
  keep('kind', kind, 'npn');
  keep('demo', circuit.demo.id, DEMOS[0].id);
  place();
  scene.settle();
  play(!RM.matches);
  paintRow();
  mark();
}
/** 「中を見る」を型 v で開く */
function look(v: Pol): void {
  kind = S.pol = v;
  kinds.set(v);
  setText(kinds.btn, `${v} 型`);
  show(inside, ['vb', 'w']);
}
/** 回路例 id を開く */
function example(id: DemoId): void {
  const d = demoOf(id);
  S.pol = rows.pol.value as Pol;
  demos.set(id);
  setText(demos.btn, d.name);
  circuit.use(d);
  show(circuit, d.rows);
}

for (const k of ['w', 'sw', 'touch', 'two'] as const) put[k](rows[k].value);
const demo0 = storedOneOf(
  'demo',
  DEMOS.map((d) => d.id),
);
kind = storedOneOf('kind', ['npn', 'pnp'] as const) ?? 'npn';
if (demo0) circuit.demo = demoOf(demo0);
if (stored('scene') === 'ci') example(circuit.demo.id);
else look(kind);
/* 保存した値を戻す通知は、この後のマイクロタスクで届く。値はもう使ったので、そこまでは聞かない */
queueMicrotask(() => {
  ready = true;
});
