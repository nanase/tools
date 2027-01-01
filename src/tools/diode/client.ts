import { Rig } from '@lib/circuit/board/rig';
import type { DiodeKind } from '@lib/circuit/board/shapes';
import { open } from '@lib/circuit/charts';
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { isUnsupportedGL } from '@lib/gfx/gl';
import { initToolPage } from '@lib/page/tool-page';
import { Choice, choice } from '@lib/ui/choice';
import { $, $$, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { PickMenu } from '@lib/ui/pick-menu';
import { addRow, mark } from '@lib/ui/reset';
import { forget, store, stored } from '@lib/ui/store';
import { storedOneOf } from '@lib/ui/stored';
import { demoBand, dotSpeed, paint } from './bands';
import { Circuit } from './circuit';
import { DEMOS, type DemoId, demoOf, type Row, restart, S } from './demos';
import { KINDS, kindOf } from './device';
import { Inside } from './inside';
import { P, START } from './params';
import type { Scene } from './scene';

initToolPage();
const fig = $('#dio-fig'),
  box = $('#dio-rig'),
  over = $<HTMLCanvasElement>('#dio-cv'),
  msg = $('#dio-msg'),
  charts = (['iv', 'wv'] as const).map((k) => ({
    cv: $<HTMLCanvasElement>(`#dio-${k}`),
    title: $(`#hd-${k}`),
    keys: $(`#dio-k-${k}`),
    was: '',
  }));

/* ---------- 場面と描画 ---------- */
const inside = new Inside(),
  circuit = new Circuit();
let scene: Scene = inside,
  /** 前の描画から進んだ時間 [s] */
  dt = 0,
  playing = true,
  /** 組み立てた図の幅。0 なら、まだ組み立てていない */
  width = 0,
  /** 組み立てた回数 */
  made = 0,
  framed = '';
inside.place(fig.clientWidth);
const say = (s: string): void => {
  setText(msg, s);
  msg.hidden = !s;
};
const rig = new Rig(box, inside.frame, {
  speed: (i) => dotSpeed(i, scene.full),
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
  /* 回路か種類が変わったときだけ、視点を最初に戻す */
  const key = scene === inside ? S.kind.id : circuit.demo.id;
  if (key !== framed) rig.view.home();
  framed = key;
  rig.show(`${key} ${++made}`, () => b.kit);
  legend();
  transport();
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
    const o = open(q.cv);
    if (o) c.draw(o);
  });
}
const loop = frameLoop(
  (sec) => {
    dt = playing && !RM.matches ? sec : 0;
    if (dt) scene.step(dt);
    draw();
  },
  { maxDt: 0.05, noNegative: true },
);
new IntersectionObserver((es) => {
  if (es.at(-1)?.isIntersecting) loop.resume();
  else loop.cancel();
}).observe(fig);
new ResizeObserver(() => {
  if (fig.clientWidth && fig.clientWidth !== width) place();
}).observe(fig);

/** 場面にあるものだけを凡例に出す */
function legend(): void {
  const b = scene.built,
    { id } = S.kind,
    has: Record<string, boolean> =
      scene === inside
        ? { i: id !== 'vc', e: true, h: id !== 'sb', n: true, x: id === 'ph', led: true }
        : { i: true, d: !!b?.kit.hits.some((q) => q.btn?.[0] === 'd') };
  for (const el of $$('#dio-lg [data-in]')) el.hidden = !has[el.dataset.in as string];
  setText($('#dio-v0'), `−${b?.vmax} V`);
  setText($('#dio-v1'), `+${b?.vmax} V`);
}

