/** 送電のページのエントリポイント: 入力 → 計算（grid.ts）→ 3D モデルと値 */
import { watchGLLoss } from '@lib/gfx/context-loss';
import { isUnsupportedGL } from '@lib/gfx/gl';
import { initToolPage } from '@lib/page/tool-page';
import { widthQuery } from '@lib/ui/breakpoints';
import { Choice } from '@lib/ui/choice';
import { $, $$, setHtml, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { PickMenu } from '@lib/ui/pick-menu';
import { forget, store } from '@lib/ui/store';
import { storedFinite, storedOneOf } from '@lib/ui/stored';
import { Toggle } from '@lib/ui/toggle';
import { type Cond, solve } from './grid';
import { EXAMPLES, type ExampleId, type Key, KM, type Mode, OWN, PARAMS, roundVolt, SEND } from './params';
import { dist, percent, tint, volt } from './show';
import { Stage } from './stage';
import { type Demo, TALK } from './talk';
import { drawTrack } from './track';
import { type Host, type Probe, View } from './view';

initToolPage();

/* ---------- 状態 ---------- */
const FIRST = { km: 1, vs: 100 };
const c: Cond = {
  vg: 100,
  vs: storedFinite('vs', (v) => v >= SEND[0] && v <= SEND[SEND.length - 1]) ?? FIRST.vs,
  p: 2000,
  km: storedOneOf('km', KM) ?? FIRST.km,
  ohm: 0.5,
};
const keep = (k: 'km' | 'vs'): void => {
  if (c[k] === FIRST[k]) forget(k);
  else store(k, c[k]);
};
const probe: Probe = { open: false, u: 0.5 };
/** 図を描く準備ができた */
let ready = false;
/** 図が画面に入っている */
let seen = true;
const slim = widthQuery('--max-640');
const lanes = $('#pwr-lanes');
const mode = new Choice<Mode>($('#pwr-mode'), () => show());

/* ---------- 図 ---------- */
const host: Host = {
  onDevice() {
    for (const v of views) {
      const k = v.dc ? 'bare:dc' : 'bare:ac';
      if (v.device.on) forget(k);
      else store(k, true);
    }
    update();
  },
  pick(open, u = probe.u) {
    probe.open = open;
    probe.u = Math.min(1, Math.max(0, u));
    showProbe();
  },
  rotate(turn, tilt) {
    for (const v of views) {
      v.lane.cam.rotate(turn, tilt);
      v.lane.dirty = true;
      v.stale = true;
    }
    draw();
  },
};
const views: View[] = [];
const live = (): View[] => views.filter((v) => v.on);
const loop = frameLoop(
  (dt) => {
    let again = !RM.matches;
    for (const v of live()) {
      if (v.lane.dirty) v.stale = true;
      v.lane.draw(dt);
      v.place(mode.value, slim.matches);
      if (v.lane.dirty) again = true;
    }
    return again;
  },
  { maxDt: 0.05, noNegative: true },
);

/** 図を描き始める。画面の外にある間は、入ったときに描く */
function draw(): void {
  if (ready && seen) loop.start();
}
RM.addEventListener('change', draw);

async function prepare(): Promise<void> {
  const els = { msg: $('#pwr-msg'), view: $('#pwr-stage'), busy: $('#pwr-busy') },
    stages: Stage[] = [],
    watches = $$('.pwr-lane', lanes).map((root) => {
      const cv = $<HTMLCanvasElement>('canvas', root),
        loss = watchGLLoss(cv, els, {
          kept: () => false,
          stop: () => {
            ready = false;
            loop.cancel();
          },
        });
      return { root, cv, loss };
    });
  try {
    for (const { cv, root } of watches) {
      const stage = new Stage(cv);
      stages.push(stage);
      views.push(new View(root, stage, root.dataset.l === 'dc', host));
    }
    for (const v of views) if (storedOneOf(v.dc ? 'bare:dc' : 'bare:ac', [true])) v.device.set(false);
    await Promise.all(stages.map((s) => s.prepare()));
  } catch (e) {
    watches[0].loss.fail(
      e,
      isUnsupportedGL(e)
        ? 'このブラウザでは WebGL2 を使えないため、送電の図を表示できません。'
        : '送電の図を準備できませんでした。',
    );
    return;
  }
  if (watches.some((w) => w.loss.lost)) return;
  ready = true;
  els.busy.hidden = true;
  for (const el of $$('.pwr-ov, .pwr-vals', lanes)) el.hidden = false;
  show();
  /* 準備の間に解説を開いていたら、その段の実演をここで始める */
  if (!$('#pwr-note').hidden) TALK[page].demo(demo);
  new IntersectionObserver((es) => {
    if (!ready) return;
    seen = es.at(-1)?.isIntersecting ?? true;
    if (seen) loop.resume();
    else loop.cancel();
  }).observe(lanes);
}
/** 大きさが変わったら描き直す（動きを減らす設定では、描き続けていないため） */
new ResizeObserver(() => refresh()).observe(lanes);
void document.fonts.ready.then(() => refresh());
function refresh(): void {
  for (const v of views) v.stale = true;
  draw();
}

/** 選んだ送り方の列だけを出す */
function show(): void {
  const m = mode.value;
  lanes.dataset.m = m;
  for (const v of views) {
    v.root.hidden = m !== 'both' && (m === 'dc') !== v.dc;
    v.lane.dirty = true;
  }
  update();
}
function showProbe(): void {
  /* 狭い画面で 1 本だけのときは、途中の値が「電線の損失」の所を使う間だけ、つまみの右に全体の損失を出す */
  $('#pwr-now').inert = slim.matches && mode.value !== 'both' && !probe.open;
  for (const v of live()) v.pick(probe, c.km);
  draw();
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && probe.open) host.pick(false);
});
slim.addEventListener('change', () => {
  for (const v of views) v.lane.dirty = true;
  update();
});

