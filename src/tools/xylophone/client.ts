/** 木琴と鉄琴のページの入口: 板を選んで叩く・曲を弾く → 板の振動（bar.ts）→ 音（tone.ts・sound.ts）と図 */
import { bindRoom } from '@lib/audio/room-panel';
import { pixelRatio } from '@lib/gfx/canvas';
import { watchGLLoss } from '@lib/gfx/context-loss';
import { isUnsupportedGL } from '@lib/gfx/gl';
import { autoPause } from '@lib/music/auto-pause';
import { noteName } from '@lib/music/note';
import { outVol, type PlayKey, TEMPO } from '@lib/music/play-params';
import { StartGate } from '@lib/music/start-gate';
import { Transport } from '@lib/music/transport';
import { nowS } from '@lib/num/clock';
import { ro } from '@lib/num/format';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, $$, setHtml, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { addRow } from '@lib/ui/reset';
import { Toggle } from '@lib/ui/toggle';
import type { MatId } from './bar';
import { Camera } from './camera';
import { drawClose, placeOf } from './close';
import { Hands } from './hands';
import { type Bar, barOf, type Edit, KINDS, type Kind, type KindId, kana, makeBar } from './kinds';
import { DIST, type ShapeKey, shapeRows, VOL0 } from './params';
import { Player } from './player';
import { Stage, sample } from './scene';
import { type Song, type SongId, songFor, songsFor, sourceOf } from './songs';
import { RATE, Sound } from './sound';
import { hitOf, LEVEL, MALLETS, type MalletId, type Partial, render } from './tone';

initToolPage();
const stageEl = $('#xy-stage'),
  face = $('#xy-face'),
  cv = $<HTMLCanvasElement>('#xy-gl'),
  close = $<HTMLCanvasElement>('#xy-close'),
  tip = $('#xy-tip'),
  piece = $<HTMLSelectElement>('#piece');
const sound = new Sound(VOL0),
  stage = new Stage(cv),
  hands = new Hands();

/* ---------- 状態 ---------- */
let kind: Kind = KINDS.xylo,
  mallet = MALLETS.plastic,
  tube = true,
  tempo = 1,
  song: Song = songFor('galop', kind),
  ready = false;
/** 板が並んでいるか。図の準備が済むまでは並ばない */
const built = (): boolean => stage.slots.length > 0;
/** 作り替えた板。楽器を替えると、もとに戻る */
const edits = new Map<number, Edit>();
/** 板を作り替えた回数。覚えた波形が古いかを見分ける */
let made = 0;
interface Ring {
  /** 叩いた時刻 [s] */
  t: number;
  ps: Partial[];
}
const rings = new Map<number, Ring>();
/** 選んだ（最後に叩いた）板。t は叩いた時刻で、叩く前は負 */
let sel: { i: number; u: number; t: number; ps: Partial[] } = { i: 0, u: 0.14, t: -1, ps: [] };
/** これから図で叩いて見せる音 */
const queue: { at: number; i: number; u: number }[] = [];
const NO_SOUND = '音を出せませんでした';
const say = (s: string): void => setText('#snd-msg', s);

/* ---------- 叩く ---------- */
const hasTube = (): boolean => tube && kind.tube;
/** 曲で叩く位置。板ごとに決め、中央から少し外す */
const usual = (i: number): number => 0.13 + 0.05 * Math.sin(i * 2.4);
/** 叩く位置の細かさ。これより近い位置は同じ波形で鳴らす */
const FINE = 24;
function wave(i: number, u: number): AudioBuffer {
  const q = Math.round(u * FINE) / FINE,
    key = [kind.id, i, q, mallet.id, hasTube(), edits.has(i) ? made : ''].join('/');
  return sound.wave(key, () => {
    const { ps, tc } = hitOf(stage.slots[i].bar, mallet, q, hasTube());
    return render(ps, RATE, tc, LEVEL[kind.id]);
  });
}
/** 板の左右の位置を、音の左右に少しだけ移す */
const panOf = (i: number): number => (0.55 * stage.slots[i].x) / (stage.span / 2);
/** 板 i が叩かれた様子を図に出す */
function show(i: number, u: number): void {
  const { ps } = hitOf(stage.slots[i].bar, mallet, u, hasTube()),
    t = nowS(),
    other = i !== sel.i;
  rings.set(i, { t, ps });
  sel = { i, u, t, ps };
  if (other) selected();
  else showParts();
  loop.resume();
}
/** 図か鍵で板 i を叩く。曲は止める */
function strike(i: number, u: number): void {
  breakSong();
  const ac = sound.open();
  say(ac ? '' : NO_SOUND);
  if (ac) sound.play(i, wave(i, u), 0, 1, panOf(i));
  hands.strike(spot(i, u), nowS());
  show(i, u);
}
const spot = (i: number, u: number): { x: number; y: number; z: number } => {
  const s = stage.slots[i];
  return { x: s.x, y: s.y, z: s.z + u * s.hl };
};
/** 条件を変えたら、最後に叩いた板をもう一度鳴らして違いを聴かせる */
function again(): void {
  if (!built()) return;
  sel.ps = hitOf(stage.slots[sel.i].bar, mallet, sel.u, hasTube()).ps;
  showParts();
  if (sound.ac && !player.active) strike(sel.i, sel.u);
  loop.resume();
}

