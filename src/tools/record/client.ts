/** レコードのページのエントリポイント: 入力 → 溝と再生 → 図・グラフ・再生の状態 */
import { bindAudioFile } from '@lib/audio-input/audio-file';
import { pixelRatio } from '@lib/gfx/canvas';
import { watchGLLoss } from '@lib/gfx/context-loss';
import { isUnsupportedGL } from '@lib/gfx/gl';
import { fixed } from '@lib/num/format';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { addRow, mark } from '@lib/ui/reset';
import { onThemeChange } from '@lib/ui/theme';
import { Toggle } from '@lib/ui/toggle';
import { EDGE, START } from './arm';
import { blend, Camera, distOf, HAND, LN, STOPS, type StopId, settle, stopAt, type ViewId, zoomText } from './camera';
import { Deck } from './deck';
import { FS, radiusAt, speedAt } from './disc';
import { GrooveView, spanOf } from './groove-gl';
import { Hand } from './hand';
import { drawLabel } from './label';
import { Library } from './library';
import { drawMarks, drawNames, type Flaw } from './marks';
import { OPEN, PAN_ITEMS, RPMS, SOURCES, TIP_ITEMS } from './menus';
import { PANS, type PanId, type PKey, POS, TIPS, type TipId, VOL } from './params';
import { Picker } from './picker';
import { PlayerView } from './player-gl';
import { showState } from './readout';
import { SlowView } from './slow-view';
import { isTrack, LONGEST, type Pcm, pcmOf, type SourceId } from './source';
import { type RpmId, Table } from './table';
import { drawWaves } from './waves';

initToolPage();

const stage = $('#rd-stage'),
  over = $<HTMLCanvasElement>('#rd-over'),
  plot = $<HTMLCanvasElement>('#rd-plot'),
  playerCv = $<HTMLCanvasElement>('#rd-player'),
  grooveCv = $<HTMLCanvasElement>('#rd-groove'),
  busy = $('#rd-busy'),
  sndMsg = $('#snd-msg'),
  fileMsg = $('#rd-fmsg');
const deck = new Deck(),
  table = new Table(deck),
  slow = new SlowView(deck.groove),
  cam = new Camera(),
  player = new PlayerView(playerCv),
  groove = new GrooveView(grooveCv);
let tip: TipId = 'cone',
  pan: PanId = 'st';

/* ---------- 盤 ---------- */
const NO_SOUND = '音を出せませんでした。';
const wake = (): void =>
  void deck.wake().then((ok) => {
    if (!ok) setText(sndMsg, NO_SOUND);
    else if (sndMsg.textContent === NO_SOUND) setText(sndMsg, '');
  });
let pressing = false,
  figure = false;
const showBusy = (): void => {
  busy.hidden = figure;
  $('#rd-press').hidden = !figure || !pressing;
};
const library = new Library({
  base: import.meta.env.BASE_URL,
  ready: ({ cut }) => {
    deck.cut(cut);
    setText(sndMsg, '');
    slow.hurry();
    dress();
  },
  busy: (on) => {
    pressing = on;
    showBusy();
  },
  fail: (why) => {
    setText(
      sndMsg,
      why === 'load'
        ? '曲を読み込めませんでした。通信を確認して、もう一度再生してください。'
        : 'この曲を溝に刻めませんでした。',
    );
    if (why === 'load') stop();
  },
});
/** 音のある所で、溝の図に出す説明 */
let say = PANS.st.say;
/** 盤のラベルと濃淡、溝の説明を今の盤に合わせる */
function dress(): void {
  const { title, by, mono } = library.title;
  player.press(drawLabel(title, by, mono), library.done ? deck.groove.cut : null);
  say = (mono && PANS[pan].mono) || PANS[pan].say;
}

