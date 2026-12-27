/**
 * DFT と DCT のページのエントリポイント。写真全体を 2 次元の DFT と DCT にかけ、波の細かさで 6 つの層に分けて重ねる。
 * 計算は core.ts（頼み方は engine.ts）、絵は draw.ts、画像の読み込みは photos.ts にある
 */
import { bindFileInput, loadImageElement } from '@lib/imgfmt/file';
import { clamp } from '@lib/num/clamp';
import { initToolPage } from '@lib/page/tool-page';
import { widthQuery } from '@lib/ui/breakpoints';
import { Choice } from '@lib/ui/choice';
import { $, $$, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { initFullscreen } from '@lib/ui/fullscreen';
import { RM } from '@lib/ui/motion';
import { Bare } from './bare';
import { drawChart, drawPhoto, HELD, type Mark, put, type Sheets, sheet } from './draw';
import { Engine } from './engine';
import { mountHow } from './how';
import { EDGE, type Hand, LAYERS, type Mode, type Reply, type Side, TILE } from './msg';
import { loadPhoto, OWN, PHOTO0, square } from './photos';
import { carry, cycles, type Spot, spotAt } from './wave';

initToolPage();

/** 写真の一辺の画素。狭い画面では半分にして、計算を 4 分の 1 にする */
const N = widthQuery('--min-720').matches ? 1024 : 512;
/** 波の細かさの上限（右下の角） */
const FINEST = N * Math.SQRT1_2;

const photo = $<HTMLCanvasElement>('#dct-photo'),
  spec = $<HTMLCanvasElement>('#dct-spec'),
  why = $<HTMLButtonElement>('#dct-why'),
  stage = $('#dct-stage'),
  setup = $('#dct-set'),
  fileMsg = $('#dct-file-msg'),
  layers = $$<HTMLButtonElement>('#dct-layers button'),
  spotBtn = $<HTMLButtonElement>('#dct-spot'),
  bareWave = $<HTMLButtonElement>('#dct-bar-wave'),
  bareSolo = $<HTMLButtonElement>('#dct-bar-solo');
const thumb = (l: number): HTMLCanvasElement => $<HTMLCanvasElement>('canvas', layers[l]);

const sides: Sheets[] = [0, 1].map(() => ({
  pic: sheet(N),
  dim: sheet(1),
  lit: sheet(1),
  red: sheet(1),
  tile: Array<null>(LAYERS).fill(null),
  made: null,
  ready: false,
}));

/* ---------- 選んでいる波 ---------- */
let kind: Side = 0,
  mode: Mode = 'layers',
  hand: Hand = 'in',
  ring = 24,
  trail: Mark[] = [],
  /** 縞を重ねる点。初めは斜めのゆるやかな波 */
  spot: Spot = { u: 9, v: 5 };
/** 層ごとの行き先（0 か 1）と、今の重み */
const on = Array<number>(LAYERS).fill(0),
  w = Array<number>(LAYERS).fill(0);

/* ---------- 計算の頼み ---------- */
let song = 0,
  /** 今の写真。頼み先を替えたときに渡し直す */
  source: HTMLCanvasElement | null = null,
  photoId: string = PHOTO0,
  /** 反対側の端とつながる写真か。計算が届くまでは分からない */
  joined: boolean | null = null,
  /** 選んだ波が変わり、絵を作り直していない */
  stale = false,
  drag = false,
  /** 画像を渡し、新しい変換結果を待っている。届くまで前の写真と変換結果を残す */
  coming = false;

const engine = new Engine({
  spawn: () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }),
  local: () => import('./core'),
  onReply: receive,
  onSwitch: handOver,
  onDead: () => {
    settle();
    readOut();
    setText('#dct-state', '計算できませんでした。');
  },
});

