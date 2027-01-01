import { onPick } from '@lib/audio/gesture';
import { Rig } from '@lib/circuit/board/rig';
import { open as openChart } from '@lib/circuit/charts';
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
import { forget, store } from '@lib/ui/store';
import { storedOneOf } from '@lib/ui/stored';
import { wave } from './charts';
import { Circuit, Clock } from './circuit';
import { DEMOS, type DemoId } from './demos';
import { Inside } from './inside';
import { Opened, REALS } from './opened';
import { CAPS, INSIDE, micro, OPEN } from './params';
import type { Pos } from './plates';
import type { Scene } from './scene';
import type { RealKind } from './shapes';
import { Sound } from './sound';

initToolPage();
type Mode = 'in' | 'ci' | 'ki';
const figs = $('#cpc-figs'),
  clock = new Clock(),
  inside = new Inside(),
  opened = new Opened(),
  circuits = [new Circuit(clock, 0), new Circuit(clock, 1)],
  snd = new Sound();
let mode: Mode = 'in',
  playing = true,
  /** 最初の場面を開いたか */
  ready = false;

/* ---------- 図 ---------- */
/** 図を 1 つ置く場所。回路例では 2 つ、ほかの場面では 1 つ使う */
class Slot {
  scene: Scene | null = null;
  private readonly one: HTMLElement;
  private readonly fig: HTMLElement;
  private readonly box: HTMLElement;
  private readonly cv: HTMLCanvasElement;
  private readonly msg: HTMLElement;
  /** 2 つ目の図は、使うときに初めて準備する */
  private rig: Rig | null = null;
  private width = 0;
  /** 組み立てた回数 */
  private made = 0;
  private name = '';

  constructor(k: number) {
    this.one = $(`#cpc-one${k}`);
    this.fig = $('.cpc-fig', this.one);
    this.box = $(`#cpc-rig${k}`);
    this.cv = $<HTMLCanvasElement>(`#cpc-cv${k}`);
    this.msg = $('.cpc-msg', this.one);
    const hit = (e: Event) => (e.target as Element).closest<SVGElement>('.cb-hit')?.dataset.btn;
    this.box.addEventListener('click', (e) => {
      const b = hit(e);
      if (b) this.scene?.press(b);
    });
    this.box.addEventListener('keydown', (e) => {
      const b = hit(e);
      if (!b || (e.key !== 'Enter' && e.key !== ' ')) return;
      e.preventDefault();
      if (!e.repeat) this.scene?.press(b);
    });
  }
  /** 場面 s を出す。name が変わったら視点を最初に戻す */
  show(s: Scene | null, name = ''): void {
    const other = name !== this.name;
    this.scene = s;
    this.name = name;
    this.one.hidden = !s;
    if (!s) return;
    this.place();
    if (other) this.rig?.view.home();
  }
  /** 図を今の条件と幅で組み立てる */
  place(): void {
    this.width = this.fig.clientWidth;
    if (!this.scene || !this.width) return;
    this.scene.place(this.width);
    this.rebuild();
  }
  /** 幅が変わっていれば組み立て直す */
  fit(): void {
    if (this.scene && this.fig.clientWidth !== this.width) this.place();
  }
  /** 場面が組み立てた図を表示する */
  rebuild(): void {
    const { scene: s } = this,
      b = s?.built;
    if (!s || !b) return;
    this.box.style.height = `${s.top}px`;
    this.cv.style.height = this.fig.style.height = `${s.h}px`;
    this.rig ??= this.make(s);
    this.rig.frame(s.frame);
    this.rig.show(`${++this.made}`, () => b.kit);
  }
  private make(s: Scene): Rig {
    const say = (t: string): void => {
      setText(this.msg, t);
      this.msg.hidden = !t;
    };
    return new Rig(this.box, s.frame, {
      ready: () => {
        this.box.classList.remove('cb-wait');
        say('');
      },
      lost: () => this.box.classList.add('cb-wait'),
      fail: (e) =>
        say(
          isUnsupportedGL(e)
            ? 'このブラウザでは WebGL2 を使えないため、回路図を表示できません。'
            : '回路図を準備できませんでした。ページを再読み込みしてください。',
        ),
    });
  }
  draw(dt: number): void {
    const { scene: s, rig } = this,
      b = s?.built;
    if (!s || !rig || !b) return;
    for (const [k, t] of Object.entries(b.texts())) rig.text(k, t);
    rig.update({
      n: b.volts(),
      I: {},
      q: b.moved(),
      gain: s.gain,
      vmax: b.vmax,
      dt,
      down: { go: clock.ops.press },
      lit: s.lit,
      off: s.off,
      turn: s.turn,
    });
    const g = fitContext(this.cv, this.width, s.h, pixelRatio(2));
    if (!g) return;
    g.clearRect(0, 0, this.width, s.h);
    s.over?.(g, rig.view, this.width);
  }
}
const slots = [new Slot(0), new Slot(1)];
const placeAll = (): void => {
  for (const s of slots) s.place();
};
inside.onMove = opened.onMove = () => slots[0].rebuild();

