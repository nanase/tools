/**
 * 声のしくみのページの配線。声の出し方は 2 つある。
 * - 文と 1 拍: 口の動きの予定（plan.ts）を作り、Worker が作った音（say.ts）を鳴らす。図は鳴っている時刻の形を描く
 * - 続けて鳴る声: 地図の上の位置の形（map.ts）で、AudioWorklet が鳴らす（desk.ts・talker.ts）
 */
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, $$, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { forget, store, storeToggle } from '@lib/ui/store';
import { storedStrings } from '@lib/ui/stored';
import { onThemeChange } from '@lib/ui/theme';
import { Toggle } from '@lib/ui/toggle';
import type { Peak } from './acoustic';
import { Desk, heard } from './desk';
import { pulse } from './glottis';
import { headOf } from './head';
import { ipaOf } from './ipa';
import { type Mora, parse } from './kana';
import { cell, formAt, inside } from './map';
import { resonances, sway } from './model';
import { Plan, type Pose, shapeOf } from './plan';
import { howOf, kanaOf, one, TEXTS } from './rows';
import { Sayer } from './say';
import { noise } from './speaker';
import { Stage } from './stage';
import { Strip } from './strip';
import { area, reach } from './tract';
import { nearest, real, type Spot, spot, VowelMap } from './vowel-map';
import type { Form, Vowel } from './vowels';

initToolPage();
const app = $('#vo-app'),
  field = $<HTMLInputElement>('#vo-text'),
  play = $<HTMLButtonElement>('#vo-play'),
  sel = $<HTMLSelectElement>('#vo-sel'),
  now = $('#vo-now'),
  how = $('#vo-how');
/** 声の設定が変わったあと、文の音を作り直すまでの待ち [ms] */
const RENEW = 220;
/** 1 拍だけのときの大きさ（続けて鳴る声と、文の中の 1 拍の間） */
const ONE = 0.735;

let /** 選んでいる行（子音） */
  row = 'a',
  /** 図に出している文の予定。鳴らしていないときも、時間の図の位置で形を見られる */
  script: Plan | null = null,
  /** 今の口の動き: 文・1 拍・時間の図の位置を見ている */
  mode: '' | 'text' | 'kana' | 'look' = '',
  look = 0,
  /** 1 拍のあと、続けて鳴る声へ渡し終えたか */
  handed = false,
  /** 息の粒を出し終えた、はじける音の数 */
  popped = 0,
  /** 拍ごとの高低（空なら語の形から決める） */
  tone = '',
  /** 地図の上の位置（格子の中）と、動いて行く先 */
  pos: Spot = spot('a'),
  goal: { a: Spot; b: Spot; t: number; T: number } | null = null,
  clock = 0,
  /** 声帯の開閉の位置（1 で 1 周期） */
  ph = 0.25,
  mapStale = true,
  /** 文の音を作ったときの声の設定 */
  voiced = '',
  /** 声の設定が変わり、文の音が古くなった */
  stale = false,
  redo: ReturnType<typeof setTimeout> | undefined;

const loop = frameLoop(tick, { maxDt: 0.05 }),
  map = new VowelMap(),
  stage = new Stage(),
  strip = new Strip(),
  desk = new Desk((voice) => {
    if (voice) {
      renew();
      mapStale = true;
    } else if (mode === 'look' && desk.on) halt();
    loop.resume();
  }),
  { t } = desk,
  sayer = new Sayer(desk.audio);