function receive(m: Reply): void {
  if (m.t === 'fail' || m.no !== song) return;
  const s = sides[m.kind];
  if (coming && m.t === 'chart') swap();
  if (m.t === 'made') {
    s.made = m;
    put(s.pic, m.n, m.px);
    label();
  } else if (m.t === 'chart') {
    put(s.dim, m.n, m.dim);
    put(s.lit, m.n, m.lit);
    if (m.red) put(s.red, m.n, m.red);
    s.ready = true;
    joined = m.joined;
    note();
  } else {
    const c = sheet(TILE);
    put(c, TILE, m.px);
    s.tile[m.l] = c;
    if (m.kind === kind) face(m.l);
  }
  loop.start();
  behind();
}
/** 写真と変換結果を、新しい画像のものへ同時に入れ替える */
function swap(): void {
  coming = false;
  setText('#dct-state', '');
  for (const s of sides) {
    s.made = null;
    s.ready = false;
    /* 前の写真を消し、計算を待たずに元の画像を出す。すべての層を重ねた絵と同じになる */
    s.pic.width = N;
    s.pic.height = N;
    if (intro < 0 && source) s.pic.getContext('2d')?.drawImage(source, 0, 0);
  }
}
/** 写真となぞった範囲を渡し、計算を初めから頼む */
function handOver(): void {
  const x = source?.getContext('2d', { willReadFrequently: true });
  if (!x || engine.dead) return;
  const rgba = x.getImageData(0, 0, N, N).data as Uint8ClampedArray<ArrayBuffer>;
  song++;
  coming = true;
  for (const s of sides) s.tile.fill(null);
  engine.ask({ t: 'load', no: song, n: N, rgba, first: kind }, [rgba.buffer]);
  for (const [x0, y0, r, from] of trail) engine.ask({ t: 'dabs', kind: from, at: [[x0, y0]], r });
  stale = true;
  loop.start();
}
/** 頼んだ絵が戻るまで次を頼まない。その間に変わった分は、戻ってからまとめて頼む */
function order(): void {
  if (!stale || engine.waiting || !source) return;
  engine.order({ t: 'want', no: song, kind, mode, ring, w: [...w], draft: drag });
  stale = false;
}

/** 層の見本を、今の変換のものに替える */
function face(l: number): void {
  const c = sides[kind].tile[l];
  if (c) thumb(l).getContext('2d')?.drawImage(c, 0, 0);
}
/** 写真の左下のメッセージ */
function label(): void {
  const m = sides[kind].made;
  if (!m) return;
  const blank = mode === 'pen' && !trail.length;
  const t = blank
    ? '使う波がまだありません。'
    : m.same
      ? '元の写真と同じ'
      : m.gain > 1
        ? `明暗を ${m.gain} 倍に強調`
        : m.miss === null
          ? ''
          : `元の写真との差 ${m.miss.toFixed(1)} %`;
  setText('#dct-state', t);
}
/** 図の下の説明。写真を並べて見ているとき・縞を重ねているとき・まだなぞっていないときに出す */
function note(): void {
  setText('#dct-edge', kind ? 'DCT は裏返した写真が並ぶとみなす' : 'DFT は同じ写真が並ぶとみなす');
  const empty = mode === 'pen' && !trail.length;
  setText('#dct-note', empty ? '変換結果をなぞると、なぞった範囲の波で写真を描く' : aim ? noteEdge() : noteHand());
}
function noteEdge(): string {
  if (joined === null) return '';
  if (photoId === 'stripe')
    return kind ? '縞が境目で折れ曲がるので多くの波が必要' : '縞が境目でつながるので少ない波で表せる';
  if (kind) return '境目に明るさの段差がなく、段差を表すための波も必要ない';
  return joined
    ? '境目がほぼつながり、段差を表すための波は少ない'
    : '写真の赤は境目の明るさの段差、変換結果の赤は段差を表すのに必要な波';
}
function noteHand(): string {
  if (hand !== 'spot') return '';
  return kind ? '変換結果の別の点を選ぶと模様も変わる' : '変換結果の別の点を選ぶと縞も変わる。小さい丸は同じ縞になる点';
}