/* ---------- 再生 ---------- */
const play = new Toggle($('#rd-play'), {
  onChange: (on) => {
    wake();
    if (on) start();
    else stop();
  },
});
function start(): void {
  play.set(true);
  table.turn(true);
  if (!table.playing) table.lower();
}
/** 止める。溝を見ている間は、針を下ろしたままにする */
function stop(): void {
  play.set(false);
  table.turn(false);
  if (cam.to <= HAND || !table.down) table.home();
}
$('#rd-arm').addEventListener('click', () => {
  wake();
  if (table.playing) table.raise();
  else table.lower();
});

/* ---------- 寄る・引く ---------- */
const stops = new Choice<StopId>($('#rd-to'), (v) => zoom(STOPS[v], true));
/** 手で動かしたので、操作の案内を消してよいか */
let touched = false,
  turned = false;
function zoom(u: number, fly = false): void {
  const was = cam.to,
    to = settle(u, was);
  cam.go(to, fly, fly && RM.matches);
  touched = true;
  /* 止めたまま全体へ戻るときは針を戻し、寄るときに針が盤の外にあれば下ろす */
  if (to <= HAND && was > HAND && !table.on) table.home();
  else if (to > HAND && !table.playing) table.lower();
  stops.set(stopAt(to) as StopId);
}
$('#rd-in').addEventListener('click', () => zoom(cam.to + 0.09));
$('#rd-out').addEventListener('click', () => zoom(cam.to - 0.09));
const view = new Choice<ViewId>($('#rd-view'), (v) => cam.view(v));
let paged = Number.NEGATIVE_INFINITY;
addEventListener(
  'scroll',
  () => {
    paged = performance.now();
  },
  { passive: true },
);
stage.addEventListener(
  'wheel',
  (e) => {
    /* 全体の表示では、縮小の向きのホイールと、ページを上へ戻している間のホイールをページのスクロールに使う */
    if (cam.to <= 0 && (e.deltaY > 0 || scrollY > 0 || performance.now() - paged < 500)) return;
    e.preventDefault();
    zoom(cam.to - Math.max(-120, Math.min(120, e.deltaY * (e.deltaMode === 1 ? 30 : 1))) * 0.0006);
  },
  { passive: false },
);

/* ---------- 図の上の操作 ---------- */
let pinched = 0;
const hand = new Hand(stage, {
  view: player,
  tip: () => table.scene.r,
  near: () => cam.u > HAND,
  grab: (what) => {
    touched = true;
    if (what === 'eye') return;
    wake();
    if (what === 'arm') table.raise();
    else table.push(0);
  },
  carry: (r) => {
    table.arm.r = r;
  },
  spin: (v) => table.push(v),
  turn: (dx, dy) => {
    turned = true;
    cam.turn(dx, dy);
    view.set('' as ViewId);
  },
  drop: (what) => {
    if (what === 'disc') table.motor(table.on ? 0.12 : 0.5);
    if (what !== 'arm') return;
    if (table.arm.r >= EDGE) {
      stop();
      return;
    }
    table.start = Math.min(START, table.arm.r);
    params.set('pos', Math.round(table.start * 10), { silent: true });
    table.lower();
    start();
  },
  pinch: (k, first) => {
    if (first) pinched = cam.to;
    else zoom(pinched + (Math.log(k) / LN) * 1.8);
  },
});

/* ---------- 入力 ---------- */
const src = new Picker<SourceId>($('#rd-src'), {
  name: '音',
  items: SOURCES,
  passing: 'file',
  onPick: (v, byHand) => {
    setText(fileMsg, '');
    if (!(byHand && play.on && v === library.id)) pick(v, byHand);
  },
});
const fileItem = $('#rd-src [data-v="file"]');
fileItem.hidden = true;
/** 盤を替える。鳴らしている間か begin が真なら、針を下ろす所からかけ直す */
function pick(id: SourceId, begin: boolean): void {
  const go = begin || play.on;
  library.pick(id);
  dress();
  if (go) wake();
  if ((go || table.playing) && (isTrack(id) || id === 'file') && cam.to <= HAND) table.lower(table.start);
  if (go) start();
}
let pcm: Pcm | null = null;
const opener = $(`#rd-src [data-v="${OPEN}"]`),
  fileIn = $<HTMLInputElement>('#rd-file');
