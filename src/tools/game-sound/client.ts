/** レトロゲーム音源のページ: 曲・4 つの波形と流れる楽譜・選んだ音の調整をつなぐ */
import { evenLine, Transport } from '@lib/music/transport';
import { initToolPage } from '@lib/page/tool-page';
import { widthQuery } from '@lib/ui/breakpoints';
import { Choice } from '@lib/ui/choice';
import { asleep } from '@lib/ui/device';
import { $, $$, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { ParamGroup } from '@lib/ui/param';
import { PickMenu } from '@lib/ui/pick-menu';
import { forget, store, stored } from '@lib/ui/store';
import { ChipAudio } from './audio';
import { CH, FPS } from './chip';
import { applyPreset, type Group, ITEMS, SAME, SPEED_ITEMS, VOL } from './params';
import { LIST, tune } from './songs';
import { makeTables, Synth } from './synth';
import { KIND, type Kind, type Patch, PRESETS, preset, render, type Take, type Tune } from './tune';
import { cell, curve, type Look, roll, rowsIn, tag, wave } from './view';

const root = $('#gsn'),
  wide = widthQuery('--min-900'),
  calm = matchMedia('(prefers-reduced-motion:reduce)');
/* 選択肢の行の値は曲ごとに決まるので、前に選んだ値を戻さない */
for (const k of ['hear', 'duty', 'mode', 'kick', 'arp']) forget(`c:p-${k}`);
initToolPage();

/* ---------- 曲 ---------- */
let key = LIST[0].k;
{
  const k = stored('song');
  if (typeof k === 'string' && LIST.some((s) => s.k === k)) key = k;
}
let w: Tune = tune(key),
  base: Patch[] = tune(key).pat,
  take: Take = render(w),
  sel = 0,
  hear: 'all' | 'one' | 'not' = 'all',
  tab: Group = 'vol',
  /** 再生位置 [コマ] */
  pos = 0,
  /** 曲の終わりから戻り先へ移ったか。楽譜の戻り先の左に、終わりの部分を描く */
  lapped = false,
  playing = false,
  speed = 1,
  /** 楽譜を引く前に鳴っていたか */
  resume = false,
  /** 音源から最後に位置が届いた時刻 */
  heard = 0,
  /** 音源へ最後に位置を送った時刻 */
  sent = 0,
  dirty = true;
const heardOf = (): boolean[] => [0, 1, 2, 3].map((c) => hear === 'all' || (hear === 'one') === (c === sel));
const audio = new ChipAudio((f, on) => {
  heard = performance.now();
  if (!playing || !on) return;
  /* 画面の位置は時計で進め、音源の位置へ少しずつ寄せる。大きくずれたら合わせる */
  const { n, loop } = take,
    span = n - loop,
    at = f < n ? f : f - span;
  let d = at - audio.late * speed - pos;
  if (Math.min(at, pos) >= loop && Math.abs(d) > span / 2) d -= Math.sign(d) * span;
  /* 位置を移した直後は、移す前の位置が遅れて届く */
  if (Math.abs(d) > 6 && heard - sent < 120) return;
  move(Math.abs(d) > 6 ? pos + d : pos + d * 0.15);
});
function move(f: number): void {
  const { n, loop } = take;
  if (f >= n) lapped = true;
  /* 鳴らし始めは、届くまでの遅れの分だけ先頭より前になる */
  pos = f >= n ? f - n + loop : lapped && f < loop ? f + n - loop : Math.max(0, f);
}
/** 値の表の中の、いまの番号 */
const here = (): number => cell(take, Math.min(take.n - 1, Math.floor(pos)), lapped);
const post = (at?: number): void =>
  audio.post({ type: 'take', f: take.f, n: take.n + take.tail, back: take.loop + take.tail, at });
const mutes = (): void => {
  audio.post({ type: 'mute', m: heardOf().map((v) => !v) });
  dirty = true;
};
function changed(): void {
  take = render(w);
  post();
  dirty = true;
}

/* ---------- 再生 ---------- */
function run(on: boolean): void {
  playing = on;
  sent = performance.now();
  audio.post({ type: 'play', on, at: here() + (pos % 1) });
  dirty = true;
}
async function start(row: number): Promise<void> {
  const at = Math.round(row * w.fpr);
  /* 別の位置へ移ったら、1 周目として扱う */
  if (Math.abs(at - pos) > 1) lapped = false;
  pos = at;
  run(true);
  tp.sync();
  const ok = await audio.ready();
  if (!playing) return;
  setText('#gsn-msg', ok ? '' : '音を出せませんでした。');
  if (!ok) tp.pause();
}
const tp = new Transport({
  active: () => playing,
  start,
  stop: () => run(false),
  pause: () => {
    run(false);
    return pos / w.fpr;
  },
  tempo: () => speed * 100,
});
const setLine = (): void => tp.setLine(evenLine({ bar: w.bar, pickup: 0, end: w.rows, sec: (r) => (r * w.fpr) / FPS }));
/** 止めた位置を f にする。鳴らしている間は、その位置から鳴らし直す */
function jump(f: number): void {
  lapped = false;
  pos = Math.min(take.n - 0.5, Math.max(0, f));
  if (playing) {
    run(true);
    return;
  }
  /* 位置の操作の部品は、一時停止のときに受け取った位置を次の始まりとして覚える */
  playing = true;
  tp.pause();
}
document.addEventListener('visibilitychange', () => {
  if (!asleep()) return;
  /* 楽譜を引いている間に隠れたら、離しても鳴らし直さない */
  resume = false;
  tp.pause();
});

const menu = new PickMenu($('#gsn-tune'), (k) => {
  open(k);
  tp.playNew();
});
function open(k: string): void {
  key = k;
  store('song', k);
  w = tune(k);
  base = tune(k).pat;
  pos = 0;
  lapped = false;
  take = render(w);
  show();
  fill();
  audio.vol(out.values().vol, w.db);
  post(0);
  setLine();
  dirty = true;
}
function show(): void {
  menu.set(key);
  menu.btn.textContent = w.name;
}
const sp = new PickMenu($('#gsn-speed'), (v) => {
  speed = Number(v);
  sp.set(v, v !== '1');
  sp.btn.textContent = SPEED_ITEMS.find((x) => x.v === v)?.name ?? '';
  audio.post({ type: 'speed', s: speed });
  tp.refresh();
});

/* ---------- 選んだ音の調整 ---------- */
const nums = ITEMS.filter((x) => x.d),
  numOf = (k: string) => nums.find((x) => x.d?.k === k);
const has = (x: { kinds: readonly Kind[] }): boolean => x.kinds.includes(KIND[sel]);
const out = new ParamGroup<'vol'>([VOL], (v) => audio.vol(v.vol, w.db));
const prm = new ParamGroup<string>(
  nums.map((x) => x.d as NonNullable<typeof x.d>),
  (v, k) => {
    const x = k && numOf(k);
    if (!x || !has(x)) return;
    w.pat[sel][x.key] = (x.from ?? Number)(v[k]);
    after();
  },
  null,
  { save: false },
);
const picks = new Map(
  ITEMS.flatMap((x) =>
    x.c
      ? [
          [
            x.c.k,
            new Choice($(`#p-${x.c.k}`), (v) => {
              w.pat[sel][x.key] = Number(v);
              after();
            }),
          ] as const,
        ]
      : [],
  ),
);
const hearRow = new Choice($('#p-hear'), (v) => {
  hear = v as typeof hear;
  mutes();
});
const menus = (Object.keys(PRESETS) as Kind[]).map((kind) => ({
  kind,
  el: $(`#gsn-p-${kind}`),
  menu: new PickMenu($(`#gsn-p-${kind}`), (k) => {
    w.pat[sel] = applyPreset(w.pat[sel], preset(sel, k), base[sel]);
    fill();
    changed();
    if (!playing) void start(pos / w.fpr);
  }),
}));
/** 使わない行と、プリセットの名前 */
function state(): void {
  const p = w.pat[sel],
    kind = KIND[sel];
  prm.setOff('as', !p.arp, 'アルペジオなし');
  prm.setOff('vr', !p.vd, 'ビブラートなし');
  const m = menus.find((x) => x.kind === kind),
    hit = PRESETS[kind].find((q) => SAME[kind].every((k) => q.p[k] === p[k]));
  m?.menu.set(hit?.k ?? '');
  if (m) m.menu.btn.textContent = `プリセット: ${hit ? hit.name : 'なし'}`;
}
function after(): void {
  state();
  changed();
}
/** 選んだ音の値を、行へ入れる。既定値は曲の設定にする */
function fill(): void {
  const p = w.pat[sel],
    b = base[sel],
    kind = KIND[sel];
  setText('#hd-adj', CH[sel]);
  root.style.setProperty('--c', `var(--gsn-${sel})`);
  for (const x of ITEMS) {
    const row = $(`#p-${x.d?.k ?? x.c?.k}`).parentElement as HTMLElement,
      on = has(x),
      to = x.to ?? Number;
    row.hidden = !on;
    if (x.d) {
      prm.update(x.d.k, { v: on ? to(b[x.key]) : x.d.v });
      prm.set(x.d.k, on ? to(p[x.key]) : x.d.v, { silent: true });
    } else if (x.c) {
      const c = picks.get(x.c.k),
        none = String(x.c.choices[0][0]);
      c?.setDefault(on ? String(b[x.key]) : none);
      c?.set(on ? String(p[x.key]) : none);
    }
  }
  for (const m of menus) m.el.hidden = m.kind !== kind;
  state();
  tabs();
}
const tabRow = $('#gsn-tab');
/** 音色・音量・高さの切り替え。選んだ音に項目のないものは出さない */
function tabs(): void {
  const usable = (g: Group): boolean => ITEMS.some((x) => x.g === g && has(x)),
    now = usable(tab) ? tab : 'vol';
  for (const b of $$<HTMLButtonElement>('button', tabRow)) {
    b.hidden = !usable(b.dataset.v as Group);
    b.setAttribute('aria-pressed', String(b.dataset.v === now));
  }
  for (const d of $$('.gsn-g')) d.hidden = d.dataset.g !== now;
}
tabRow.addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLButtonElement>('button[data-v]');
  if (!b) return;
  tab = b.dataset.v as Group;
  tabs();
});