/* ---------- 動き ---------- */
/** 写真の外側へ引く進みと、行き先 */
let zoom = 0,
  aim = 0,
  /** DFT から DCT への切り替わりの進み */
  turn = 0,
  /** 光らせる層と、残りの秒数 */
  mark = -1,
  glow = 0;
/** 開いた直後に層を重ねていく動きの秒数（−1 で動きなし）と、重ねた層の数 */
let intro = -1,
  sent = 0;
/** 重ね始めるまでと、次の層までの秒数 */
const LEAD = 0.4,
  STEP = 0.8;
/** 輪のつまみの向き。1 度触るまでの秒数を idle で数える */
let grip = Math.PI / 4,
  tried = false,
  idle = 0;
/** 輪をつかんで使っている */
const ringed = (): boolean => hand === 'in' || hand === 'out';
/** 触っていない間だけ、つまみのある輪を小さく揺らす。2 秒揺れて 4 秒休み、3 回で終える */
const swaying = (): boolean => !tried && !RM.matches && idle < 18 && ringed() && !bare.on;
function sway(): number {
  const t = idle % 6;
  return swaying() && t < 2 ? 18 * Math.sin(Math.PI * t) * Math.sin((Math.PI * t) / 2) : 0;
}
const smooth = (v: number): number => v * v * (3 - 2 * v);
const slide = (v: number, to: number, dt: number): number =>
  RM.matches ? to : to > v ? Math.min(to, v + dt) : Math.max(to, v - dt);

function draw(): void {
  const knob =
    mode === 'layers'
      ? intro < 0 && ringed()
        ? { r: EDGE[HELD] + sway(), angle: grip }
        : null
      : mode === 'pen'
        ? null
        : { r: ring, angle: grip };
  const v = {
    n: N,
    kind,
    mode,
    w,
    ring,
    zoom: smooth(zoom),
    turn: smooth(turn),
    trail,
    mark,
    glow,
    knob,
    spot: hand === 'spot' && intro < 0 && source ? spot : null,
    /* 図だけの表示では、操作を出している間だけ付ける */
    pin: !bare.on || bare.awake,
    bare: bare.on,
  };
  drawPhoto(photo, sides, v);
  drawChart(spec, sides, v);
}
const loop = frameLoop(
  (dt) => {
    engine.tick(dt);
    if (intro >= 0) stackUp(dt);
    for (let l = 0; l < LAYERS; l++) {
      if (w[l] === on[l]) continue;
      w[l] = slide(w[l], on[l], dt / (on[l] ? 0.3 : 0.25));
      if (mode === 'layers') stale = true;
    }
    zoom = slide(zoom, aim, dt / 0.7);
    /* 絵ができる前に切り替えると黒く見えるので、待つ */
    if (sides[kind].made) turn = slide(turn, kind, dt / 0.55);
    if (glow > 0) glow -= dt;
    if (intro < 0) idle += dt;
    const ask = aim === 0 && kind === 0 && joined === false && mode === 'layers' && !on.includes(0) && intro < 0;
    /* 出さない間も場所を空けておき、ほかのボタンを動かさない */
    if (why.inert === ask) why.inert = !ask;
    order();
    draw();
    /* 変わるものがなければ止める。次に何かが変わる所で loop.start() を呼ぶ */
    return (
      engine.waiting ||
      stale ||
      intro >= 0 ||
      zoom !== aim ||
      turn !== kind ||
      glow > 0 ||
      swaying() ||
      w.some((v, l) => v !== on[l])
    );
  },
  { maxDt: 0.05 },
);
/** 層を 1 つずつ重ねる。見本の計算が間に合わないときは待つ */
function stackUp(dt: number): void {
  if (sides[kind].tile[sent] || intro < LEAD) intro += dt;
  while (sent < LAYERS && sides[kind].tile[sent] && (RM.matches || intro >= LEAD + sent * STEP)) {
    add(sent);
    sent++;
  }
  if (sent < LAYERS) return;
  intro = -1;
  readOut();
}