/* ---------- 選んだ板の表示 ---------- */
const parts = $$('#xy-parts li').map((li) => ({
  hz: $('b', li),
  ratio: $('em', li),
  meter: $('i', li),
}));
function showParts(): void {
  const base = sel.ps[0].f;
  parts.forEach(({ hz, ratio }, k) => {
    setHtml(hz, ro(sel.ps[k].f, 'Hz', 3));
    if (k) setText(ratio, `${(sel.ps[k].f / base).toFixed(1)} 倍`);
  });
}
/** 選んだ板が替わった、または作り替えた */
function selected(): void {
  const { bar } = stage.slots[sel.i];
  setText('#xy-kana', kana(bar.n));
  setText('#xy-abc', noteName(bar.n));
  showParts();
  showDiff(bar);
  if (!player.active) fillShape();
  if (!player.active) camera.show(stage.slots[sel.i].x);
}
/** 作り替えた板の高さと、もとの板との差 */
function showDiff(bar: Bar): void {
  const f = bar.modes[0].f,
    d = 12 * Math.log2(f / bar.f0),
    t = Math.abs(d).toFixed(1);
  setText('#xy-diff', t === '0.0' ? 'もとの板と同じ高さ' : `もとの板より ${t} 半音${d > 0 ? '高い' : '低い'}`);
}

/* ---------- 板の形 ---------- */
const matRow = $('#p-mat'),
  mats = new Choice<MatId>(matRow, (v) => reshape({ mat: v }));
addRow(matRow, { isMod: () => mats.isMod(), reset: () => mats.reset() });
const shape = new ParamGroup<ShapeKey>(
  Object.values(shapeRows(300, 10, 20)),
  (v, k) => {
    if (k === 'len') reshape({ L: v.len === shape.def('len').v ? undefined : v.len / 1000 });
    if (k === 'mid') reshape({ h1: v.mid === shape.def('mid').v ? undefined : v.mid / 1000 });
  },
  null,
  { save: false },
);
/** 行の値と範囲を、選んだ板に合わせる */
function fillShape(): void {
  const was = barOf(kind, stage.slots[sel.i].bar.n),
    e = edits.get(sel.i) ?? {},
    rows = shapeRows(was.L * 1000, was.h[0] * 1000, was.h0 * 1000);
  mats.setDefault(kind.mat);
  mats.set(e.mat ?? kind.mat);
  for (const k of ['len', 'mid'] as const) {
    const { k: _k, pre: _pre, inputmode: _mode, ...def } = rows[k],
      now = k === 'len' ? e.L : e.h1;
    shape.update(k, def);
    shape.set(k, now === undefined ? def.v : Math.round(now * 1e4) / 10, { silent: true });
  }
}
/** 選んだ板を作り替える */
function reshape(p: Edit): void {
  if (!built()) return;
  const e = { ...edits.get(sel.i), ...p };
  if (e.mat === kind.mat) e.mat = undefined;
  if (e.mat || e.L || e.h1) edits.set(sel.i, e);
  else edits.delete(sel.i);
  made++;
  const { n } = stage.slots[sel.i].bar,
    bar = edits.has(sel.i) ? makeBar(kind, n, e) : barOf(kind, n);
  stage.swap(sel.i, bar);
  showDiff(bar);
  again();
}