/* ---------- 波形 ---------- */
const plots = [0, 1].map((k) => ({
  cv: $<HTMLCanvasElement>(`#cpc-w${k}`),
  title: $(`#hd-w${k}`),
  keys: $(`#cpc-k${k}`),
  was: '',
}));
function key(name: string, color: string): HTMLElement {
  const s = document.createElement('span');
  s.append(document.createElement('i'), name);
  if (color) s.style.setProperty('--c', `var(${color})`);
  else s.className = 'cpc-dot';
  return s;
}
function plot(): void {
  (slots[0].scene?.charts() ?? []).forEach((c, k) => {
    const p = plots[k],
      /* 線が 1 本なら、見出しだけで分かる */
      lines = c.traces.length > 1 ? c.traces : [],
      now = [c.title, ...lines.map((t) => t.name), c.dot].join();
    if (p.was !== now) {
      p.was = now;
      setText(p.title, c.title);
      p.cv.setAttribute('aria-label', `${c.title}の波形`);
      p.keys.replaceChildren(...lines.map((t) => key(t.name, t.color)), ...(c.dot ? [key(c.dot, '')] : []));
    }
    const o = openChart(p.cv);
    if (o) wave(o, c);
  });
}

/* ---------- 時間 ---------- */
const loop = frameLoop(
  (sec) => {
    const dt = playing ? sec : 0;
    for (const { scene: s } of slots) {
      if (!s) continue;
      /* 分解の動きに一時停止はない */
      if (s === opened) s.step(sec);
      else if (dt) s.step(dt);
      /* 一時停止中に変えた設定も、針・スイッチ・明るさへ反映する */
      s.pose(sec);
    }
    for (const s of slots) s.draw(dt);
    plot();
  },
  { maxDt: 0.05, noNegative: true },
);
/** 図も波形も画面の外にある間は止める */
const seen = new Set<Element>();
const watch = new IntersectionObserver((es) => {
  for (const e of es) {
    if (e.isIntersecting) seen.add(e.target);
    else seen.delete(e.target);
  }
  if (seen.size) loop.resume();
  else loop.cancel();
});
watch.observe(figs);
watch.observe($('#cpc-two'));
new ResizeObserver(() => {
  for (const s of slots) s.fit();
}).observe(figs);

const pp = $<HTMLButtonElement>('#cpc-pp');
function play(on: boolean): void {
  playing = on;
  pp.classList.toggle('on', on);
  pp.title = on ? '一時停止' : '再生';
  pp.setAttribute('aria-label', pp.title);
}
pp.addEventListener('click', () => play(!playing));

/* ---------- 図の下のボタン ---------- */
const act = $<HTMLButtonElement>('#cpc-act'),
  sndB = $<HTMLButtonElement>('#cpc-snd'),
  zero = $<HTMLButtonElement>('#cpc-zero');