/* ---------- 文と 1 拍を話す ---------- */
/** 文を読み直して、時間の図を作る。読める文なら true */
function read(): boolean {
  const { list, bad } = parse(field.value, tone),
    ok = !bad && list.some((m) => m.v !== '-' && m.v !== 'Q');
  setText(
    '#vo-msg',
    bad ? `「${[...new Set(bad)].slice(0, 4).join('・')}」は読めません。ひらがなで入力してください。` : '',
  );
  $('#vo-strip').classList.toggle('vo-old', !ok);
  play.disabled = !ok;
  if (!ok) return false;
  script = new Plan(list, desk.voicing);
  stale = false;
  strip.set(script);
  strip.at(-1, false);
  sayer.make(list, script.o);
  return true;
}
function halt(): void {
  /* 1 拍を鳴らすと、作りかけの文の音が捨てられる */
  if (sayer.plan && mode !== 'text') later();
  sayer.stop();
  if (mode === 'look') strip.at(-1, false);
  mode = '';
  popped = 0;
  handed = false;
  play.classList.remove('on');
  play.setAttribute('aria-label', '話す');
  desk.shut(false);
}
async function start(list: readonly Mora[], m: 'text' | 'kana'): Promise<void> {
  halt();
  clearTimeout(redo);
  goal = null;
  mode = m;
  desk.shut(true);
  if (m === 'text') {
    play.classList.add('on');
    play.setAttribute('aria-label', '止める');
  }
  loop.resume();
  const ok = await sayer.play(list, desk.voicing, m === 'kana' ? ONE : 1);
  heard(ok);
  if (!ok) halt();
}
function talk(): void {
  if (mode === 'text') {
    halt();
    strip.at(-1, false);
    loop.resume();
  } else if (read() && script) void start(script.list, 'text');
}
/** 文を替えたとき（高低の指定も替わる） */
function edit(high = ''): void {
  tone = high;
  if (mode) halt();
  keep();
}
function keep(): void {
  if (field.value === TEXTS[0][0] && tone === TEXTS[0][1]) forget('text');
  else store('text', [field.value, tone]);
}
sayer.onData = (y, to, fs) => {
  if (script && sayer.of(script.list)) strip.data(y, to, fs);
};
sayer.onEnd = () => {
  const was = mode;
  halt();
  if (was === 'text') strip.at(-1, false);
  else later();
  loop.resume();
};
play.addEventListener('click', talk);
field.addEventListener('keydown', (e) => {
  /* Safari は、変換を確定する Enter を 229 で送る */
  if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) talk();
});
const typed = (): void => {
  edit();
  read();
  loop.resume();
};
field.addEventListener('input', (e) => {
  if (!(e as InputEvent).isComposing) typed();
});
field.addEventListener('compositionend', typed);
sel.addEventListener('change', () => {
  const s = TEXTS[Number(sel.value)];
  if (sel.value && s) {
    field.value = s[0];
    edit(s[1]);
    talk();
  }
  sel.value = '';
});
strip.onFlip = (i) => {
  if (!script) return;
  const flat = script.list.flatMap((m, j) => (m.v === '-' ? [] : [m.hi === (j !== i) ? '1' : '0']));
  edit(flat.join(''));
  if (read() && script) void start(script.list, 'text');
};
strip.onSeek = (s) => {
  if (mode === 'text' || mode === 'kana') halt();
  desk.rest();
  mode = 'look';
  look = s;
  goal = null;
  strip.at(s, false);
  loop.resume();
};
/** 声の設定が変わったら、文の音を作り直す */
function renew(): void {
  const k = JSON.stringify(desk.voicing);
  if (k === voiced) return;
  if (voiced) {
    stale = true;
    later();
  }
  voiced = k;
}
function later(): void {
  clearTimeout(redo);
  redo = setTimeout(refresh, RENEW);
}
/** 文の音が古いか作りかけなら、作り直す。話している途中なら最初から話し直し、1 拍が鳴っていれば終わるのを待つ */
function refresh(): void {
  const old = script,
    go = mode === 'text';
  if (sayer.plan && !go) return;
  if (stale) {
    if (go) halt();
    if (!read() || !script) return;
    if (go) void start(script.list, 'text');
    else if (mode === 'look' && old) {
      look = script.like(old, look);
      strip.at(look, false);
    }
  } else if (script && !strip.full && !sayer.of(script.list)) sayer.make(script.list, script.o);
}

/* ---------- 地図と五十音 ---------- */
/** 1 拍の音を出す。f があれば、地図の上の位置の母音にする */
const kana = (k: string, f?: Form): void => void start([{ ...one(k), ...(f ? { f } : {}) }], 'kana');
function apply(): void {
  const f = formAt(pos[0], pos[1]);
  if (f) t.set(f);
}
function setRow(r: string): void {
  row = r;
  for (const e of $$('[data-row]')) e.setAttribute('aria-pressed', String(e.dataset.row === r));
  mapStale = true;
}
/** 選んでいる行の、母音 v の拍を鳴らす。あ行は続けて鳴る声で、その母音まで動かす */
function vowel(v: Vowel): void {
  if (row === 'a') {
    if (mode) halt();
    goal = { a: pos, b: spot(v), t: 0, T: 0.18 };
    desk.try();
  } else {
    const k = kanaOf(row, v);
    if (k) kana(k);
  }
}
let grab = -1;
map.box.addEventListener('pointerdown', (e) => {
  if (mode) halt();
  grab = e.pointerId;
  map.box.setPointerCapture(e.pointerId);
  const q = map.pick(e),
    f = formAt(q[0], q[1]),
    k = row === 'a' ? '' : kanaOf(row, nearest(q));
  desk.press(true);
  if (k && f) {
    pos = q;
    t.set(f);
    kana(k, f);
  } else goal = { a: pos, b: q, t: 0, T: 0.09 };
  e.preventDefault();
});
map.box.addEventListener('pointermove', (e) => {
  if (e.pointerId !== grab) return;
  if (goal) goal.b = map.pick(e);
  else {
    pos = map.pick(e);
    apply();
    loop.resume();
  }
});
for (const n of ['pointerup', 'pointercancel'] as const)
  map.box.addEventListener(n, (e) => {
    if (e.pointerId !== grab) return;
    grab = -1;
    desk.press(false);
  });
