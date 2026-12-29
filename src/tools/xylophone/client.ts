/** 木琴と鉄琴のページのエントリポイント: 板を選んで叩く・曲を弾く → 板の振動（bar.ts）→ 音（tone.ts・lib/audio/struck-sound.ts）と図 */
import { bindRoom } from '@lib/audio/room-panel';
import { RATE, StruckSound } from '@lib/audio/struck-sound';
import { pixelRatio } from '@lib/gfx/canvas';
import { watchGLLoss } from '@lib/gfx/context-loss';
import { isUnsupportedGL } from '@lib/gfx/gl';
import { autoPause } from '@lib/music/auto-pause';
import { noteName } from '@lib/music/note';
import { outVol, type PlayKey, TEMPO } from '@lib/music/play-params';
import { StartGate } from '@lib/music/start-gate';
import { StruckPlayer } from '@lib/music/struck-player';
import { Transport } from '@lib/music/transport';
import { nowS } from '@lib/num/clock';
import { ro } from '@lib/num/format';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, $$, setHtml, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { addRow, mark } from '@lib/ui/reset';
import { Toggle } from '@lib/ui/toggle';
import { MATS, type MatId } from './bar';
import { Camera } from './camera';
import { drawClose, placeOf } from './close';
import { Hands } from './hands';
import { type Bar, barOf, KIND_IDS, KINDS, type Kind, type KindId, kana } from './kinds';
import { drawMarks } from './marks';
import { DIST, type ShapeKey, shapeRows, VOL0 } from './params';
import { Rebuild } from './rebuild';
import { Stage, sample } from './scene';
import { buildBar, midMax, plainRig, type Rig } from './setup';
import { type Song, type SongId, songFor, songsFor, sourceOf } from './songs';
import { hitOf, LEVEL, MALLETS, type MalletId, type Partial, render } from './tone';

initToolPage();
const stageEl = $('#xy-stage'),
  face = $('#xy-face'),
  cv = $<HTMLCanvasElement>('#xy-gl'),
  marks = $<HTMLCanvasElement>('#xy-marks'),
  close = $<HTMLCanvasElement>('#xy-close'),
  tip = $('#xy-tip'),
  piece = $<HTMLSelectElement>('#piece');
const sound = new StruckSound(VOL0),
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
/** 楽器ごとの板の設定。楽器を替えても残し、ページを開き直すと元に戻す */
const rigs = Object.fromEntries(KIND_IDS.map((id) => [id, plainRig(KINDS[id])])) as Record<KindId, Rig>;
const rig = (): Rig => rigs[kind.id];
/** 長さと中央の厚さを、すべての板で変えるか、選んだ板だけで変えるか */
let scope: 'all' | 'one' = 'all';
interface Ring {
  /** 叩いた時刻 [s] */
  t: number;
  ps: Partial[];
}
const rings = new Map<number, Ring>();
/** 選んだ板。図か鍵で叩くと替わり、曲では替わらない。u・t・ps は、その板が最後に叩かれた位置と時刻と音で、叩く前の t は負 */
let sel: { i: number; u: number; t: number; ps: Partial[] } = { i: 0, u: 0.14, t: -1, ps: [] };
/** これから図で叩いて見せる音 */
const queue: { at: number; i: number; u: number }[] = [];
const NO_SOUND = '音を出せませんでした。';
const say = (s: string): void => setText('#snd-msg', s);