/** 分解した形へ向かっているか */
let apart = false;
function label(): void {
  const { id } = clock.demo,
    demo = mode === 'ci' ? id : null;
  act.hidden = mode === 'in' || demo === 'ripple' || demo === 'treble';
  zero.hidden = demo !== 'bounce';
  sndB.hidden = demo !== 'treble';
  setText(
    act,
    mode === 'ki'
      ? apart
        ? '元に戻す'
        : '分解'
      : id === 'hold'
        ? clock.ops.on
          ? 'スイッチを切る'
          : 'スイッチを入れる'
        : 'ボタンを押す',
  );
  setText(sndB, snd.on ? '音を停止' : '音を再生');
}
function press(): void {
  play(true);
  clock.act();
  label();
}
for (const c of circuits) c.onAct = press;
act.addEventListener('click', () => {
  if (mode === 'ki') steps.set('open', apart ? 0 : 100);
  else press();
});
zero.addEventListener('click', () => clock.zero());

/* ---------- 試聴 ---------- */
const farads = (): number => clock.ops.c * 1e-6,
  sndMsg = $('#cpc-snd-msg');
function hush(): void {
  snd.stop();
  label();
}
function listen(): void {
  setText(sndMsg, snd.start(farads(), has.value === '1') ? '' : '音を出せませんでした。');
  label();
}
sndB.addEventListener('click', () => {
  if (snd.on) hush();
  else listen();
});
autoPause(snd, { pause: hush, hidden: () => undefined });

/* ---------- 入力欄 ---------- */
const params = new ParamGroup<string>([...Object.values(INSIDE), ...Object.values(CAPS)], (v, k) => {
  const { cell } = inside;
  Object.assign(cell, { e: v.e, f: v.f, r: v.r });
  Object.assign(cell.aim, { area: v.area / 100, gap: v.gap / 100 });
  if (!ready) return;
  if (mode === 'ci') {
    clock.ops.c = micro(v[CAPS[clock.demo.id].k]);
    if (snd.on) snd.route(farads(), has.value === '1');
  } else if (!playing || RM.matches) inside.settle();
  /* 極板は、時間とともに動かす */ else if (k === 'area' || k === 'gap') return;
  else inside.mark();
  placeAll();
});
/** 分解の程度。見ている途中の姿なので、保存せず、変更した設定にも数えない（既定値を今の値にそろえる） */
const steps = new ParamGroup<'open'>(
  [OPEN],
  (v) => {
    opened.aim(v.open / 100);
    apart = v.open > 0;
    if (!ready) return;
    steps.update('open', { v: v.open });
    label();
  },
  null,
  { save: false },
);
/** スイッチ。時間とともに変わる状態なので、再生と同じく保存しない */
const pos = choice<Pos>('pos', (v) => turn(v)),
  src = choice<'dc' | 'ac'>('src', (v) => {
    inside.cell.ac = v === 'ac';
    if (!ready) return;
    inside.cell.pos = 'ch';
    pos.set('ch');
    inside.empty();
    slots[0].place();
    rows();
  }),
  has = choice<'0' | '1'>('has', (v) => {
    if (snd.on) snd.route(farads(), v === '1');
  });
/* 止まっている間に選んだら鳴らし始める */
onPick($('#p-has'), () => {
  if (!snd.on) listen();
});
function turn(v: Pos): void {
  inside.cell.pos = v;
  inside.cell.flow();
  play(true);
  inside.mark();
}
inside.onLever = () => {
  const v: Pos = inside.cell.pos === 'ch' ? 'dis' : 'ch';
  pos.set(v);
  turn(v);
};

/* ---------- 場面の切り替え ---------- */
const demos = new PickMenu<DemoId>($('#cpc-demo'), (v) => example(v)),
  reals = new PickMenu<RealKind>($('#cpc-real'), (v) => look(v)),
  tabs = new Choice<Mode>($('#cpc-scene'), (v) => {
    if (v === 'in') within();
    else if (v === 'ci') example(clock.demo.id);
    else look(opened.kind.id);
  });
