/** 音声の破損のページ: 図をなぞると 3 形式のファイルの同じ時刻が壊れ、戻した音の崩れを図と波形と音に出す */
import { bindAudioFile } from '@lib/audio-input/audio-file';
import { initToolPage } from '@lib/page/tool-page';
import { Choice, choice } from '@lib/ui/choice';
import { asleep } from '@lib/ui/device';
import { $, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { reserveHeight } from '@lib/ui/keep-height';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { onThemeChange } from '@lib/ui/theme';
import { Toggle } from '@lib/ui/toggle';
import { askWorker } from '@lib/ui/worker-ask';
import { mountHow } from './how';
import { type Hurt, hurtAll, judge, type Result, ratio, type Tool } from './hurt';
import { PER_BLOCK } from './ima';
import { drawMap, drawStrip, ROWS, type StateAt, spotAt, stateAt, T0, T1 } from './map';
import { FMTS, type Fmt, makeAll, type Srcs } from './model';
import { inks } from './paint';
import { DUR, type Example, type SoundId, VOL } from './params';
import { decoder, mono, Player, sound } from './sound';

initToolPage();
mountHow($('#auc-how'));

const cv = $<HTMLCanvasElement>('#auc-map'),
  strips = FMTS.map((f) => [f, $<HTMLCanvasElement>(`#auc-w-${f}`), $(`#auc-m-${f}`)] as const);
let src: Srcs | null = null,
  res: Record<Fmt, Result> | null = null,
  state: StateAt = () => 0,
  list: Hurt[] = [],
  tool: Tool = 'flip',
  ink = inks(),
  /** 壊し直す・描き直す */
  stale = true,
  dirty = true;

/* ---------- 音 ---------- */
const player = new Player(T0, T1),
  { deck } = player;
deck.volume(VOL.v);
const playing = new Toggle($('#auc-play'), {
  onChange: (on) => {
    if (on) void deck.play();
    else deck.pause();
    /* 音を出せない環境では、入のまま残さない */
    playing.set(deck.playing || deck.starting);
  },
});
deck.onState = () => {
  playing.set(deck.playing || deck.starting);
  dirty = true;
};
new ParamGroup<'vol'>([VOL], (v) => deck.volume(v.vol));
document.addEventListener('visibilitychange', () => {
  if (asleep()) deck.suspend();
});

/* ---------- 音源 ---------- */
/** 音源を選ぶたびに進める番号。遅れて届いた前の音源を捨てる */
let job = 0;
const spawn = (): Worker => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
async function take(from: Promise<Float32Array>): Promise<void> {
  const mine = ++job;
  setText('#snd-msg', '');
  try {
    const x = await from;
    if (mine !== job) return;
    /* Worker を使えない環境では、ここで計算する */
    const made = await askWorker<Float32Array, Srcs>(spawn, x).catch(() => makeAll(x));
    if (mine !== job) return;
    player.source(x);
    src = made;
    stale = true;
  } catch {
    if (mine === job) setText('#snd-msg', '音源を読み込めませんでした。ほかの音源を選んでください。');
  }
}
const fileMsg = $('#fmsg'),
  NO_FILE = fileMsg.textContent ?? '';
function load(id: SoundId): void {
  setText(fileMsg, NO_FILE);
  fileMsg.classList.remove('er');
  void take(sound(id));
}
const song = choice<SoundId | ''>('song', (v) => {
  if (v) load(v);
});
if (song.value) load(song.value);
/** 復号したファイルの音 */
let opened: Float32Array | null = null;
bindAudioFile({
  input: $<HTMLInputElement>('#fin'),
  button: $('#fbtn'),
  drop: $('.auc-src'),
  msg: fileMsg,
  max: DUR,
  context: decoder,
  take: (b) => {
    opened = mono(b);
  },
  /* ファイルを復号している間にほかの音源が選ばれたら、そちらを残す */
  holdSwitch: () => {
    const mine = job;
    return () => {
      if (mine === job) return false;
      setText(fileMsg, NO_FILE);
      return true;
    };
  },
  onLoad: () => {
    if (!opened) return;
    song.set('');
    void take(Promise.resolve(opened));
  },
});

/* ---------- 形式と、聴く音 ---------- */
const NOTE: Readonly<Record<Fmt, string>> = {
  pcm: '1 行は 46 ms 分の値です。値は 1 つずつ独立しているので、書き換えなら崩れは壊した所だけです。1 バイト抜けると、それより後ろの値の区切りがすべてずれます。',
  adpcm:
    '1 行が 1 ブロック（46 ms）です。前の値に差を足していくので、書き換えなら崩れは行の終わりまでです。1 バイト抜けると、それより後ろのブロックの位置がすべてずれます。',
  mp3: '1 行が 1 フレーム（26 ms）です。1 行分の音をまとめて記録するので、行ごと崩れます。後の行の音のデータを前の行の空きに入れるので、崩れる行は壊した所の少し下です。1 バイト抜けても次の行の目印から読み直せます。',
};
const which = new Choice<'hurt' | 'clean'>($('#auc-org'), () => show()),
  fmt = new Choice<Fmt>($('#auc-fmt'), () => show());
reserveHeight($('#auc-row'), Object.values(NOTE));
function show(): void {
  player.select(which.value === 'clean' ? 'clean' : fmt.value);
  dress();
}
/** 選んだ形式に、説明と図を合わせる。鳴らし直しはしない */
function dress(): void {
  setText('#auc-row', NOTE[fmt.value]);
  for (const [f, , btn] of strips) btn.setAttribute('aria-pressed', String(f === fmt.value));
  if (res) state = stateAt(res[fmt.value]);
  dirty = true;
}
show();
for (const [f, , btn] of strips)
  btn.addEventListener('click', () => {
    fmt.choose(f);
    show();
  });

/* ---------- 壊す ---------- */
/** 図の行と、行の中の位置に当たる時刻 */
const at = (row: number, f: number): number => T0 + (row + f) * PER_BLOCK;
const flips = (n: number, t: (i: number) => number): Hurt[] =>
  Array.from({ length: n }, (_, i) => ({ k: 'flip', t: t(i) }));
const EX: Readonly<Record<Example, () => Hurt[]>> = {
  one: () => flips(1, () => at(14, 0.4)),
  byte: () => [{ k: 'del', t: at(12, 0.55) }],
  lost: () => [{ k: 'gap', t: at(12, 0.3) }],
  line: () => flips(24, (i) => at(8 + i, 0.18 + i * 0.021)),
  dust: () => flips(30, (i) => at((i * 17) % ROWS, (i * 0.381) % 1)),
  head: () => [{ k: 'head', t: 0 }],
};
/** 開いたときに順に付ける傷。何か操作したら止める */
const DEMO = [at(6, 0.35), at(13, 0.7), at(20, 0.12), at(27, 0.5), at(33, 0.28)],
  DEMO_S = 0.9;
let demo = true,
  clock = 0;
function put(next: Hurt[]): void {
  demo = false;
  list = next;
  stale = true;
}
const ex = choice<Example | ''>('ex', (v) => put(v ? EX[v]() : []));
choice<Tool>('tool', (v) => {
  tool = v;
});
$('#auc-undo').addEventListener('click', () => {
  ex.choose('');
  put([]);
});

/** なぞって付けられる傷の数 */
const MOST = 240;
let finger = -1,
  last = -1;
function stroke(e: PointerEvent): void {
  if (!src) return;
  const b = cv.getBoundingClientRect(),
    p = spotAt(src[fmt.value], b.width, b.height, e.clientX - b.left, e.clientY - b.top);
  if (!p) return;
  if (p === 'head') {
    if (last >= 0 || list.some((q) => q.k === 'head')) return;
    ex.choose('');
    put([...list, { k: 'head', t: 0 }]);
    return;
  }
  if (p.cell === last || list.length >= MOST) return;
  last = p.cell;
  ex.choose('');
  put([...list, { k: tool, t: p.t }]);
}
cv.addEventListener('pointerdown', (e) => {
  /* なぞっている間に触れた 2 本目の指は数えない */
  if (e.button || finger >= 0) return;
  finger = e.pointerId;
  last = -1;
  cv.setPointerCapture(finger);
  stroke(e);
});
cv.addEventListener('pointermove', (e) => {
  if (e.pointerId !== finger) return;
  /* 計算で描画が遅れても線が途切れないよう、間の位置も拾う */
  const all = e.getCoalescedEvents?.() ?? [];
  for (const p of all.length ? all : [e]) stroke(p);
});
for (const k of ['pointerup', 'pointercancel'] as const)
  cv.addEventListener(k, (e) => {
    if (e.pointerId === finger) finger = -1;
  });

/* ---------- 計算と描画 ---------- */
const percent = (v: number): string =>
  v === 0 ? '0' : v < 0.1 ? '<0.1' : v < 9.95 ? v.toFixed(1) : String(Math.round(v));
function calc(s: Srcs): void {
  const run = (f: Fmt): Result => judge(s[f], hurtAll(s[f], list));
  res = { pcm: run('pcm'), adpcm: run('adpcm'), mp3: run('mp3') };
  for (const f of FMTS) setText(`#auc-p-${f}`, percent(ratio(res[f].spans, T0, T1) * 100));
  setText('#auc-hn', `${list.length} か所${list.length >= MOST ? '（上限）' : ''}`);
  player.set(s, res);
  dress();
}
frameLoop(
  (dt) => {
    if (!src) return;
    if (demo) {
      clock += dt;
      const n = RM.matches ? DEMO.length : Math.min(DEMO.length, Math.floor(clock / DEMO_S));
      if (n !== list.length) {
        list = flips(n, (i) => DEMO[i]);
        stale = true;
      }
      if (n === DEMO.length) demo = false;
    }
    if (stale) {
      stale = false;
      calc(src);
    }
    if (!res || !(dirty || deck.playing)) return;
    dirty = false;
    const now = player.now();
    drawMap(cv, ink, src[fmt.value], res[fmt.value], state, list, now);
    for (const [f, c] of strips) drawStrip(c, ink, res[f], src.pcm.clean, list, now);
  },
  { maxDt: 0.05 },
).start();
new ResizeObserver(() => {
  dirty = true;
}).observe(cv);
onThemeChange(() => {
  ink = inks();
  dirty = true;
});