map.box.addEventListener('keydown', (e) => {
  const d = { ArrowLeft: [-0.5, 0], ArrowRight: [0.5, 0], ArrowUp: [0, -0.5], ArrowDown: [0, 0.5] }[e.key];
  if (!d) return;
  e.preventDefault();
  if (mode) halt();
  goal = null;
  pos = inside(pos[0] + d[0], pos[1] + d[1]);
  apply();
  desk.try(400);
});
for (const b of $$('[data-row]'))
  b.addEventListener('click', () => {
    setRow(b.dataset.row ?? 'a');
    if (row !== 'a') kana(kanaOf(row, 'a'));
    loop.resume();
  });
/* 五十音のボタン。地図の子音も、押した行に合わせる */
const keys = $$('[data-kn]');
for (const b of keys)
  b.addEventListener('click', () => {
    const k = b.dataset.kn ?? '';
    setRow(b.dataset.kr ?? 'a');
    if (k === 'を' || k === 'ん') kana(k);
    else vowel(b.dataset.kv as Vowel);
    loop.resume();
  });
/** 鳴っているかなのボタンを光らせる */
let lit = '';
function glow(k: string): void {
  if (k === lit) return;
  lit = k;
  for (const b of keys) b.classList.toggle('vo-snd', b.dataset.kn === k);
}
const tab = new Choice<string>($('#vo-tab'), show);
function show(v: string): void {
  app.dataset.tab = v;
  loop.resume();
}
show(tab.value);
const sym = $('#vo-sym');
new Toggle(sym, {
  onChange: (on) => {
    app.classList.toggle('vo-noipa', !on);
    strip.ipa = on;
    strip.lay();
    if (mode === 'look') strip.at(look, false);
  },
});
storeToggle(sym);