/* ---------- 音の選択 ---------- */
const boxes = $$('.gsn-l'),
  adj = $('#gsn-adj'),
  fig = $('.gsn-figp');
/** 狭い画面では、波形を画面の上に留めている */
const docked = (): boolean => getComputedStyle(fig).position === 'sticky';
/** 留めた波形のすぐ下に調整のパネルの上端が見える位置までスクロールする。force なら、下にあるときも引き上げる */
function dock(force = false): void {
  if (!docked()) return;
  const end = Number.parseFloat(getComputedStyle(fig).top) + fig.offsetHeight + 12,
    d = adj.getBoundingClientRect().top - end;
  if (d < 0 || (force && d > 0)) scrollBy({ top: d, behavior: force || calm.matches ? 'instant' : 'smooth' });
}
function pick(c: number): void {
  sel = c;
  boxes.forEach((b, i) => {
    b.toggleAttribute('data-on', i === c);
    b.querySelector('.gsn-b')?.setAttribute('aria-pressed', String(i === c));
  });
  fill();
  mutes();
}
boxes.forEach((b, i) => {
  b.querySelector('.gsn-b')?.addEventListener('click', () => {
    pick(i);
    dock();
  });
});
/* 一覧は選んだ項目が見える所まで送り、画面の下にはみ出すときはページも送る */
for (const m of $$('.gsn-page .pk'))
  m.querySelector('.pk-b')?.addEventListener('click', () => {
    const l = m.querySelector<HTMLElement>('.pk-l');
    if (!l || l.hidden) return;
    l.style.maxHeight = '';
    if (adj.contains(m) && docked()) {
      dock(true);
      l.style.maxHeight = `${Math.max(200, innerHeight - m.getBoundingClientRect().bottom - 20)}px`;
    }
    const i = l.querySelector<HTMLElement>('[aria-checked="true"]');
    l.scrollTop = i ? i.offsetTop - l.clientHeight / 2 + i.offsetHeight / 2 : 0;
    l.scrollIntoView({ block: 'nearest' });
  });