/**
 * 裏のタブではコマが進まないので、重ねる動きを省いて出来上がりだけを描いておく。動きは表に出たときに見せる
 */
let unseen = false,
  timer = 0;
function behind(): void {
  if (!document.hidden) return;
  if (intro >= 0) {
    unseen = true;
    settle();
  }
  /* 裏では計算が遅いので、1 枚目はいちばんゆるやかな層だけで描く */
  const rough = !sides[kind].made;
  for (let l = 0; l < LAYERS; l++) {
    const v = rough && l ? 0 : on[l];
    if (w[l] === v) continue;
    w[l] = v;
    stale = true;
  }
  zoom = aim;
  if (sides[kind].made) turn = kind;
  order();
  draw();
}
function watch(): void {
  clearInterval(timer);
  if (document.hidden)
    timer = window.setInterval(() => {
      if (stale) behind();
    }, 300);
  else {
    if (unseen && mode === 'layers' && !aim) replay();
    unseen = false;
    loop.start();
  }
}
document.addEventListener('visibilitychange', watch);

/* ---------- 層 ---------- */
/** 変換結果で、その層の範囲を光らせる */
function point(l: number): void {
  mark = l;
  glow = 0.9;
  loop.start();
}
function add(l: number): void {
  on[l] = 1;
  press();
  point(l);
}
/** 層のうち、使っている割合（0〜1）。輪が層の途中を通るときは半端になる */
function used(l: number): number {
  if (mode === 'layers') return on[l];
  if (mode === 'pen') return 0;
  /* 境目のすぐ近くは、境目ちょうどとみなす */
  const r = EDGE.find((e) => Math.abs(e - ring) <= 0.5) ?? ring,
    lo = l ? EDGE[l - 1] : 0,
    q = clamp((r - lo) / ((EDGE[l] ?? FINEST) - lo), 0, 1);
  return mode === 'in' ? q : 1 - q;
}
function press(): void {
  for (const [l, b] of layers.entries()) {
    const q = used(l);
    b.setAttribute('aria-pressed', q === 1 ? 'true' : q > 0 ? 'mixed' : 'false');
    thumb(l).style.opacity = q > 0 && q < 1 ? (0.28 + 0.6 * q).toFixed(2) : '';
  }
}
/** 重ねていく動きを終え、すべての層を重ねる */
function settle(): void {
  if (intro < 0) return;
  intro = -1;
  on.fill(1);
  press();
  readOut();
}
function use(m: Mode): void {
  settle();
  mode = m;
  use$.set(m);
  stale = true;
  press();
  readOut();
  loop.start();
}
/** 選んだ層で写真を描く。輪をつかめば輪の内側に替わるように、「輪の外側」と「なぞった範囲」はやめる */
function byLayers(): void {
  mode = 'layers';
  if (hand === 'out' || hand === 'pen') setHand('in');
  use$.set('layers');
  note();
}
/** すべての層を重ねた状態に戻す */
function whole(): void {
  byLayers();
  intro = -1;
  on.fill(1);
  w.fill(1);
  stale = true;
  press();
  readOut();
  loop.start();
}
/** 層を初めから順に重ねる */
function replay(): void {
  if (engine.dead) return;
  byLayers();
  on.fill(0);
  w.fill(0);
  intro = 0;
  sent = 0;
  stale = true;
  press();
  readOut();
  loop.start();
}
for (const [l, b] of layers.entries()) {
  b.addEventListener('pointerenter', (e) => {
    if (e.pointerType === 'mouse' && intro < 0) point(l);
  });
  b.addEventListener('click', () => {
    /* 操作の案内は、1 度押したら消す */
    $('#dct-tip').hidden = true;
    if (mode === 'layers') settle();
    else {
      /* 輪で丸ごと使っていた層から始める */
      for (const [i, q] of layers.map((_, j) => Math.floor(used(j))).entries()) {
        on[i] = q;
        w[i] = q;
      }
      byLayers();
      use('layers');
    }
    if (on[l]) {
      on[l] = 0;
      press();
      point(l);
    } else add(l);
  });
}