/* ---------- 叩く ---------- */
const hasTube = (): boolean => tube && kind.tube;
/** 曲で叩く位置。板ごとに決め、中央から少し外す */
const usual = (i: number): number => 0.13 + 0.05 * Math.sin(i * 2.4);
/** 叩く位置の細かさ。これより近い位置は同じ波形で鳴らす */
const FINE = 24;
function wave(i: number, u: number, bar = stage.slots[i].bar): AudioBuffer {
  const q = Math.round(u * FINE) / FINE,
    key = [kind.id, i, q, mallet.id, hasTube(), bar.mat.id, bar.L, bar.h[0]].join('/');
  return sound.wave(key, () => {
    const { ps, tc } = hitOf(bar, mallet, q, hasTube());
    return render(ps, RATE, tc, LEVEL[kind.id]);
  });
}
/** 板の左右の位置を、音の左右に少しだけ移す */
const panOf = (i: number): number => (0.55 * stage.slots[i].x) / (stage.span / 2);
/** 板 i が叩かれた様子を図に出す */
function show(i: number, u: number): void {
  const { ps } = hitOf(stage.slots[i].bar, mallet, u, hasTube()),
    t = nowS();
  rings.set(i, { t, ps });
  if (i === sel.i) {
    sel = { i, u, t, ps };
    showParts();
  }
  loop.resume();
}
/** 図か鍵で板 i を叩いて選ぶ。演奏中は、曲に重ねて鳴らす */
function strike(i: number, u: number): void {
  const ac = sound.open();
  say(ac ? '' : NO_SOUND);
  if (ac) sound.play(i, wave(i, u), 0, 1, panOf(i));
  hands.strike(spot(i, u), nowS());
  const other = i !== sel.i;
  sel.i = i;
  show(i, u);
  if (other) selected();
}
const spot = (i: number, u: number): { x: number; y: number; z: number } => {
  const s = stage.slots[i];
  return { x: s.x, y: s.y, z: s.z + u * s.hl };
};
/** 条件を変えたら、選んだ板をもう一度鳴らして違いを聴かせる。演奏中は、曲の次の音から違いが出る */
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
  showBar(bar);
  fillShape();
  if (!player.active) camera.show(stage.slots[sel.i].x);
}
const mm = (v: number, d: number): string => (v * 1000).toFixed(d);
/** 選んだ板の材料と寸法、もとの高さとの差 */
function showBar(bar: Bar): void {
  const d = 12 * Math.log2(bar.modes[0].f / bar.f0),
    t = Math.abs(d).toFixed(1);
  setText('#xy-mat', bar.mat.name);
  setText('#xy-dim', `長さ ${mm(bar.L, 0)} mm・中央の厚さ ${mm(bar.h[0], 1)} mm`);
  setText('#xy-diff', t === '0.0' ? '元の高さと同じ' : `元の高さより ${t} 半音${d > 0 ? '高い' : '低い'}`);
  const from = bar.mat.id === kind.mat ? '' : `\n（${MATS[kind.mat].name}）`;
  setText('#xy-ghost', bar === barOf(kind, bar.n) ? '' : `破線: 元の板${from}`);
}

/* ---------- 板の設定 ---------- */
const matRow = $('#p-mat'),
  fitRow = $('#p-fit'),
  ownRow = $('#xy-own');
const mats = new Choice<MatId>(matRow, (v) => {
  rig().all.mat = v;
  change();
});
const fit = new Choice<'keep' | 'same'>(fitRow, (v) => {
  rig().all.keep = v === 'keep';
  change();
});
for (const [row, c] of [
  [matRow, mats],
  [fitRow, fit],
] as const)
  addRow(row, { isMod: () => c.isMod(), reset: () => c.reset() });
const shape = new ParamGroup<ShapeKey>(
  Object.values(shapeRows({ len: 100, mid: 100 }, 140)),
  (v) => {
    const { all, own } = rig(),
      { len, mid } = v;
    if (scope === 'all') Object.assign(all, { len, mid });
    else if (len === all.len && mid === all.mid) own.delete(selNote());
    else own.set(selNote(), { len, mid });
    change();
  },
  null,
  { save: false },
);
new Choice<typeof scope>($('#p-scope'), (v) => {
  scope = v;
  fillShape();
});
addRow(ownRow, { isMod: () => rig().own.size > 0, reset: clearOwn });
$('#xy-own button').addEventListener('click', clearOwn);
/** 1 枚だけ変えた板を、すべてほかの板と同じ設定に戻す */
function clearOwn(): void {
  rig().own.clear();
  change();
}
const selNote = (): number => kind.lo + sel.i;
/** 長さと中央の厚さの行を、対象の板の値と既定値に合わせる */
function fillShape(): void {
  const { all, own } = rig(),
    n = selNote(),
    one = scope === 'one',
    now = (one && own.get(n)) || all,
    rows = shapeRows(one ? all : { len: 100, mid: 100 }, midMax(kind));
  for (const k of ['len', 'mid'] as const) {
    const { k: _k, pre: _pre, inputmode: _mode, ...def } = rows[k];
    shape.update(k, def);
    shape.set(k, now[k], { silent: true });
  }
  setText(
    '#xy-to',
    one ? `対象: ${kana(n)}（${noteName(n)}）の 1 枚だけ` : `対象: ${kind.name}の ${kind.hi - kind.lo + 1} 枚すべて`,
  );
  setText('#xy-own span', `ほかと寸法が違う板: ${own.size} 枚`);
  mark();
}
/** 設定のすべての行を、今の楽器の値に合わせる */
function fillRig(): void {
  const { all } = rig();
  mats.setDefault(kind.mat);
  mats.set(all.mat);
  fit.set(all.keep ? 'keep' : 'same');
  fillShape();
}
/** 設定が変わった。板を裏で作り直し、できたら切り替える */
function change(): void {
  if (!built()) return;
  fillShape();
  rebuild.request();
}
const notesOf = (k: Kind): number[] => Array.from({ length: k.hi - k.lo + 1 }, (_, i) => k.lo + i);
/** 切り替える前に波形を作っておく、曲の先の長さ [拍] */
const SOON = 6;
function* prepare(): Generator<void, void> {
  const k = kind,
    /* 途中で設定が変わっても、1 回の作り直しの中では同じ値を使う */
    want = structuredClone(rig()),
    next: Bar[] = [];
  for (const n of notesOf(k)) {
    next.push(buildBar(k, n, want));
    yield;
    if (kind !== k) return;
  }
  for (const n of new Set(player.soon(SOON))) {
    wave(n - k.lo, usual(n - k.lo), next[n - k.lo]);
    yield;
    if (kind !== k) return;
  }
  const diff = next.flatMap((b, i) =>
    b.L === stage.slots[i].bar.L && b.h[0] === stage.slots[i].bar.h[0] && b.mat === stage.slots[i].bar.mat ? [] : [i],
  );
  if (!diff.length) return;
  if (diff.length === 1) stage.swap(diff[0], next[diff[0]]);
  else stage.load(k, next);
  showBar(next[sel.i]);
  again();
  warm();
}
/** 作り直しに時間がかかるときだけ、進めていることを知らせる */
let slow: ReturnType<typeof setTimeout> | undefined;
const rebuild = new Rebuild(prepare, (on) => {
  clearTimeout(slow);
  if (on) slow = setTimeout(() => setText('#xy-wait', '作り直し中…'), 150);
  else setText('#xy-wait', '');
});