/* ---------- 送る電圧のつまみ ---------- */
const voltIn = $<HTMLInputElement>('#pwr-v');
/** 出ている列の装置をすべて外したので、つまみで発電機の電圧を動かすか */
const own = (): boolean => views.length > 0 && live().every((v) => !v.device.on);
const range = (): readonly [number, number] => {
  const t = own() ? OWN : SEND;
  return [t[0], t[t.length - 1]];
};
const toU = (v: number): number => {
  const [a, b] = range();
  return Math.min(1, Math.max(0, Math.log(v / a) / Math.log(b / a)));
};
const toVolt = (u: number): number => {
  const [a, b] = range();
  return a * Math.exp(u * Math.log(b / a));
};
function setVolt(v: number): void {
  const [a, b] = range(),
    x = Math.min(b, Math.max(a, roundVolt(v)));
  if (own()) {
    c.vg = x;
    params.set('vg', x, { silent: true });
  } else {
    c.vs = x;
    keep('vs');
  }
  update();
}
voltIn.addEventListener('input', () => setVolt(toVolt(Number(voltIn.value))));

const rowVg = $('#p-vg');
let wasOwn: boolean | null = null;
/** つまみの名前と目盛りを、動かす電圧に合わせる */
function relabel(): void {
  const o = own();
  if (o === wasOwn) return;
  const name = $('#pwr-vn');
  setText(name, o ? '発電機の電圧' : '送る電圧');
  /* 動かすものが替わったことに気づけるように、名前を少しの間だけ明るくする */
  if (wasOwn !== null) {
    name.classList.remove('pwr-new');
    void name.offsetWidth;
    name.classList.add('pwr-new');
  }
  wasOwn = o;
  rowVg.hidden = o;
  setHtml('#pwr-tick', (o ? OWN : SEND).map((v) => `<span style="left:${toU(v) * 100}%">${volt(v)}</span>`).join(''));
}
let painted = '';
function paint(): void {
  const o = own(),
    ls = live(),
    key = [mode.value, o, c.p, c.km, c.ohm, c.vg, ...ls.map((v) => v.device.on)].join();
  if (key === painted) return;
  painted = key;
  const { html, short, best } = drawTrack(
    ls.map((v) => {
      const dev = v.device.on;
      return {
        dc: v.dc,
        line: o || dev ? (u) => solve({ ...c, [o ? 'vg' : 'vs']: toVolt(u) }, dev, !v.dc) : null,
      };
    }),
  );
  $('#pwr-tr').innerHTML = html;
  $('#pwr-short').inert = !short;
  $('#pwr-best').inert = !best;
}
/** つまみの右に出す、損失の割合 */
function sum(): string {
  const both = mode.value === 'both';
  return live()
    .map(({ line, dc, device }) => {
      if (!line) return '';
      const fixed = !device.on && !own() ? `<em>${volt(line.v0)} V<span class="pwr-w"> のまま</span></em>` : '',
        name = both ? `<i${dc ? ' class="pwr-lo"' : ''}></i>${dc ? '直流' : '交流'}${fixed}` : '';
      return `<span>${name}<b style="color:${tint(line.enough ? line.lost : 1)}">${percent(line.lost).replace('<', '&lt;')}</b> %</span>`;
    })
    .join('');
}