/* ---------- 変換結果をつかむ・なぞる ---------- */
let last: readonly [x: number, y: number] | null = null;
/** 読み上げる輪の大きさ */
function readOut(): void {
  const shown = hand === 'spot' && intro < 0 && !!source && !engine.dead;
  if (!shown) setText('#dct-wave', '');
  if (hand === 'spot') {
    const c = cycles(kind, spot),
      t = c < 10 ? Number(c.toFixed(1)) : Math.round(c);
    /* DCT の格子模様は縞として数えられないので、同じ細かさの縞の本数で言う。狭い画面では幅のない空白で折り返す */
    const grid = kind && spot.u && spot.v;
    if (shown)
      setText('#dct-wave', grid ? `縞\u00a0${t}\u00a0本と\u200b同じ細かさ` : `写真の幅あたり 縞\u00a0${t}\u00a0本`);
    spec.ariaValueNow = String(t);
    spec.ariaValueText = grid ? `写真の幅あたり縞 ${t} 本と同じ細かさの格子` : `写真の幅あたり縞 ${t} 本の波`;
    return;
  }
  const r = Math.round(mode === 'layers' ? EDGE[HELD] : ring);
  spec.ariaValueNow = String(r);
  spec.ariaValueText = `写真の幅あたり縞 ${r} 本の波${hand === 'out' ? 'より細かい波' : 'まで'}`;
}
function aimAt(s: Spot): void {
  if (s.u === spot.u && s.v === spot.v) return;
  spot = s;
  readOut();
  loop.start();
}
function pointAt(e: PointerEvent): void {
  const box = spec.getBoundingClientRect();
  aimAt(spotAt(kind, N, (e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height));
}
function setRing(r: number): void {
  if (hand !== 'in' && hand !== 'out') return;
  tried = true;
  ring = clamp(r, 1.5, FINEST);
  use(hand);
}
function trace(e: PointerEvent): void {
  const box = spec.getBoundingClientRect(),
    per = (kind ? N / 2 : N) / box.width,
    mid = kind ? 0 : box.width / 2,
    /* DCT の絵の外へはみ出しても、反対の向きには折り返さない */
    least = kind ? 0 : -Infinity,
    x = Math.max(least, (e.clientX - box.left - mid) * per),
    y = Math.max(least, (e.clientY - box.top - mid) * per);
  if (hand !== 'pen') {
    grip = Math.atan2(y, x);
    setRing(Math.hypot(x, y));
    return;
  }
  tried = true;
  /* 前の点との間を、丸が途切れない間隔で埋める */
  const r = Math.max(7, 5 * per),
    [px, py] = last ?? [x, y],
    steps = Math.max(1, Math.ceil(Math.hypot(x - px, y - py) / (r * 0.7))),
    at: [number, number][] = [];
  for (let q = 1; q <= steps; q++) at.push([px + ((x - px) * q) / steps, py + ((y - py) * q) / steps]);
  for (const [a, b] of at) trail.push([a, b, r, kind]);
  engine.ask({ t: 'dabs', kind, at, r });
  last = [x, y];
  use('pen');
  note();
}
spec.addEventListener('pointerdown', (e) => {
  if (e.button || (bare.on && hand !== 'spot')) return;
  spec.setPointerCapture(e.pointerId);
  if (hand === 'spot') {
    pointAt(e);
    return;
  }
  drag = true;
  last = null;
  stage.classList.add('dct-drag');
  trace(e);
});
spec.addEventListener('pointermove', (e) => {
  /* マウスは置くだけ、指は押さえてなぞる */
  if (hand === 'spot') {
    if (e.pointerType === 'mouse' || e.buttons) pointAt(e);
  } else if (drag) trace(e);
});
function lift(): void {
  if (!drag) return;
  drag = false;
  /* 粗い絵を、細かい絵に描き直す */
  stale = true;
  stage.classList.remove('dct-drag');
  loop.start();
}
spec.addEventListener('pointerup', lift);
spec.addEventListener('pointercancel', lift);
spec.addEventListener('lostpointercapture', lift);
spec.addEventListener('keydown', (e) => {
  const d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key];
  if (!d || hand === 'pen' || e.altKey || e.ctrlKey || e.metaKey) return;
  if (hand === 'spot') {
    e.preventDefault();
    const s = d * (e.shiftKey ? 10 : 1),
      flat = e.key === 'ArrowRight' || e.key === 'ArrowLeft',
      [lo, hi] = kind ? [0, N - 1] : [-N / 2, N / 2 - 1];
    aimAt({ u: clamp(spot.u + (flat ? s : 0), lo, hi), v: clamp(spot.v - (flat ? 0 : s), lo, hi) });
    return;
  }
  if (bare.on) return;
  e.preventDefault();
  setRing((mode === 'layers' ? EDGE[HELD] : ring) * 1.12 ** d);
});