/* ---------- 曲 ---------- */
/** ビブラフォンの曲で、音符の長さだけ鳴らしたあとに板を止める速さ [s] */
const DAMPER = 0.12;
const gate = new StartGate();
const player = new Player({
  now: () => sound.now,
  strike: (n, at, long) => {
    const i = n.n - kind.lo,
      u = usual(i);
    sound.play(i, wave(i, u), at, n.v, panOf(i));
    if (kind.id === 'vibes') sound.damp(i, at + long, DAMPER);
    hands.reach(spot(i, u), nowS() + (at - sound.now), nowS());
    queue.push({ at, i, u });
  },
  ended: () => {
    playing(false);
    transport.stopped(true);
  },
});
sound.busy = () => player.active;
/** 演奏の始まりと終わりに、板の形の行の使える・使えないを替える */
function playing(on: boolean): void {
  mats.setOff(on, '演奏中は変更できません');
  for (const k of ['len', 'mid'] as const) shape.setOff(k, on, '演奏中は変更できません');
  if (!on) fillShape();
  loop.resume();
}
/** 今の楽器・ばちで曲に使う波形を、先に少しずつ作っておく */
function warm(): void {
  if (!built()) return;
  sound.warm([...new Set(song.notes.map((n) => n.n - kind.lo))].map((i) => () => void wave(i, usual(i))));
}
async function startSong(beat: number): Promise<void> {
  if (!ready) return;
  const ok = await gate.start(async () => !!(await sound.ready()));
  if (ok === undefined) return;
  say(ok ? '' : NO_SOUND);
  if (!ok) return;
  clearInterval(hello);
  sound.cut(true);
  queue.length = 0;
  player.start(song, beat, tempo);
  playing(true);
  transport.sync();
}
/** 演奏を止める。all なら鳴っている音も消す */
function halt(all: boolean): void {
  gate.cancel();
  if (!player.active) return;
  player.stop();
  sound.cut(all);
  queue.length = 0;
  hands.rest(nowS());
  playing(false);
}
/** 演奏の操作の外（図・鍵）で曲を止める。止めた位置は残す */
function breakSong(): void {
  if (!player.active && !gate.waiting) return;
  halt(false);
  transport.stopped(false);
}
const transport = new Transport({
  active: () => player.active,
  start: startSong,
  stop: () => halt(true),
  pause: () => {
    const at = player.pos;
    halt(false);
    return at;
  },
  tempo: () => tempo * 100,
});
autoPause(sound, { pause: () => transport.pause(), hidden: () => player.pump() });
/** 曲を替える。from は続きから弾くときの拍 */
function setSong(id: SongId): void {
  halt(true);
  song = songFor(id, kind);
  setText('#xy-oct', song.oct ? `${Math.abs(song.oct)} オクターブ${song.oct > 0 ? '高く' : '低く'}移して演奏` : '');
  transport.setLine(song.line);
  warm();
}
piece.addEventListener('change', () => {
  if (!ready) return;
  setSong(sourceOf(piece.value).id);
  transport.playNew();
});

/* ---------- 楽器の切り替え ---------- */
const mallets = new Choice<MalletId>($('#p-mallet'), (v) => {
  mallet = MALLETS[v];
  if (!ready) return;
  again();
  warm();
});
/** 楽器を組み立てる。演奏中なら、同じ曲が弾けるときは続きから弾く */
function setKind(id: KindId): void {
  const at = player.active ? player.pos : -1,
    was = song.id;
  halt(true);
  kind = KINDS[id];
  rings.clear();
  edits.clear();
  held.clear();
  hover = null;
  stage.load(kind);
  const list = songsFor(kind),
    /* 演奏中でなければ、その楽器に合う曲を選び直す */
    keep = at >= 0 && list.some((s) => s.id === was),
    next = keep ? was : list[0].id;
  piece.replaceChildren(...list.map((s) => new Option(`${s.name}（${s.by}）`, s.id)));
  piece.value = next;
  mallets.setDefault(list[0].mallet);
  /* 開いたときは、保存したばちのままにする */
  if (ready) mallets.choose(list[0].mallet);
  mallet = MALLETS[mallets.value];
  $('#xy-tube').hidden = !kind.tube;
  setSong(next);
  const i = Math.round(stage.slots.length * 0.45);
  sel = { i, u: usual(i), t: -1, ps: hitOf(stage.slots[i].bar, mallet, usual(i), hasTube()).ps };
  camera.fit(stageEl.clientWidth);
  camera.jump(stage.slots[i].x);
  hands.place(kind.hands, Math.min(stage.span, stage.wide), stage.cx);
  selected();
  if (keep) void startSong(at);
  else greet();
}
const tubes = new Toggle($('#xy-tube'), {
  onChange: (v) => {
    tube = stage.tube = v;
    again();
    warm();
  },
});
tube = tubes.on;