/* ---------- 曲 ---------- */
/** ビブラフォンの曲で、音符の長さだけ鳴らしたあとに板を止める速さ [s] */
const DAMPER = 0.12;
const gate = new StartGate();
const player = new StruckPlayer({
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
    transport.stopped(true);
  },
});
sound.busy = () => player.active;
/** 今の楽器・ばちで曲に使う波形を、先に少しずつ作っておく */
function warm(): void {
  if (!built()) return;
  const { notes } = song,
    from = player.active ? notes.findIndex((n) => n.t >= player.pos) : 0,
    /* 今の位置から先に使う順に作る */
    order = [...notes.slice(Math.max(0, from)), ...notes].map((n) => n.n - kind.lo);
  sound.warm([...new Set(order)].map((i) => () => void wave(i, usual(i))));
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
  loop.resume();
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
  loop.resume();
}
/** 図を描けなくなったときに曲を止める。止めた位置は残す */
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
/** 曲で最もよく叩く音。初めに選んでおくと、演奏中に横から見た図が動く */
function favorite({ notes }: Song): number {
  const c = new Map<number, number>();
  for (const { n } of notes) c.set(n, (c.get(n) ?? 0) + 1);
  return [...c].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
}
/** 楽器を組み立てる。演奏中なら、同じ曲が弾けるときは続きから弾く */
function setKind(id: KindId): void {
  const at = player.active ? player.pos : -1,
    was = song.id;
  halt(true);
  kind = KINDS[id];
  rings.clear();
  held.clear();
  hover = null;
  stage.load(
    kind,
    notesOf(kind).map((n) => buildBar(kind, n, rig())),
  );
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
  const i = favorite(song) - kind.lo;
  sel = { i, u: usual(i), t: -1, ps: hitOf(stage.slots[i].bar, mallet, usual(i), hasTube()).ps };
  camera.fit(stageEl.clientWidth);
  camera.jump(stage.slots[i].x);
  hands.place(kind.hands, Math.min(stage.span, stage.wide), stage.cx);
  selected();
  fillRig();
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
}
/** 指している板の音名。選んだ板には、図のマークに名前がある */
function hint(): void {
  tip.hidden = !hover || hover.i === sel.i;
  if (!hover || tip.hidden) return;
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
  drawMarks(marks, stageEl.clientWidth, stageEl.clientHeight, dpr, stage, sel.i, rig().own);
  camera.draw(new Set(pool.keys()), sel.i, rig().own);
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
        ? 'このブラウザでは WebGL2 を使えないため、立体図を表示できません。'
        : '立体図を準備できませんでした。ページを再読み込みしてください。',
    ),
);