/* ---------- ボタン ---------- */
const view = new Choice<'in' | 'out'>($('#dct-view'), (v) => look(v === 'out'));
/** 写真の外側を見せる・戻す */
function look(out: boolean): void {
  settle();
  aim = out ? 1 : 0;
  view.set(out ? 'out' : 'in');
  stage.classList.toggle('dct-out', out);
  note();
  loop.start();
}
photo.addEventListener('click', () => {
  if (!bare.on) look(!aim);
});
/** スマートフォンでは写真が画面の上に隠れているので、写真と結果の両方が見える所へ戻す */
function bringUp(): void {
  if (photo.getBoundingClientRect().top < 0)
    stage.scrollIntoView({ block: 'start', behavior: RM.matches ? 'auto' : 'smooth' });
}
why.addEventListener('click', () => {
  look(true);
  bringUp();
});
new Choice<'0' | '1'>($('#dct-kind'), (v) => {
  kind = v === '1' ? 1 : 0;
  spot = carry(kind, N, spot);
  readOut();
  for (let l = 0; l < LAYERS; l++) face(l);
  stale = true;
  note();
  label();
  loop.start();
});
const RING_LABEL = spec.ariaLabel;
function setHand(v: Hand): void {
  hand = v;
  stage.classList.toggle('dct-pen', v === 'pen' || v === 'spot');
  for (const b of [spotBtn, bareWave]) b.setAttribute('aria-pressed', String(v === 'spot'));
  spec.ariaLabel = v === 'spot' ? '縞の細かさ' : RING_LABEL;
  spec.ariaValueMin = v === 'spot' ? '0' : '2';
  trail = [];
  engine.ask({ t: 'wipe' });
  ring = 24;
  note();
}
const use$ = new Choice<Mode>($('#dct-hand'), (v) => {
  setHand(v === 'layers' ? 'in' : v);
  if (v === 'layers') whole();
  else use(v);
  note();
});
/** 選んだ点の縞を出す・消す。写真はすべての層を重ねたまま、縞だけを重ねる */
function flip(): void {
  const v = hand === 'spot' ? 'in' : 'spot';
  setHand(v);
  if (v === 'spot') solo(false);
  whole();
}
spotBtn.addEventListener('click', () => {
  flip();
  if (hand === 'spot') bringUp();
});
$('#dct-again').addEventListener('click', () => {
  look(false);
  replay();
});
const fs = initFullscreen({
  root: stage,
  btn: $<HTMLButtonElement>('#dct-fs'),
  move: () => [[$('#dct-kind'), $('#dct-tools')]],
  change: (open) => {
    if (open || !bare.on) return;
    /* Esc で閉じたときは、開くボタンが隠れている間にフォーカスが移される */
    bare.leave();
    $('#dct-only').focus({ preventScroll: true });
  },
});
/** 図だけの表示。操作は bar に出し、しばらく触らなければ消える */
const bare = new Bare(
  stage,
  (at) => $('#dct-bar').contains(at) || (hand === 'spot' && at === spec),
  () => loop.start(),
);
let fromPage = false;
$('#dct-only').addEventListener('click', () => {
  settle();
  fromPage = !fs.on();
  fs.open();
  if (hand === 'spot') solo(false);
  $('#dct-bar').prepend($('#dct-kind'));
  bare.enter();
  $('#dct-bar-end').focus({ preventScroll: true });
});
$('#dct-bar-end').addEventListener('click', () => {
  if (fromPage) fs.close();
  else {
    $('#dct-tools').append($('#dct-kind'));
    bare.leave();
  }
  $('#dct-only').focus({ preventScroll: true });
});
/** 変換結果だけを大きく出す。写真に縞を重ねる間は使わない */
function solo(on: boolean): void {
  stage.classList.toggle('dct-solo', on);
  bareSolo.setAttribute('aria-pressed', String(on));
}
bareSolo.addEventListener('click', () => {
  const on = !stage.classList.contains('dct-solo');
  if (on && hand === 'spot') flip();
  solo(on);
});
bareWave.addEventListener('click', flip);
new ResizeObserver(() => loop.start()).observe(stage);