/** 楽器が替わったら、低い方から高い方へ板を揺らして見せる（音は出さない） */
let hello: ReturnType<typeof setInterval> | undefined;
function greet(): void {
  clearInterval(hello);
  if (RM.matches) return;
  let k = 0;
  hello = setInterval(() => {
    while (stage.slots[k]?.acc) k++;
    const s = stage.slots[k];
    if (!s || player.active) {
      clearInterval(hello);
      return;
    }
    rings.set(k, { t: nowS(), ps: hitOf(s.bar, mallet, usual(k), hasTube()).ps });
    k++;
    loop.resume();
  }, 38);
}

/* ---------- 図の操作 ---------- */
/** 指（ポインタ）ごとの、最後に叩いた板 */
const held = new Map<number, number>();
let hover: { i: number; u: number } | null = null;
const pick = (e: PointerEvent): { i: number; u: number } | null => {
  const r = face.getBoundingClientRect();
  return stage.pick(e.clientX - r.left, e.clientY - r.top);
};
face.addEventListener('pointerdown', (e) => {
  const q = ready && !e.button ? pick(e) : null;
  if (!q) return;
  face.setPointerCapture(e.pointerId);
  held.set(e.pointerId, q.i);
  clearInterval(hello);
  strike(q.i, q.u);
});
face.addEventListener('pointermove', (e) => {
  if (!ready) return;
  const q = pick(e);
  hover = e.pointerType === 'mouse' ? q : null;
  face.style.cursor = q ? 'pointer' : '';
  if (q && held.has(e.pointerId) && held.get(e.pointerId) !== q.i) {
    held.set(e.pointerId, q.i);
    strike(q.i, q.u);
  }
  loop.resume();
});
for (const t of ['pointerup', 'pointercancel'] as const) face.addEventListener(t, (e) => held.delete(e.pointerId));
face.addEventListener('pointerleave', () => {
  hover = null;
  loop.resume();
});
face.addEventListener('keydown', (e) => {
  if (!ready || e.ctrlKey || e.metaKey || e.altKey) return;
  const side = { ArrowRight: 1, ArrowLeft: -1 }[e.key],
    along = { ArrowUp: -0.12, ArrowDown: 0.12 }[e.key];
  if (side) strike(Math.min(stage.slots.length - 1, Math.max(0, sel.i + side)), sel.u);
  else if (along) strike(sel.i, Math.min(0.95, Math.max(-0.95, sel.u + along)));
  else if (e.key === ' ' || e.key === 'Enter') strike(sel.i, sel.u);
  else return;
  e.preventDefault();
});
/* 横から見た図でも、板の好きな所を叩ける */
close.addEventListener('pointerdown', (e) => {
  if (!ready || e.button) return;
  const r = close.getBoundingClientRect(),
    { bar } = stage.slots[sel.i];
  strike(sel.i, placeOf(r.width, e.clientX - r.left, bar, barOf(kind, bar.n)));
});

/* ---------- フレームごと ---------- */
/** 図の中で板が揺れる回数 [回/秒]。1 つ目と 2 つ目の振動 */
const SHAKE = [6.5, 15];
/** 図の中のたわみの大きさ [mm] */
const SWAY = 13;
const pool = new Map<number, readonly [Float32Array, number]>(),
  FLAT = new Float32Array(17);
