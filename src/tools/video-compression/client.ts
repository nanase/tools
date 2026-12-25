/** 動画の圧縮: 再生される映像と書くデータを並べて動かし、押したブロックの写し元と残差を開く */
import { initToolPage } from '@lib/page/tool-page';
import { Choice, choice } from '@lib/ui/choice';
import { $, $$, setText } from '@lib/ui/dom';
import { RM } from '@lib/ui/motion';
import { PickMenu } from '@lib/ui/pick-menu';
import { StepClock } from '@lib/ui/step-player';
import { store, stored, storeToggle } from '@lib/ui/store';
import { onThemeChange } from '@lib/ui/theme';
import { Toggle } from '@lib/ui/toggle';
import { FileError, loadFile, loadScene } from './clips';
import { type Coded, INTRA, MB_BITS, METHODS, type Method, newPic, type Pic, predictFrame, SKIP } from './codec';
import { bars, block, frame, open, putDiff, putPic, sheet, vectors } from './draw';
import { Engine } from './engine';
import { HOW, kb, type Mode, NAME, rawText, UNREAD } from './say';
import { COLS, H, MAX_SIZE, RAW, ROWS, SCENE0, SCENES, type SceneId, sceneOf, sizeOf, W } from './scenes';

initToolPage();
/** 1 コマを見せる時間と、最後のコマで止まる時間（秒）。実際の速さ（1 秒 15 コマ）では目で追えない */
const HOLD = 0.17,
  REST = 1.4,
  /** 書くデータの映像が切り替わる時間（秒） */
  FADE = 0.45;
const src = $<HTMLCanvasElement>('#vc-src'),
  res = $<HTMLCanvasElement>('#vc-res'),
  bar = $<HTMLCanvasElement>('#vc-bars'),
  box = $('#vc-blk'),
  busy = $('#vc-busy'),
  msg = $('#vc-fm');

/** いまの映像と、見ているコマ・選んだブロック（なければ −1） */
let pics: readonly Pic[] = [],
  scene: SceneId | 'file' = SCENE0,
  at = 0,
  picked = -1,
  mode: Mode = 'mc',
  wait = 0,
  /** 書くデータの映像の切り替わり（0 → 1） */
  fade = 1,
  faded = 0,
  /** 映像を読み込んでいる間と、読み込めなかった後。busy の文を残す */
  loading = false;

/* ---------- 1 コマ分の絵 ---------- */
const im = { cur: sheet(), prev: sheet(), pred: sheet(), diff: sheet() },
  /** 書くデータの映像と、切り替える前のその映像 */
  now = sheet(),
  old = sheet(),
  pred = newPic(W, H);
/** im に入っているコマ。まだなければ null。fresh でなければ、条件を替える前の絵 */
let shown: { coded: Coded; rec: Pic; n: number; of: number; mode: Mode; fresh: boolean } | null = null;
const outdate = (): void => {
  if (shown) shown.fresh = false;
};
/** 見ているコマの絵を用意する。まだ計算できていなければ、前の絵のままにする */
function prepare(): void {
  if (shown?.fresh && shown.n === at && shown.mode === mode) return;
  const t = engine.tracks[mode],
    coded = t.coded[at],
    rec = t.rec[at],
    prev = coded?.kind === 'P' ? t.rec[at - 1] : null;
  if (!coded || !rec || prev === undefined) return;
  predictFrame(coded, prev, rec, pred);
  putPic(im.cur, rec);
  if (prev) putPic(im.prev, prev);
  putPic(im.pred, pred);
  putDiff(im.diff, rec, pred);
  now.getContext('2d')?.drawImage(coded.kind === 'I' ? im.cur : im.diff, 0, 0);
  shown = { coded, rec, n: at, of: pics.length, mode, fresh: true };
  if (!loading) busy.textContent = '';
}