for (const el of [opener, fileIn]) el.addEventListener('click', wake);
bindAudioFile({
  input: fileIn,
  button: opener,
  drop: $('.rd-page'),
  msg: fileMsg,
  max: LONGEST,
  context: () => new OfflineAudioContext(2, 1, FS),
  take: (b, n) => {
    pcm = pcmOf(b, n);
  },
  onLoad: () => {
    if (!pcm) return;
    wake();
    const name = (fileMsg.textContent ?? '').replace(/・[^・]*$/, '').replace(/\.[^.]+$/, ''),
      took = pcm;
    pcm = null;
    setText(fileMsg, '');
    void library.press(took, name).then(() => {
      if (library.id !== 'file' || !library.done) return;
      fileItem.hidden = false;
      setText(fileItem.querySelector('small') as HTMLElement, name);
      src.set('file');
      dress();
      if (cam.to <= HAND) table.lower(table.start);
      start();
    });
  },
});
new Picker<PanId>($('#rd-pan'), {
  name: '音を刻む壁',
  items: PAN_ITEMS,
  onPick: (v) => {
    pan = v;
    deck.shape({ sides: PANS[v].sides });
    dress();
  },
});
new Picker<TipId>($('#rd-tip'), {
  name: '針先',
  items: TIP_ITEMS,
  onPick: (v) => {
    tip = v;
    deck.shape({ tip: TIPS[v].along });
  },
});
new Picker<RpmId>($('#rd-rpm'), { name: '回転数', items: RPMS, onPick: (v) => table.speed(v) });
/** 盤の状態の切り替え。見出しの ↺ でも戻す */
for (const [id, set] of [
  [
    'scratch',
    (v: boolean) => {
      table.scene.scratch = v;
      deck.shape({ scratch: v });
    },
  ],
  [
    'dust',
    (v: boolean) => {
      table.scene.dust = v;
      deck.shape({ dust: v ? 0.85 : 0 });
      deck.set({ noise: v ? 1.6 : 1 });
    },
  ],
  ['warp', (v: boolean) => table.warped(v)],
  ['ecc', (v: boolean) => table.shifted(v)],
] as const) {
  const b = $(`#rd-${id}`),
    t = new Toggle(b, {
      key: `t:rd-${id}`,
      onChange: (v) => {
        set(v);
        slow.hurry();
        mark();
      },
    });
  if (t.on) set(true);
  addRow(b, { isMod: () => t.on, reset: () => b.click() });
}
const params = new ParamGroup<PKey>([POS, VOL], (v, k) => {
  deck.vol(v.vol);
  table.start = Math.min(START, v.pos / 10);
  if (k === 'pos' && (table.playing || table.arm.over)) table.lower(table.start);
});

/* ---------- 図の用意 ---------- */
const resize = (): void => {
  for (const v of [player, groove]) v.size(stage.clientWidth, stage.clientHeight, pixelRatio(2));
};
async function setup(v: PlayerView | GrooveView, cv: HTMLCanvasElement): Promise<void> {
  const w = watchGLLoss(cv, { msg: $('#rd-msg'), view: stage, busy }, { kept: () => false, stop: () => v.drop() });
  try {
    await v.init();
  } catch (e) {
    w.fail(
      e,
      isUnsupportedGL(e)
        ? 'このブラウザでは WebGL2 を使えないため、図を表示できません。音は再生できます。'
        : '図を準備できませんでした。ページを再読み込みしてください。',
    );
  }
}
void setup(player, playerCv).then(() => {
  figure = true;
  if (player.ready) showBusy();
  resize();
  dress();
  return setup(groove, grooveCv);
});

/* ---------- 時間を進める ---------- */
/** グラフと数値を直す間隔 [s] */
const WAVE_S = 0.05,
  STATE_S = 0.12;
let waveIn = 0,
  stateIn = 0,
  gap = 0;