/* ---------- 再生 ---------- */
const pp = $<HTMLButtonElement>('#dio-pp');
function play(on: boolean): void {
  playing = on;
  pp.classList.toggle('on', on);
  pp.title = on ? '一時停止' : '再生';
  pp.setAttribute('aria-label', pp.title);
}
pp.addEventListener('click', () => play(!playing));
/** 時間で変わる場面だけに、一時停止を出す */
function transport(): void {
  $('#dio-tp').hidden = !scene.live || RM.matches;
  setText($('#dio-rate'), scene.rate);
}
/** 操作の結果を見せる。止めていれば動かし、動きを減らす設定では落ち着いた所を出す */
function react(): void {
  play(true);
  if (RM.matches) scene.settle();
  paintRows();
}

/* ---------- 操作 ---------- */
const hitOf = (e: Event): string | undefined => (e.target as Element).closest<SVGElement>('.cb-hit')?.dataset.btn;
function press(k: string): void {
  scene.press(k);
  mark();
  react();
}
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
/* 反転したダイオードも、入力の行と同じように「戻す」で戻す */
addRow(fig, {
  isMod: () => scene === circuit && S.dirs.some((d) => d < 0),
  reset: () => {
    S.dirs.fill(1);
    react();
  },
});

/** 行を戻す前の、保存した値の有無 */
const saved = new Set([...Object.keys(P).map((k) => `p:${k}`), 'c:p-src'].filter((k) => stored(k) !== undefined));
/** 最初の場面を開いたか */
let ready = false;
const params = new ParamGroup<keyof typeof P>(Object.values(P), (v) => {
  inside.e = v.e;
  inside.vr = v.vr;
  Object.assign(S, { lux: v.lux, vin: v.vin, amp: v.amp, vt: v.vt });
  if (ready) react();
});
/** 電圧の入力欄を、電流が流れる範囲で塗る */
function paintRows(): void {
  const put = (k: keyof typeof P, b: ReturnType<typeof demoBand>): void => {
    if (b) paint($(`#p-${k}`), k, params.list(k), params.get(k), b);
  };
  if (scene === inside) {
    if (!inside.live) put(sourceOf(), inside.band);
  } else for (const k of circuit.demo.rows) if (k in P) put(k as keyof typeof P, demoBand(k, circuit.full));
}
/* 打ち込みを Esc で取り消したときなど、値が変わらずに読み上げの文だけが書き直される場合にも、範囲を付け直す */
for (const k in P)
  new MutationObserver(paintRows).observe($(`#p-${k} .sc`), { attributes: true, attributeFilter: ['aria-valuetext'] });
/** 「中を見る」で使う、電源の電圧の行 */
const sourceOf = (): 'e' | 'vr' => (S.kind.id === 'vc' ? 'vr' : 'e');

/** 選択の行。値を S に入れてから after を呼ぶ */
const rowOf = (k: Row, put: (v: string) => void, after: () => void = () => {}): Choice =>
  choice(k, (v) => {
    put(v);
    if (!ready) return;
    after();
    react();
  });
const yes = (v: string): boolean => v === '1';
const rows = {
  src: rowOf(
    'src',
    (v) => {
      S.src = v as 'ac' | 'dc';
    },
    () => {
      source();
      place();
      (scene === inside ? inside : circuit).fresh();
      scene.settle();
    },
  ),
  cap: rowOf(
    'cap',
    (v) => {
      S.cap = yes(v);
    },
    () => {
      place();
      circuit.fresh();
    },
  ),
  pole: rowOf('pole', (v) => {
    S.pole = v as 'ok' | 'rev';
  }),
  has: rowOf(
    'has',
    (v) => {
      S.has = yes(v);
      S.surge = 0;
    },
    place,
  ),
  sw: rowOf('sw', (v) => {
    S.sw = yes(v);
    S.surge = 0;
  }),
  wave: rowOf(
    'wave',
    (v) => {
      S.wave = yes(v);
    },
    transport,
  ),
  load: rowOf(
    'load',
    (v) => {
      S.load = yes(v);
    },
    place,
  ),
};
circuit.onSwitch = () => {
  S.sw = !S.sw;
  S.surge = 0;
  rows.sw.choose(S.sw ? '1' : '0');
};
/** 交流につなぐ間は、電源の電圧を決められない */
const source = (): void => params.setOff('e', scene === inside && inside.live, '交流 ±10 V');