/* ---------- 描く ---------- */
function screens(): void {
  const w = src.clientWidth,
    h = src.clientHeight,
    a = open(src, w, h),
    b = open(res, w, h),
    s = w / W;
  if (!shown) return;
  const { coded: c, rec } = shown;
  for (const g of [a, b]) g.imageSmoothingQuality = 'high';
  a.drawImage(im.cur, 0, 0, w, h);
  b.drawImage(now, 0, 0, w, h);
  if (vec.on && c.kind === 'P' && shown.mode === 'mc') vectors(a, c, rec, s, w > 420 ? 40 : 28);
  if (fade < 1) {
    b.globalAlpha = 1 - fade;
    b.drawImage(old, 0, 0, w, h);
    b.globalAlpha = 1;
  }
  if (picked >= 0) for (const g of [a, b]) frame(g, picked, s);
  setText('#vc-n', `${shown.n + 1} / ${shown.of} コマ目`);
  setText('#vc-what', c.kind === 'I' ? 'I フレーム（このコマだけで圧縮）' : NAME[shown.mode]);
  setText('#vc-size', `${kb(c.bits / 8)} KB`);
}

/** 小数点以下の末尾の 0 を落とした画素数 */
const px = (v: number): string => String(Math.abs(v) / 4);
const toward = (v: number, minus: string, plus: string): string => (v ? `${v < 0 ? minus : plus}へ ${px(v)} 画素` : '');
function detail(): void {
  box.hidden = picked < 0;
  if (picked < 0 || !shown) return;
  const c = shown.coded,
    i = picked;
  block($<HTMLCanvasElement>('#vc-bc'), c, i, im);
  $('#vc-key').classList.toggle('vc-off', c.mode[i] === INTRA);
  const total = Math.max(1, c.bMv[i] + c.bRes[i]),
    shift = [toward(c.mv[i * 2], '左', '右'), toward(c.mv[i * 2 + 1], '上', '下')].filter(Boolean).join('、'),
    from = shift ? `前のコマで${shift}ずれた所` : '前のコマの同じ場所',
    rate = total * 1.5 < MB_BITS ? `1/${Math.round(MB_BITS / total)}` : `${Math.round((total / MB_BITS) * 100)} %`;
  setText(
    '#vc-say',
    c.mode[i] === INTRA
      ? `${c.kind === 'I' ? 'I フレームはほかのコマを使いません。' : 'このブロックに似た所は前のコマにありません。'}周りの画素から予測し、残差を足します。合わせて圧縮前の ${rate} です。`
      : c.mode[i] === SKIP
        ? `${from}を写すだけのスキップです。書くのは ${c.bMv[i]} ビットだけです。`
        : `${from}を写し、残差を足します。合わせて圧縮前の ${rate} です。`,
  );
}

/* ---------- 書き方ごとの量 ---------- */
const rows = new Map(METHODS.map((m) => [m, $(`#vc-sum [data-m="${m}"]`)])),
  bytes = (m: Method): number => engine.tracks[m].coded.reduce((s, c) => s + (c?.bits ?? 0), 0) / 8,
  ready = (m: Method): boolean => pics.length > 0 && engine.tracks[m].got === pics.length;
function totals(): void {
  const max = Math.max(1, ...METHODS.map(bytes));
  for (const [m, r] of rows) {
    const part = [0, 0, 0];
    for (const c of engine.tracks[m].coded) {
      if (!c) continue;
      if (c.kind === 'I') part[0] += c.bits / 8;
      else {
        part[1] += (c.bits - c.mvBits) / 8;
        part[2] += c.mvBits / 8;
      }
    }
    for (const [j, b] of $$('b', r).entries()) b.style.width = part[j] ? `max(2px, ${(part[j] / max) * 100}%)` : '0';
    setText($('output', r), ready(m) ? `${kb(bytes(m))} KB` : '計算中…');
    setText($('em', r), ready(m) ? `1/${Math.round((pics.length * RAW) / bytes(m))}` : '');
    r.toggleAttribute('data-on', m === mode);
  }
}