function waves(): void {
  const down = table.down && !!deck.groove.cut,
    e = drawWaves(plot, deck.groove, down ? { t: slow.t, span: spanOf(distOf(cam.u)), rate: deck.rate } : null);
  if (e === null) {
    gap = 0;
    setText($('#rd-err'), '—');
    return;
  }
  gap += (e * 100 - gap) * (gap ? 0.12 : 1);
  setText($('#rd-err'), `${gap < 10 ? fixed(gap, 1) : Math.round(Math.min(200, gap))} %`);
}
function captions(a: number): void {
  const far = cam.u <= HAND,
    hint = $('#rd-hint');
  hint.hidden = !player.ready || (far ? touched : turned);
  setText(hint, far ? 'ドラッグで盤の回転と針の移動、ホイールかピンチで拡大' : 'ドラッグで視点を変更');
  $('#rd-say').hidden = a < 1;
  if (a >= 1) setText($('#rd-say'), deck.groove.quiet(slow.t) ? '音のない部分の溝' : say);
  $('#rd-slow').hidden = a < 1 || Math.abs(deck.rate) < 0.2;
  $('#rd-view').hidden = far;
  setText($('#rd-zoom'), zoomText(cam.u));
  $<HTMLButtonElement>('#rd-in').disabled = cam.to >= 1;
  $<HTMLButtonElement>('#rd-out').disabled = cam.to <= 0;
  setText($('#rd-arm'), table.playing ? '針を上げる' : '針を下ろす');
}
function draw(a: number): void {
  const dist = distOf(cam.u);
  grooveCv.style.opacity = a.toFixed(3);
  grooveCv.hidden = a <= 0;
  over.hidden = cam.u <= HAND || (a > 0 && a < 1);
  if (a < 1) player.draw(table.scene, dist, cam.look);
  if (a <= 0 && !over.hidden) drawNames(over, player);
  if (a <= 0) return;
  const { from } = slow,
    span = spanOf(dist);
  groove.draw(deck.groove, {
    t: slow.t,
    from: from && { t: from.t, k: from.k * from.k * (3 - 2 * from.k) },
    span,
    look: cam.look,
    side: TIPS[tip].across,
    up: table.down ? 0 : table.scene.lift * 17000 + 1,
  });
  if (a >= 1) drawMarks(over, groove, { down: table.down, span, flaws: from ? [] : flaws(span) });
}
/** 溝の図に見えている傷とほこり。多いときは針に近いものだけ */
function flaws(span: number): Flaw[] {
  const { t } = slow,
    v = speedAt(radiusAt(t));
  return deck.groove
    .flaws(t - (0.4 * span) / v, t + (0.9 * span) / v)
    .map(({ name, wall, t: at }) => ({ name, wall, z: (t - at) * v }))
    .sort((a, b) => Math.abs(a.z) - Math.abs(b.z))
    .slice(0, 2);
}
const loop = frameLoop(
  (dt) => {
    hand.tick();
    deck.step(dt);
    if (table.arm.dropping || cam.to > HAND) library.want();
    const event = table.step(dt, library.done);
    if (event === 'end') {
      play.set(false);
      if (cam.to > HAND) zoom(0, true);
    } else if (event === 'drop') slow.hurry();
    cam.step(dt, library.done && groove.ready);
    const a = blend(cam.u);
    if (a > 0) slow.step(dt, deck.now(), deck.rate, table.down);
    else slow.rest(deck.now());
    draw(a);
    waveIn -= dt;
    if (waveIn <= 0) {
      waveIn = WAVE_S;
      waves();
    }
    stateIn -= dt;
    if (stateIn > 0) return;
    stateIn = STATE_S;
    captions(a);
    showState(deck, table);
  },
  { maxDt: 0.05 },
);
new ResizeObserver(resize).observe(stage);
for (const f of [(g: () => void) => new ResizeObserver(g).observe(plot), onThemeChange])
  f(() => {
    waveIn = 0;
  });
loop.start();