/* ---------- 画像 ---------- */
const EMPTY = fileMsg.textContent ?? '';
let own: { name: string; pic: HTMLCanvasElement } | null = null,
  /** 画像を選ぶたびに進める。後から届いた前の画像は使わない */
  pick = 0;
function tell(text: string, bad = false): void {
  fileMsg.classList.toggle('er', bad);
  setText(fileMsg, text);
}
function show(id: string, pic: HTMLCanvasElement): void {
  const first = !source;
  source = pic;
  photoId = id;
  trail = [];
  handOver();
  /* 層を順に重ねる動きは、開いた直後だけ見せる */
  if (first) replay();
  else whole();
  behind();
}
async function choose(v: string): Promise<void> {
  const mine = ++pick;
  tell(own?.name ?? EMPTY);
  if (v === OWN) {
    if (own) {
      show(OWN, own.pic);
      return;
    }
    /* 手元の画像は保存しないので、開き直したときは初めの見本に戻す */
    photo$.choose(PHOTO0);
  }
  const id = v === OWN ? PHOTO0 : v,
    pic = await loadPhoto(id, N).catch(() => null);
  if (mine !== pick) return;
  if (pic) {
    show(id, pic);
    return;
  }
  /* 選び直せるように、選択を今の写真へ戻す */
  photo$.set(photoId);
  tell('写真を読み込めませんでした。', true);
  if (!source) setText('#dct-state', '写真を読み込めませんでした。');
}
bindFileInput($('#dct-file-btn'), $<HTMLInputElement>('#dct-file'), [stage, setup], async (f) => {
  const mine = ++pick;
  try {
    const pic = square(await loadImageElement(f), N);
    if (mine !== pick) return;
    own = { name: f.name, pic };
    setup.classList.add('dct-has-own');
    photo$.set(OWN);
    tell(f.name);
    show(OWN, pic);
  } catch {
    if (mine === pick) tell(`${f.name} を画像として読み込めませんでした。`, true);
  }
});
const photo$ = new Choice<string>($('#p-photo'), (v) => void choose(v));
watch();
void choose(photo$.value);
spec.ariaValueMax = String(Math.round(FINEST));
readOut();
mountHow($('#dct-how'));