/* ---------- 場面ごとの一覧 ---------- */
const lines = $$<HTMLButtonElement>('#vc-tbl button');
/** 先に計算した表の値を出す。いまの映像の行だけは、計算が済んだら実際の値にする */
function list(): void {
  for (const r of lines) {
    const v = r.dataset.v as SceneId;
    r.setAttribute('aria-pressed', String(v === scene));
    for (const [i, e] of $$('.vc-bs>span', r).entries()) {
      const m = METHODS[i],
        n = v === scene && ready(m) ? bytes(m) : sizeOf(v, m, +step.value, +gop.value);
      $('i', e).style.width = `${Math.min(1, n / MAX_SIZE) * 76}%`;
      setText($('b', e), `${kb(n)} KB`);
    }
  }
}

/* ---------- 時計 ---------- */
let seen = true;
const clock = new StepClock({
  frame: (dt) => {
    wait += dt;
    if (!seen || !pics.length || wait < (at === pics.length - 1 ? REST : HOLD)) return;
    const n = (at + 1) % pics.length;
    if (!engine.tracks[mode].rec[n]) return;
    at = n;
    wait = 0;
    clock.dirty = true;
  },
  draw: (now) => {
    if (fade < 1) fade = Math.min(1, fade + Math.min(0.1, Math.max(0, now - faded) / 1000) / FADE);
    faded = now;
    clock.moving = fade < 1;
    prepare();
    screens();
    detail();
    bars(bar, engine.tracks[mode].coded, at);
    bar.setAttribute('aria-valuenow', String(at + 1));
    totals();
  },
});
const paint = (): void => clock.paint();
const engine: Engine = new Engine(() => {
  if (METHODS.some((m) => engine.tracks[m].got === pics.length)) list();
  paint();
});

const run = new Toggle($('#vc-run'), { onChange: (on) => clock.set(on) }),
  vec = new Toggle($('#vc-vec'), { onChange: paint });
storeToggle($('#vc-vec'));
/** 止めてから、n コマ目を見る */
function seek(n: number): void {
  run.set(false);
  clock.set(false);
  at = Math.max(0, Math.min(pics.length - 1, n));
  paint();
}
function pick(i: number): void {
  picked = i;
  seek(at);
}

/* ---------- 書き方と条件 ---------- */
function show(m: Mode): void {
  old.getContext('2d')?.drawImage(now, 0, 0);
  mode = m;
  fade = RM.matches || !shown ? 1 : 0;
  faded = performance.now();
  $<HTMLButtonElement>('#vc-vec').disabled = m === 'diff';
  $('#vc-lv').classList.toggle('vc-off', m === 'diff');
  setText('#vc-how', HOW[m]);
  prepare();
  paint();
}
new Choice<Mode>($('#vc-mode'), show);
function encode(): void {
  outdate();
  engine.run(pics, +step.value, +gop.value, mode);
  list();
  paint();
}
const step = choice('step', encode),
  gop = choice('gop', encode);

/* ---------- 映像 ---------- */
/** 場面を選ぶたびに進める。後から選んだ方を優先する */
let turn = 0,
  /** ファイルを選ぶか、場面を選ぶたびに進める。場面を選んだら、読んでいる途中のファイルはやめる */
  fileTurn = 0;