/** 板ごとのたわみと光り方を決める */
function shake(now: number): void {
  pool.clear();
  for (const [i, r] of rings) {
    const age = now - r.t,
      T = Math.max(0.35, Math.min(5, r.ps[0].t60));
    if (age > T * 1.2) {
      rings.delete(i);
      continue;
    }
    const ms = stage.slots[i].bar.modes.slice(0, 2),
      g = Math.exp((-4.5 * age) / T),
      a = ms.map((_, k) => {
        const p = r.ps[k].a;
        return (k ? 0.5 : 1) * Math.sign(p) * Math.min(1, Math.abs(p)) * g * Math.cos(2 * Math.PI * SHAKE[k] * age);
      }),
      still = RM.matches,
      top = Math.max(...ms[0].w.map(Math.abs));
    pool.set(i, [
      still
        ? FLAT
        : sample(
            ms.map((m) => m.w),
            a,
            SWAY / top,
          ),
      0.42 * g,
    ]);
  }
  /* 下の図に出している板を、上の図でも明るく見せる */
  if (!pool.has(sel.i)) pool.set(sel.i, [FLAT, kind.mat === 'wood' ? 0.3 : 0.12]);
}
function hint(): void {
  tip.hidden = !hover;
  if (!hover) return;
  const s = stage.slots[hover.i],
    [x, y] = stage.project([s.x, s.y, s.z + hover.u * s.hl]);
  setText(tip, `${kana(s.bar.n)} ${noteName(s.bar.n)}`);
  tip.style.transform = `translate(${x}px,${y}px) translate(-50%,-190%)`;
}
/** 演奏中は、これから叩く板の辺りへ見る範囲を動かす */
function follow(): void {
  if (!camera.part) return;
  const ns = player.soon(4);
  if (!ns.length) return;
  const xs = ns.map((n) => stage.slots[n - kind.lo].x);
  camera.aim((Math.min(...xs) + Math.max(...xs)) / 2);
}
/** 叩いてから、横から見た図を動かしておく時間 [s] */
const LINGER = 6;
function frame(dt: number): boolean {
  if (!ready) return false;
  const now = nowS();
  while (queue.length && queue[0].at <= sound.now) {
    const q = queue.shift();
    if (q) show(q.i, q.u);
  }
  if (player.active) {
    transport.setPos(player.pos);
    follow();
  }
  const sliding = camera.step(dt, RM.matches),
    dpr = pixelRatio(2),
    age = sel.t < 0 ? -1 : now - sel.t,
    { bar } = stage.slots[sel.i];
  shake(now);
  stage.aim(stageEl.clientWidth, stageEl.clientHeight);
  stage.draw(dpr, pool, hands.step(now, dt), mallet);
  camera.draw(new Set(pool.keys()));
  hint();
  drawClose(close, close.clientWidth, close.clientHeight, dpr, {
    bar,
    was: barOf(kind, bar.n),
    u: sel.u,
    mallet,
    ps: sel.ps,
    tube: hasTube(),
    pin: !kind.tube,
    age: RM.matches ? -1 : age,
  });
  const top = Math.max(...sel.ps.map((p) => Math.abs(p.a)), 1e-9);
  parts.forEach(({ meter }, k) => {
    const p = sel.ps[k],
      db = 20 * Math.log10(Math.abs(p.a) / top + 1e-6) - (age < 0 ? 0 : (60 * age) / p.t60);
    meter.style.setProperty('--v', `${Math.max(0, 100 + db * 2)}%`);
  });
  return player.active || rings.size > 0 || hands.moving || sliding || (age >= 0 && age < LINGER);
}
const loop = frameLoop(frame, { maxDt: 0.05 });
const camera = new Camera(stage, $<HTMLCanvasElement>('#xy-map'), () => loop.resume());

/* ---------- 音 ---------- */
let placed = false;
const listen = new ParamGroup<'dist'>([DIST], () => {
  if (placed) room();
});
const room = bindRoom({
  dist: () => listen.get('dist'),
  setOff: (off, note) => listen.setOff('dist', off, note),
  setRoom: (r) => sound.setRoom(r),
});
placed = true;
room();
new ParamGroup<PlayKey>([TEMPO, outVol(VOL0)], (v, k) => {
  sound.vol(v.vol);
  if (tempo === v.tempo / 100) return;
  tempo = v.tempo / 100;
  if (player.active) {
    /* 今の位置から、新しい速さで弾き直す */
    sound.cut();
    queue.length = 0;
    player.retime(tempo);
  } else if (k) transport.refresh();
});

/* ---------- 準備 ---------- */
const watch = watchGLLoss(
  cv,
  { msg: $('#xy-msg'), view: stageEl, busy: $('#xy-busy') },
  {
    kept: () => false,
    stop: () => {
      breakSong();
      ready = false;
      loop.cancel();
    },
  },
);
new ResizeObserver(() => {
  if (!ready) return;
  camera.fit(stageEl.clientWidth);
  loop.resume();
}).observe(stageEl);
matchMedia('(prefers-color-scheme:dark)').addEventListener('change', () => loop.resume());
new MutationObserver(() => loop.resume()).observe(document.documentElement, { attributes: true });
const kinds = new Choice<KindId>($('#xy-kind'), (v) => {
  if (ready) setKind(v);
});
stage.init().then(
  () => {
    setKind(kinds.value);
    ready = true;
    $('#xy-busy').hidden = true;
    loop.resume();
  },
  (e: unknown) =>
    watch.fail(
      e,
      isUnsupportedGL(e)
        ? 'このブラウザでは WebGL2 が使えないため、図を表示できません。'
        : '図を準備できませんでした。ページを読み込み直してください。',
    ),
);