/* ---------- 楽譜 ---------- */
const score = $<HTMLCanvasElement>('#gsn-roll');
{
  /* 楽譜を左右に引くと、その分だけ位置が動く。引いている間は音を止め、離すとそこから鳴らす */
  let id: number | null = null,
    x0 = 0,
    from = 0,
    moved = false;
  score.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || id !== null) return;
    id = e.pointerId;
    x0 = e.clientX;
    moved = false;
  });
  score.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return;
    const d = e.clientX - x0;
    if (!moved) {
      /* 楽譜の外で離したマウスは、離したイベントが届かない */
      if (e.pointerType === 'mouse' && !(e.buttons & 1)) id = null;
      if (id === null || Math.abs(d) < 4) return;
      moved = true;
      resume = playing;
      from = pos;
      x0 = e.clientX;
      score.setPointerCapture(id);
      score.classList.add('drag');
      if (resume) run(false);
      return;
    }
    const W = score.clientWidth;
    lapped = false;
    pos = Math.min(take.n - 0.5, Math.max(0, from - (d / (W / rowsIn(W))) * w.fpr));
    tp.setPos(pos / w.fpr);
    dirty = true;
  });
  const end = (e: PointerEvent): void => {
    if (e.pointerId !== id) return;
    id = null;
    score.classList.remove('drag');
    if (!moved) return;
    playing = resume;
    jump(pos);
  };
  score.addEventListener('pointerup', end);
  score.addEventListener('pointercancel', end);
}