const menu = new PickMenu<SceneId>($('#vc-scene'), (v) => void choose(v));
/** 新しい映像を初めから見せる */
function begin(p: readonly Pic[], v: SceneId | 'file', name: string): void {
  pics = p;
  scene = v;
  at = RM.matches ? Math.min(5, p.length - 1) : 0;
  picked = -1;
  loading = false;
  /* ファイルを見ている間は、どの場面にも印を付けない */
  menu.set(v as SceneId);
  setText(menu.btn, `場面: ${name}`);
  setText('#vc-raw', rawText(p.length));
  bar.setAttribute('aria-valuemax', String(p.length));
  encode();
}
async function choose(v: SceneId): Promise<void> {
  const my = ++turn,
    { name } = sceneOf(v) ?? SCENES[0],
    before = menu.btn.textContent ?? '';
  fileTurn++;
  msg.className = 'msg';
  msg.textContent = msg.dataset.first ?? '';
  loading = true;
  menu.set(v);
  setText(menu.btn, `場面: ${name}`);
  busy.textContent = '映像を読み込み中…';
  try {
    const p = await loadScene(v);
    if (my !== turn) return;
    store('scene', v);
    begin(p, v, name);
  } catch {
    if (my !== turn) return;
    busy.textContent = UNREAD;
    if (!pics.length) return;
    menu.set(scene as SceneId);
    setText(menu.btn, before);
  }
}
const input = $<HTMLInputElement>('#vc-fi');
msg.dataset.first = msg.textContent ?? '';
$('#vc-fb').addEventListener('click', () => input.click());
input.addEventListener('change', async () => {
  const f = input.files?.[0];
  input.value = '';
  if (!f) return;
  const my = ++fileTurn;
  msg.className = 'msg';
  try {
    const p = await loadFile(f, (n) => {
      if (my === fileTurn) msg.textContent = `読み込み中…（${n} コマ）`;
      return my === fileTurn;
    });
    if (!p || my !== fileTurn) return;
    turn++;
    msg.textContent = `${f.name}（${p.length} コマ）`;
    begin(p, 'file', f.name);
  } catch (e) {
    if (my !== fileTurn) return;
    msg.className = 'msg er';
    msg.textContent = e instanceof FileError ? e.message : UNREAD;
  }
});

/* ---------- 操作 ---------- */
for (const cv of [src, res])
  cv.addEventListener('click', (e) => {
    const r = cv.getBoundingClientRect(),
      x = Math.min(COLS - 1, Math.floor(((e.clientX - r.left) / r.width) * COLS)),
      y = Math.min(ROWS - 1, Math.floor(((e.clientY - r.top) / r.height) * ROWS)),
      i = y * COLS + x;
    pick(i === picked ? -1 : i);
  });
const close = (): void => {
  picked = -1;
  paint();
};
const inside = (v: number, n: number): number => Math.max(0, Math.min(n - 1, v));
src.addEventListener('keydown', (e) => {
  const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (e.key === 'Escape') close();
  else if (!d) return;
  else if (picked < 0) pick(COLS * (ROWS >> 1) + (COLS >> 1));
  else pick(inside(Math.floor(picked / COLS) + d[1], ROWS) * COLS + inside((picked % COLS) + d[0], COLS));
  e.preventDefault();
});
$('#vc-x').addEventListener('click', close);
$('#vc-prev').addEventListener('click', () => seek((at || pics.length) - 1));
$('#vc-next').addEventListener('click', () => seek((at + 1) % Math.max(1, pics.length)));
let held = false;
const under = (e: PointerEvent): void => {
  const r = bar.getBoundingClientRect();
  seek(Math.floor(((e.clientX - r.left) / r.width) * pics.length));
};
bar.addEventListener('pointerdown', (e) => {
  held = true;
  bar.setPointerCapture(e.pointerId);
  under(e);
});
bar.addEventListener('pointermove', (e) => held && under(e));
for (const t of ['pointerup', 'pointercancel'] as const) bar.addEventListener(t, () => (held = false));
bar.addEventListener('keydown', (e) => {
  const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: pics.length - 1 }[e.key];
  if (to === undefined) return;
  e.preventDefault();
  seek(to);
});
for (const r of lines)
  r.addEventListener('click', () => {
    void choose(r.dataset.v as SceneId);
    if (src.getBoundingClientRect().bottom < 80)
      src.scrollIntoView({ block: 'center', behavior: RM.matches ? 'auto' : 'smooth' });
  });

/* ---------- 始める ---------- */
onThemeChange(paint);
const size = new ResizeObserver(paint);
for (const cv of [src, bar]) size.observe(cv);
new IntersectionObserver((e) => (seen = e[e.length - 1].isIntersecting)).observe($('#vc-scr'));
if (RM.matches) run.set(false);
else clock.set(true);
void choose(sceneOf(stored('scene'))?.v ?? SCENE0);