/* ---------- 場面の切り替え ---------- */
const kinds = new PickMenu<DiodeKind>($('#dio-kind'), (v) => look(v)),
  demos = new PickMenu<DemoId>($('#dio-demo'), (v) => example(v)),
  tabs = new Choice<'in' | 'ci'>($('#dio-scene'), (v) => {
    /* 場面を切り替えても、同じ種類のまま続ける */
    if (v === 'in') look(S.kind.id);
    else example((DEMOS.find((d) => d.kind === S.kind.id) ?? DEMOS[0]).id);
  });
/** 初めの値なら保存から消し、違えば保存する */
const keep = (k: string, v: string, first: string): void => (v === first ? forget(k) : store(k, v));
/** 場面 s を開く。ks は出す行 */
function show(s: Scene, ks: readonly string[]): void {
  scene = s;
  const a = s === inside;
  $('#dio-kind').hidden = !a;
  $('#dio-demo').hidden = a;
  tabs.set(a ? 'in' : 'ci');
  for (const k of [...Object.keys(P), ...Object.keys(rows)]) $(`#p-${k}`).hidden = !ks.includes(k);
  keep('scene', a ? 'in' : 'ci', 'in');
  keep('kind', S.kind.id, 'pn');
  if (!a) keep('demo', circuit.demo.id, 'br');
  source();
  place();
  if (a) inside.fresh();
  scene.settle();
  mark();
  play(true);
  paintRows();
}
/** 「中を見る」を、種類 v で開く。back なら保存した値のまま開く */
function look(v: DiodeKind, back = false): void {
  S.kind = kindOf(v);
  kinds.set(v);
  setText(kinds.btn, S.kind.name);
  const k = sourceOf();
  params.update(k, { v: START[v] });
  if (!back || !saved.has(`p:${k}`)) params.set(k, START[v], { silent: true });
  if (!back) params.set('lux', P.lux.v, { silent: true });
  pick('src', 'dc', back);
  S.lux = params.get('lux');
  inside.e = params.get('e');
  inside.vr = params.get('vr');
  show(inside, v === 'vc' ? ['vr'] : v === 'ph' ? ['lux', 'e'] : ['e', 'src']);
}
/** 回路例 id を開く */
function example(id: DemoId, back = false): void {
  const d = demoOf(id);
  restart(d.kind);
  if (!back) for (const k of ['vin', 'amp', 'lux', 'vt'] as const) params.set(k, P[k].v, { silent: true });
  Object.assign(S, { vin: params.get('vin'), amp: params.get('amp'), lux: params.get('lux'), vt: params.get('vt') });
  pick('src', 'ac', back);
  pick('cap', '0', back);
  pick('pole', 'ok', back);
  for (const k of ['has', 'sw', 'wave', 'load'] as const) pick(k, '1', back);
  demos.set(id);
  setText(demos.btn, d.name);
  circuit.use(d);
  show(circuit, d.rows);
}
/** 選択の行 k を既定値 v にする。back で保存した値があれば、その値にする */
function pick(k: keyof typeof rows, v: string, back: boolean): void {
  const row = rows[k];
  row.setDefault(v);
  if (!back || (k === 'src' && !saved.has('c:p-src'))) row.choose(v);
  const on = row.value === '1';
  if (k === 'src') S.src = row.value as 'ac' | 'dc';
  else if (k === 'pole') S.pole = row.value as 'ok' | 'rev';
  else S[k] = on;
}

const kind0 =
    storedOneOf(
      'kind',
      KINDS.map((k) => k.id),
    ) ?? 'pn',
  demo0 =
    storedOneOf(
      'demo',
      DEMOS.map((d) => d.id),
    ) ?? 'br';
if (stored('scene') === 'ci') example(demo0, true);
else look(kind0, true);
ready = true;