/* ---------- 描画 ---------- */
const tables = makeTables(),
  buf = [0, 1, 2, 3].map(() => new Float32Array(4096)),
  got: Float32Array<ArrayBuffer>[] = [],
  waves = $$<HTMLCanvasElement>('.gsn-w'),
  tags = $$('.gsn-n i'),
  cv = $<HTMLCanvasElement>('#gsn-cv');
/** 止まっているときの波形を計算する */
function frozen(): void {
  const y = new Synth(48000, tables, FPS),
    o = new Float32Array(4096);
  y.frames = take.f;
  y.n = take.n + take.tail;
  y.speed = 0;
  y.pos = here() + 0.5;
  y.on = true;
  y.mute = heardOf().map((v) => !v);
  y.process(o, buf);
}
let still = -1;
function draw(): void {
  const live = playing && audio.taps.length === 4 && performance.now() - heard < 400,
    l: Look = { w, take, heard: heardOf(), sel };
  if (live) {
    audio.taps.forEach((t, c) => {
      if (got[c]?.length !== t.fftSize) got[c] = new Float32Array(t.fftSize);
      t.getFloatTimeDomainData(got[c]);
    });
    still = -1;
  } else if (dirty || still !== Math.floor(pos)) {
    still = Math.floor(pos);
    frozen();
  }
  const j = here();
  for (let c = 0; c < 4; c++) {
    const ms = (c === 2 ? 26 : 13) * (wide.matches ? 1.4 : 1);
    wave(waves[c], c, live ? got[c] : buf[c], live ? audio.rate : 48000, ms, !l.heard[c]);
    const t = tag(l, c, j);
    if (tags[c].textContent !== t) tags[c].textContent = t;
  }
  roll(score, l, pos, lapped);
  const i = take.who[sel][j],
    x = i ? w.tr[sel][i - 1] : null;
  curve(
    cv,
    sel,
    w.pat[sel],
    w.chd[Math.floor(x?.t ?? 0)] ?? w.chd.find(Boolean) ?? null,
    x?.n ?? 60,
    x && !x.hit && take.vol[sel][j] ? pos - x.t * w.fpr : -1,
  );
}
new ResizeObserver(() => {
  dirty = true;
}).observe(root);
void document.fonts?.ready.then(() => {
  dirty = true;
});
show();
hearRow.set('all');
pick(0);
audio.vol(out.values().vol, w.db);
post(0);
setLine();
frameLoop(
  (dt) => {
    if (playing) {
      if (performance.now() - heard < 400) move(pos + dt * FPS * speed);
      tp.setPos(pos / w.fpr);
    } else if (Math.abs(tp.at * w.fpr - pos) > 1e-3) {
      /* 止まっている間に、位置の欄か先頭に戻るボタンで動かした */
      lapped = false;
      pos = tp.at * w.fpr;
      dirty = true;
    }
    if (dirty || playing) draw();
    dirty = false;
  },
  { maxDt: 0.05 },
).start();