/* ---------- 描く ---------- */
/** 声帯のすき間。声が出ている間は、開いたり閉じたりを遅くして見せる */
const FOLD = pulse(0.9);
const gap = (): number => 0.6 * FOLD.u(ph);
const hz = (p: readonly Peak[]): void => {
  for (const i of [0, 1]) setText(`#vo-r${i + 1}`, p[i] ? `${Math.round(p[i].f / 10) * 10} Hz` : '');
};
/** 母音の形の、共鳴の高さ */
const ring = (f: Form, len: number): Peak[] => {
  const s = { ...f, len };
  return resonances({ a: area(s), len: reach(s) });
};
/** 地図を描き直してから、今の位置を重ねる */
function drawMap(on: boolean, mark: boolean): void {
  if (mapStale) {
    map.paint({ row, who: t.who, len: t.len });
    const r = real(t.who, t.len);
    setText('#vo-cross', r ? `× は${t.who === 'c' ? '子ども' : '女性'}の実測の平均` : '');
  }
  mapStale = false;
  map.over(pos, clock, { on, mark, calm: RM.matches });
}
/** 文と 1 拍の、今の口の状態 */
function poseNow(): { p: Pose; plan: Plan; s: number } | null {
  if (mode === 'look') return script && { p: script.pose(look), plan: script, s: look };
  const { plan } = sayer;
  return mode && plan ? { p: plan.pose(Math.max(0, sayer.time)), plan, s: sayer.time } : null;
}
/** 文と 1 拍の 1 コマ。続けて描くなら true */
function speak({ p, plan, s }: { p: Pose; plan: Plan; s: number }, dt: number): boolean {
  const still = mode === 'look',
    { a, len, form } = shapeOf(p, t.len),
    /* 図の歯は 39・40 番にある。計算の狭い所（38〜41 番）は、図では歯の裏に寄せる */
    seen = { ...p, nar: p.nar.map((n) => (n.p.lc > 37 && n.p.lc < 42 ? { ...n, p: { ...n.p, lc: 36.6 } } : n)) },
    h = headOf(
      { ...form, len: t.len },
      Float64Array.from(shapeOf(seen, t.len).a, (v) => Math.sqrt((4 * v) / Math.PI)),
    ),
    m = plan.list[p.i],
    on = s >= plan.at[0] && s < plan.at[plan.at.length - 1] && m.v !== '-',
    wide = p.ag > 0.085 || !!plan.o.whisper,
    /* 閉じた口からは音が出ない */
    open = Math.min(1, Math.min(...a.slice(24)) / 0.1),
    /* 子音の動きの深さ */
    deep = Math.max(0, ...p.nar.map((n) => n.m)),
    /* 地図の格子は、男性の声道の長さで作ってある */
    base = ring(p.form, 16.8);
  if (base.length > 1) pos = inside(...cell(base[0].f, base[1].f));
  t.set(p.form);
  drawMap(false, !still && on);
  if (still || RM.matches) stage.flow.clear();
  else {
    ph = (ph + dt) % 1;
    const w = noise(a, p.ag, p.nose),
      from = w.src > 36 && w.src < 43 ? 34.5 : w.src - 2;
    if (deep > 0.3) stage.flow.step(dt, from, w.g > 0.3 && p.ag > 0.08 ? 150 : p.ag > 0.1 && open > 0.3 ? 80 : 0);
    else stage.flow.step(dt, 2, p.ag > 0.1 && open > 0.3 ? 80 : 0);
    for (let q = plan.pops[popped]; q && q.t <= s; q = plan.pops[++popped])
      stage.flow.add(Math.min(q.p.lc, q.p.lc > 42 ? 44 : 36) - 1, Math.round(26 * q.g));
  }
  const loud = (plan.o.whisper ? 0.4 : 1) * p.amp,
    /* 動きを減らす設定では、話している間も色を変えない */
    air =
      RM.matches && !still
        ? null
        : { in: sway({ a, len }, p.f0, p.rd).map((v) => 1.1 * loud * v), lip: loud * open, nose: loud * p.nose },
    busy = stage.draw(
      {
        h,
        nose: p.nose,
        gap: wide ? 0.75 : p.amp > 0.4 ? gap() : 0.03,
        say: !on ? '' : wide ? '（開く）' : p.amp > 0.4 ? '（ふるえる）' : '',
        air,
        breath: true,
      },
      dt,
    );
  setText('#vo-now', on ? m.kana : '');
  setText('#vo-ipa', on ? `[${ipaOf(plan.list, p.i)}]` : '');
  setText('#vo-near', '');
  setText('#vo-how', on ? howOf(m) : '');
  now.style.opacity = '';
  how.style.opacity = deep > 0.25 || wide ? '' : '.7';
  hz(ring(p.form, t.len));
  glow(on ? m.kana : '');
  if (mode === 'text') strip.at(sayer.time, true);
  /* 1 拍のあと、押したままなら続けて鳴る声へ渡す */
  if (mode === 'kana' && !handed && s >= plan.at[1] - 0.04) {
    handed = true;
    if (desk.waiting) {
      t.set(plan.list[0].f ?? p.form);
      mode = '';
      desk.shut(false);
    }
  }
  return !still || busy || map.live;
}
/** 続けて鳴る声の 1 コマ。続けて描くなら true */
function hold(dt: number): boolean {
  if (goal) {
    goal.t = Math.min(goal.T, goal.t + dt);
    const x = goal.t / goal.T,
      k = x * x * (3 - 2 * x),
      { a, b } = goal;
    pos = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
    apply();
    if (x >= 1) goal = null;
  }
  t.step();
  const { on } = desk,
    loud = on ? 1 : 0.35,
    n = t.near;
  drawMap(on, on);
  if (on && !RM.matches) ph = (ph + dt) % 1;
  stage.flow.step(dt, 0, 0);
  const busy = stage.draw(
    {
      h: headOf(t.shape),
      nose: 0,
      gap: t.whisper ? 0.75 : gap(),
      say: !on ? '' : t.whisper ? '（開く）' : '（ふるえる）',
      air: { in: t.air.map((v) => 1.1 * loud * v), lip: on ? 1 : 0.2, nose: 0 },
      breath: stage.flow.live,
    },
    dt,
  );
  setText('#vo-now', n.kana);
  setText('#vo-ipa', n.kana && `[${ipaOf([one(n.kana)], 0)}]`);
  setText('#vo-near', n.far < 0.3 ? '' : 'に近い母音');
  setText('#vo-how', '');
  now.style.opacity = String(Math.max(0.35, Math.min(1, 1.25 - n.far)));
  hz(t.peaks);
  glow(on && n.far < 0.3 ? n.kana : '');
  return busy || on || !!goal || stage.flow.live || map.live;
}
function tick(dt: number): boolean {
  clock += dt;
  const cue = poseNow();
  return cue ? speak(cue, dt) : hold(dt);
}

/* 図は、入れる要素の大きさが決まってから描く */
const fit = new ResizeObserver(() => {
  map.fit();
  stage.fit();
  strip.lay();
  if (mode === 'look') strip.at(look, false);
  mapStale = true;
  loop.resume();
});
for (const el of [map.box, stage.root, strip.box]) fit.observe(el);
onThemeChange(() => {
  mapStale = true;
  strip.lay();
  if (mode === 'look') strip.at(look, false);
  loop.resume();
});

const kept = storedStrings('text');
[field.value, tone] = kept?.length === 2 ? kept : TEXTS[0];
apply();
read();
renew();