/** 「電源の電圧」の欄の名前。前に読み上げ用の名前が入っているので、後ろの文字だけを替える */
const eName = $('#n-e').lastChild as Text;
/** 場面に合わせて、行・凡例・ボタンを出す */
function rows(): void {
  const { id } = clock.demo,
    shown: readonly string[] =
      mode === 'ci'
        ? [CAPS[id].k, ...(id === 'treble' ? ['has'] : [])]
        : mode === 'ki'
          ? ['open']
          : ['pos', 'src', 'e', ...(inside.cell.ac ? ['f'] : []), 'area', 'gap', 'r'];
  for (const k of [...Object.keys(INSIDE), ...Object.values(CAPS).map((d) => d.k), 'open', 'pos', 'src', 'has'])
    $(`#p-${k}`).hidden = !shown.includes(k);
  setText($('#p-pos [data-v=ch]'), inside.cell.ac ? '電源側' : '充電');
  /* 交流では、実効値と区別する */
  eName.data = inside.cell.ac ? '電源の電圧（振幅）' : '電源の電圧';
  $('#cpc-demo').hidden = mode !== 'ci';
  $('#cpc-real').hidden = mode !== 'ki';
  pp.hidden = mode === 'ki';
  setText($('#cpc-rate'), slots[0].scene?.rate ?? '');
  for (const el of $$('#cpc-lg [data-in]')) el.hidden = el.dataset.in === 'i' ? mode === 'ki' : mode !== 'in';
  const top = slots[0].scene?.built?.vmax ?? 10,
    signed = mode === 'in' || (mode === 'ci' && (id === 'ripple' || id === 'treble'));
  setText($('#cpc-v0'), signed ? `−${top} V` : '0 V');
  setText($('#cpc-v1'), `${signed ? '+' : ''}${top} V`);
  $('.cpc-v').classList.toggle('cpc-up', !signed);
  $('#cpc-two').hidden = mode === 'ki';
  $('#cpc-two').classList.toggle('one', mode === 'ci');
  label();
  mark();
}
/** 初めの値なら保存から消し、違えば保存する */
const keep = (k: string, v: string, first: string): void => (v === first ? forget(k) : store(k, v));
/** 場面を出す。name は視点を分ける名前で、b は 2 つ目の図 */
function show(m: Mode, name: string, a: Scene, b: Scene | null = null): void {
  mode = m;
  snd.stop();
  setText(sndMsg, '');
  tabs.set(m);
  keep('scene', m, 'in');
  keep('demo', clock.demo.id, DEMOS[0].id);
  keep('real', opened.kind.id, REALS[0].id);
  figs.classList.toggle('cpc-pair', !!b);
  slots[1].show(b, name);
  slots[0].show(a, name);
  play(!RM.matches);
  rows();
}
const within = (): void => show('in', 'in', inside);
function example(id: DemoId): void {
  clock.use(id, micro(params.get(CAPS[id].k)));
  demos.set(id);
  setText(demos.btn, clock.demo.name);
  show('ci', id, circuits[0], circuits[1]);
}
/** 種類 v を、閉じた形から見る */
function look(v: RealKind): void {
  opened.kind = REALS.find((r) => r.id === v) ?? REALS[0];
  steps.set('open', 0);
  opened.aim(0, true);
  reals.set(v);
  setText(reals.btn, opened.kind.name);
  show('ki', v, opened);
}

const first = {
  scene: storedOneOf('scene', ['in', 'ci', 'ki'] as const),
  demo: storedOneOf(
    'demo',
    DEMOS.map((d) => d.id),
  ),
  real: storedOneOf(
    'real',
    REALS.map((r) => r.id),
  ),
};
inside.cell.ac = src.value === 'ac';
inside.settle();
if (first.demo) clock.use(first.demo, micro(params.get(CAPS[first.demo].k)));
if (first.real) opened.kind = REALS.find((r) => r.id === first.real) ?? REALS[0];
if (first.scene === 'ci') example(clock.demo.id);
else if (first.scene === 'ki') look(opened.kind.id);
else within();
ready = true;