/* ---------- 電線の長さ・条件・例 ---------- */
const lenIn = $<HTMLInputElement>('#pwr-l');
function setKm(km: number): void {
  c.km = km;
  keep('km');
  markExample();
  update();
}
lenIn.addEventListener('input', () => setKm(KM[Number(lenIn.value)]));

const menu = new PickMenu<ExampleId>($('#pwr-eg'), (v) => example(v));
function markExample(): void {
  const e = EXAMPLES.find((x) => x.p === c.p && x.km === c.km && x.ohm === c.ohm);
  setText(menu.btn, e?.name ?? '例を選ぶ');
  for (const b of $$('#pwr-eg [role=menuitemradio]')) b.setAttribute('aria-checked', String(b.dataset.v === e?.v));
}
function example(v: ExampleId): void {
  const e = EXAMPLES.find((x) => x.v === v);
  if (!e) return;
  for (const k of ['p', 'ohm'] as const) {
    c[k] = e[k];
    params.set(k, e[k], { silent: true });
  }
  setKm(e.km);
}
const params = new ParamGroup<Key>(PARAMS, (v) => {
  Object.assign(c, v);
  markExample();
  update();
});

/** 条件を画面のすべてに反映する */
function update(): void {
  const o = own(),
    v = o ? c.vg : c.vs,
    k = KM.indexOf(c.km),
    u = toU(v),
    [n, unit] = dist(c.km).split(' ');
  relabel();
  /* つまみを動かしている間は、丸めた値へ引き戻さない */
  if (document.activeElement !== voltIn || Math.abs(Number(voltIn.value) - u) > 0.02) voltIn.value = String(u);
  voltIn.setAttribute('aria-valuetext', `${volt(v)} V`);
  setText('#pwr-vo', volt(v));
  lenIn.value = String(k);
  lenIn.style.setProperty('--p', String(k / (KM.length - 1)));
  lenIn.setAttribute('aria-valuetext', dist(c.km));
  setText('#pwr-lo', n);
  setText('#pwr-lu', unit);
  if (!ready) return;
  paint();
  for (const w of live()) w.set(c, slim.matches);
  setHtml('#pwr-now', sum());
  const ac = live().find((w) => !w.dc)?.line;
  $('#pwr-charge').inert = !(ac && c.km >= 10 && ac.i0 > ac.i1 * 1.3);
  showProbe();
}

/* ---------- 開くと下に出る欄 ---------- */
const fold = (btn: string, box: HTMLElement, onOpen?: () => void): Toggle =>
  new Toggle($(btn), {
    onChange: (on) => {
      box.hidden = !on;
      if (!on) return;
      onOpen?.();
      box.scrollIntoView({ block: 'nearest', behavior: RM.matches ? 'auto' : 'smooth' });
    },
  });
fold('#pwr-cond', $('#pwr-cp'));

/** 解説の実演で、これから動かす分 */
let waits: ReturnType<typeof setTimeout>[] = [];
let move: { from: number; to: number; sec: number; t: number } | null = null;
const glide = frameLoop(
  (dt) => {
    if (!move) return false;
    move.t = Math.min(1, move.t + dt / move.sec);
    const { from, to, t } = move;
    setVolt(from * (to / from) ** (t * t * (3 - 2 * t)));
    return t < 1;
  },
  { maxDt: 0.1, noNegative: true },
);
/** 段を送るか、つまみなどに触れたら、残りの実演をやめる */
function halt(): void {
  waits.forEach(clearTimeout);
  waits = [];
  move = null;
  glide.cancel();
}
const demo: Demo = {
  show(m) {
    mode.choose(m);
    for (const v of views) v.device.set(true);
    show();
    host.onDevice();
  },
  example,
  volt: setVolt,
  glide(v, sec = 1.4, wait = 0) {
    const go = (): void => {
      if (RM.matches) {
        setVolt(v);
        return;
      }
      move = { from: c.vs, to: v, sec, t: 0 };
      glide.reset();
      glide.start();
    };
    if (wait && !RM.matches) waits.push(setTimeout(go, wait * 1000));
    else go();
  },
};
let page = 0;
const next = $('#pwr-next');
function tell(i: number): void {
  halt();
  page = i;
  setHtml('#pwr-say', TALK[i].t);
  setText(next, i < TALK.length - 1 ? '次へ' : '最初へ');
  if (ready) TALK[i].demo(demo);
}
fold('#pwr-tell', $('#pwr-note'), () => tell(0));
$('#pwr-tell').addEventListener('click', halt, { capture: true });
next.addEventListener('click', () => tell((page + 1) % TALK.length));
for (const id of ['#pwr-stage', '#pwr-cp'])
  for (const k of ['pointerdown', 'keydown'] as const) $(id).addEventListener(k, halt, { capture: true });

void prepare();
