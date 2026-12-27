/**
 * ドップラー効果のページの初期化。設定・動き（motion.ts）・音（audio.ts）・立体図・聞こえた音の記録・計算結果をつなぐ。
 * 音は AudioWorklet（worklet.ts）が音源と聞き手の位置から作り、図と数値は kin.ts の式で描く
 */
import { onPick, pickAct } from '@lib/audio/gesture';
import { pixelRatio } from '@lib/gfx/canvas';
import { watchGLLoss } from '@lib/gfx/context-loss';
import { nowS } from '@lib/num/clock';
import { initToolPage } from '@lib/page/tool-page';
import { widthQuery } from '@lib/ui/breakpoints';
import { Choice } from '@lib/ui/choice';
import { asleep } from '@lib/ui/device';
import { $, $$, setHtml, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { DopplerAudio } from './audio';
import { Camera } from './camera';
import { describe, type Heard, hear, topFreq } from './heard';
import { type Emission, emissions, machAngle, vec } from './kin';
import { arrange, type Place, viewHalf } from './layout';
import { Motion } from './motion';
import { heardX, Overlay } from './overlay';
import { INK2, pitchCss, pitchRGB } from './palette';
import { DIST, LSPEED, type MoreKey, RH, SPEED, type SrcKey, TEMP, TONE, VOL } from './params';
import { bindPointer } from './pointer';
import { HeardRecord } from './record';
import { RoadGL } from './road-gl';
import { type SourceId, sourceOf } from './sources';
import { EAR, level, num, propSet, refFreq, type Settings, speedOfSound, tones } from './state';
import { Viewer, type ViewKey } from './viewer';

initToolPage();

/* ---------- 状態 ---------- */
const S: Settings = {
  src: 'siren',
  v: SPEED.v / 3.6,
  u: 0,
  dist: DIST.v,
  tone: TONE.v,
  temp: TEMP.v,
  rh: RH.v,
  absorb: true,
  ground: true,
};
const audio = new DopplerAudio();
let playing = false,
  /** 図の時計と AudioContext の時計の差 [s] */
  ahead = 0,
  /** 鳴り始めた時刻 [s]。サイレンのピーとポーの順を音とそろえる */
  since = 0;
const motion = new Motion(
  nowS,
  () => S,
  (k) => {
    if (playing) audio.pos({ ...k, t: k.t - ahead });
  },
  S.dist,
);

/* ---------- 音 ---------- */
const playBtn = $('#playBtn'),
  sndMsg = $('#snd-msg');
function setPlay(on: boolean): void {
  playing = on;
  playBtn.setAttribute('aria-pressed', String(on));
}
function stop(): void {
  audio.stop();
  setPlay(false);
}
/** 音源を鳴らし始め、今の動きを送る */
function start(): void {
  since = nowS();
  ahead = since - audio.now;
  audio.start(S.src, propSet(S), S.tone);
  motion.sync();
}
async function play(): Promise<void> {
  setText(sndMsg, '');
  if (!(await audio.ready())) {
    setText(sndMsg, 'この環境では音を鳴らせません。');
    return;
  }
  if (playing) return;
  setPlay(true);
  start();
}
playBtn.addEventListener('click', () => {
  if (playing) stop();
  else void play();
});
document.addEventListener('visibilitychange', () => {
  if (asleep() && playing) stop();
});

/* ---------- 入力 ---------- */
/* 図の下の速さの例。設定の行と同じ値を指す */
const speedBtns = $$<HTMLButtonElement>('#dop-speeds [data-v]');
function markSpeed(): void {
  for (const b of speedBtns) b.setAttribute('aria-pressed', String(Math.abs(Number(b.dataset.v) - S.v * 3.6) < 0.5));
}
const srcPg = new ParamGroup<SrcKey>([SPEED, DIST], (p, k) => {
  S.v = p.v / 3.6;
  S.dist = p.d;
  if (k !== 'v') motion.ly = Math.sign(motion.ly) * S.dist;
  else motion.forget();
  motion.restart();
  markSpeed();
});
new ParamGroup<MoreKey>([LSPEED, TONE, TEMP, RH], (p, k) => {
  if (S.u !== p.u / 3.6) {
    S.u = p.u / 3.6;
    motion.restart();
  }
  S.tone = p.tone;
  S.temp = p.temp;
  S.rh = p.rh;
  if (k === 'tone') audio.tone(S.tone);
  if (k === 'temp' || k === 'rh') audio.set(propSet(S));
});
new ParamGroup<'vol'>([VOL], (p) => audio.vol(p.vol));
const toneRow = $('#p-tone');
new Choice<SourceId>($('#p-src'), (s) => {
  S.src = s;
  toneRow.hidden = s !== 'tone';
  if (playing) start();
  /* 追う視点の高さは音源で変わる */
  if (viewer.key === 'ride') viewer.go('ride');
});
/* 止まっている間に音源を選んだら鳴らし始める（利用者の操作だけ）。Choice が音源を替えた後に受ける */
onPick($('#p-src'), (e) => {
  if (pickAct(e, playing) === 'start') void play();
});
toneRow.hidden = true;
new Choice<'1' | '0'>($('#p-abs'), (s) => {
  S.absorb = s === '1';
  audio.set(propSet(S));
});
new Choice<'1' | '0'>($('#p-gnd'), (s) => {
  S.ground = s === '1';
  audio.set(propSet(S));
});
const runBtn = $('#runBtn');
runBtn.addEventListener('click', () => {
  motion.running = !motion.running;
  runBtn.setAttribute('aria-pressed', String(motion.running));
  motion.restart();
});
for (const b of speedBtns) b.addEventListener('click', () => srcPg.set('v', Number(b.dataset.v)));

/* ---------- 視点 ---------- */
const small = widthQuery('--max-640'),
  cam = new Camera(),
  viewer = new Viewer({ narrow: () => small.matches, rail: () => S.src === 'horn', still: () => RM.matches }),
  viewBtns = $$<HTMLButtonElement>('#dop-views [data-v]');
function markView(): void {
  for (const b of viewBtns) b.setAttribute('aria-pressed', String(b.dataset.v === viewer.key));
}
for (const b of viewBtns)
  b.addEventListener('click', () => {
    viewer.go(b.dataset.v as ViewKey);
    markView();
  });
$('#dop-near').addEventListener('click', () => viewer.zoom(1 / 1.3));
$('#dop-far').addEventListener('click', () => viewer.zoom(1.3));
/* 幅の境目をまたいだら、その幅の構図に取り直す */
small.addEventListener('change', () => {
  if (viewer.key) viewer.go(viewer.key);
});
let solid = true;
new Choice<'1' | '0'>($('#dop-shape'), (v) => {
  solid = v === '1';
});

/* ---------- 図 ---------- */
const stage = $('#dop-stage'),
  glCv = $<HTMLCanvasElement>('#dop-gl'),
  figCv = $<HTMLCanvasElement>('#dop-fig'),
  busy = $('#dop-busy'),
  hint = $('#dop-hint'),
  record = new HeardRecord($('#dop-rec')),
  overlay = new Overlay(figCv, cam, viewer);
let road: RoadGL | null = null;
const glLoss = watchGLLoss(
  glCv,
  { msg: $('#dop-msg'), view: stage, busy },
  {
    kept: () => false,
    stop: () => {
      road = null;
    },
  },
);
function noGL(e: unknown): void {
  road = null;
  glLoss.fail(e, 'このブラウザでは WebGL2 が使えないため、立体図を表示できません。');
}
try {
  const r = new RoadGL(glCv);
  r.ready.then(() => {
    if (glLoss.lost) return;
    road = r;
    busy.hidden = true;
  }, noGL);
} catch (e) {
  noGL(e);
}

let place: Place = arrange(S.src, small.matches, motion),
  /** 音源が左へ戻ってからの、図の見え始めの割合 */
  seen = 1;
function drawFigure(dt: number, hs: Heard[]): void {
  const c = speedOfSound(S),
    v = motion.v,
    mach = v / c,
    narrow = small.matches,
    unit = place.unit,
    waves = motion.waves(c).map((w) => ({ x: w.x * unit, r: w.r * unit, a: w.a, moving: w.v > 0 }));
  viewer.step(dt);
  seen = Math.min(1, seen + dt * 2.2);
  const w = stage.clientWidth,
    h = stage.clientHeight,
    { inEye } = viewer;
  /* つかんでいる間は視点を止める。追うと、指を止めていても位置が進む */
  if (!motion.held) cam.aim(viewer.shot(place, w / h), w, h);
  if (!road || !visible) return;
  const [cx] = place.car,
    [mx, my] = place.man;
  road.draw(
    {
      src: S.src,
      place,
      red: S.src === 'siren' && (motion.t * 2.2) % 1 < 0.5 ? 1 : 0,
      beam: S.src === 'tone' ? 0 : 0.5,
      /* 今の音源に重なる影と、聞き手の目のすぐ前をふさぐ影は出さない */
      ghosts: hs
        .map((q) => heardX(q, place, v))
        .filter((x) => Math.abs(x - cx) > 1.6 * place.carK && (inEye < 0.5 || Math.hypot(x - mx, my) > 16)),
      man: inEye <= 0.7,
      ring: pitchRGB(hs[0]?.sign ?? 0),
      shells: waves.map((q) => ({ ...q, a: q.a * (0.4 + 0.6 * seen) })),
      solid,
      mach: mach > 1 ? machAngle(mach) : 0,
    },
    cam,
    pixelRatio(2),
  );
  /* 音源を追う視点と聞き手の目では、音源が左へ戻ると景色が飛ぶので、いったん暗くする */
  const near = Math.max(viewer.follow, inEye);
  overlay.draw({
    src: S.src,
    place,
    heard: hs,
    v,
    mach,
    dist: Math.abs(motion.ly),
    half: motion.half,
    waves,
    veil: near > 0.5 ? (1 - seen) * near : 0,
    narrow,
    hint: !hint.classList.contains('dop-off'),
  });
}

/* ---------- 読み取りと計算結果 ---------- */
const big = $('#dop-f'),
  diff = $('#dop-df'),
  withUnit = (v: string, unit: string): string => `${v}<span class="u">${unit}</span>`;
function drawRead(hs: Heard[]): void {
  setHtml(big, hs.length ? withUnit(hs.map(topFreq).join(' / '), 'Hz') : '—');
  const d = describe(hs);
  setText(diff, d.text);
  diff.style.color = d.sign ? pitchCss(d.sign) : INK2;
}
function drawOut(rs: Emission[]): void {
  const f0 = refFreq(S),
    M = S.v / speedOfSound(S),
    e = rs[0];
  setHtml('#o-fb', M < 1 ? withUnit(num(f0 / (1 - M)), 'Hz') : '—');
  setHtml('#o-fa', withUnit(num(f0 / (1 + M)), 'Hz'));
  setText('#o-m', M.toFixed(3));
  setHtml('#o-r', e ? withUnit(e.r.toFixed(1), 'm') : '—');
  setHtml('#o-dl', e ? withUnit(String(Math.round(e.delay * 1000)), 'ms') : '—');
  setHtml('#o-l', e ? withUnit(level(S, e).toFixed(1), 'dB') : '—');
  setText('#o-n', rs.length > 1 ? '2 つ' : rs.length ? '1 つ' : '未到達');
}

/* ---------- 操作 ---------- */
bindPointer(figCv, {
  cam,
  viewer,
  motion,
  place: () => place,
  onTurn() {
    hint.classList.add('dop-off');
    markView();
  },
  onDrop(who) {
    if (who === 'ear') srcPg.set('d', Math.round(Math.abs(motion.ly) * 2) / 2);
    /* 音源を追う視点は、止めていた分だけ跳ぶので、暗くしてつなぐ */
    if (Math.max(viewer.follow, viewer.inEye) > 0.5) seen = 0;
  },
});

/* ---------- 毎フレーム ---------- */
/** すれ違うときの音の大きさ [dB] */
function loudest(): number {
  const { h } = sourceOf(S.src),
    [e] = emissions(vec(0, 0, h), vec(S.v, 0), vec(0, S.dist, EAR), vec(S.u, 0), speedOfSound(S));
  return level(S, e ?? { delay: 0, r: Math.max(1, S.dist), mr: 0, ratio: 1 });
}
let outAt = -1,
  visible = true;
/* 図が画面の外にある間は描かない。音・記録・計算結果は続ける */
new IntersectionObserver((es) => {
  visible = es[es.length - 1].isIntersecting;
}).observe($('#dop-night'));
frameLoop(
  (dt) => {
    const narrow = small.matches;
    /* つかんでいる間は縮尺も止める */
    if (!motion.held) motion.setHalf(viewHalf(narrow, S.v, motion.ly));
    if (playing) {
      /* 時計の差は、AudioContext の時刻の刻みのばらつきをならしながら追う */
      ahead += (nowS() - audio.now - ahead) * 0.02;
      motion.schedule();
    }
    if (motion.tick()) {
      record.cut();
      seen = 0;
    }
    const { t, xs, lx, ly } = motion,
      c = speedOfSound(S),
      { h } = sourceOf(S.src),
      rs = emissions(vec(xs, 0, h), vec(motion.v, 0), vec(lx, ly, EAR), vec(motion.u, 0), c),
      hs = hear(S, rs, t - since);
    place = arrange(S.src, narrow, motion);
    drawFigure(dt, hs);
    drawRead(hs);
    record.add(t, hs, [S.src, S.v, S.tone].join());
    if (visible)
      record.draw({
        t,
        mach: S.v / c,
        ear: S.u / c,
        tones: tones(S),
        loudest: loudest(),
        stepped: S.src === 'siren',
        narrow,
      });
    if (t - outAt >= 0.1) {
      outAt = t;
      drawOut(rs);
    }
  },
  { maxDt: 0.1 },
).start();
