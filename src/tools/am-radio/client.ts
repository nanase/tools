/**
 * AM ラジオのページのエントリポイント。条件（setup.ts の Setup）を操作（controls.ts・handles.ts・時刻のグラフ・向きの図）が変え、
 * 変わったら受信の様子を求め直して（solve）、音（player.ts）・測定（lab.ts）・絵（stage.ts・time-chart.ts・dial.ts・way.ts・charts.ts）へ渡す
 */
import { addTip, initToolPage } from '@lib/page/tool-page';
import { fileClip, loudest, trackClip } from '@lib/radio/clips';
import { SourcePanel } from '@lib/radio/source-panel';
import { TRACKS, type TrackId } from '@lib/radio/tracks';
import { $, $$, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { forget, store, stored } from '@lib/ui/store';
import { onThemeChange } from '@lib/ui/theme';
import { Toggle } from '@lib/ui/toggle';
import { Charts } from './charts';
import { Controls, Picker } from './controls';
import { type Coverage, coverage } from './coverage';
import { Dial } from './dial';
import { Handles } from './handles';
import { showReadout } from './hud';
import { Lab, type LabJob } from './lab';
import type { Snap } from './link';
import { LOCK_MIN, MEASURE_FS, STILL_BLOCKS } from './measure';
import { Moves } from './moves';
import { readPalette } from './palette';
import { VOL } from './params';
import { Player } from './player';
import { fading, median, readout } from './readout';
import { readSetup } from './saved';
import { SCENES, sceneSetup } from './scenes';
import { detName, fixAshore, GROUND_CHOICES, isOmni, makeCoast, type Setup, type Solved, solve } from './setup';
import { type Over, Stage } from './stage';
import { deviations, strength } from './strength';
import { hourText } from './text';
import { TimeChart } from './time-chart';
import { skyState, type TimeLine, timeLine } from './time-line';
import { BLOCK } from './tx';
import { Way } from './way';

initToolPage();
for (const btn of $$<HTMLButtonElement>('.am-page .qbtn[aria-controls]')) {
  const el = $(`#${btn.getAttribute('aria-controls')}`);
  if (el.parentElement) addTip(btn, el, el.parentElement);
}

const BASE = import.meta.env.BASE_URL;
/** 場面から離れた */
const FREE = -1;
/** 止めている間の断片に使う番組の長さ [サンプル]（still() が回す分と、先の 1 まとまり） */
const STILL_SAMPLES = STILL_BLOCKS * BLOCK + BLOCK;

/* ---------- 保存した設定 ---------- */
const DEF_TRACK: TrackId = 'jazz';
const keep = <T>(k: string, v: T, def: T): void => {
  if (v === def) forget(k);
  else store(k, v);
};
const index = (v: unknown, n: number) =>
  Number.isInteger(v) && (v as number) >= 0 && (v as number) < n ? (v as number) : 0;
const track = TRACKS.find((t) => t.id === stored('track'))?.id ?? DEF_TRACK;
const saved = readSetup(stored('setup'));
/** 今の場面（動かしたら FREE）と、動かす前の場面 */
let scene = saved ? FREE : index(stored('scene'), SCENES.length),
  lastScene = saved ? saved.from : scene,
  st: Setup = saved ? saved.setup : sceneSetup(scene),
  base = sceneSetup(lastScene);
/** 条件を保存する。場面のままなら番号だけ、動かしたら条件をまとめて持つ。動かしている間は間引く */
let saveWait: ReturnType<typeof setTimeout> | undefined;
function saveNow(): void {
  clearTimeout(saveWait);
  saveWait = undefined;
  if (scene === FREE) {
    forget('scene');
    store('setup', { from: lastScene, setup: structuredClone(st) });
  } else {
    forget('setup');
    keep('scene', scene, 0);
  }
}
function persist(): void {
  clearTimeout(saveWait);
  saveWait = setTimeout(saveNow, 300);
}
/* 間引いている間にページを離れても、最後の操作を残す */
addEventListener('pagehide', () => {
  if (saveWait !== undefined) saveNow();
});

/* ---------- 部品 ---------- */
let palette = readPalette(),
  raw = false,
  ff = false,
  r: Solved = solve(st),
  cov: Coverage | null = null,
  tl: TimeLine = timeLine(st, r);
const coarse = matchMedia('(pointer: coarse)'),
  stage = new Stage($<HTMLCanvasElement>('#am-cv')),
  charts = new Charts({
    rf: $<HTMLCanvasElement>('#am-rf'),
    af: $<HTMLCanvasElement>('#am-af'),
    fd: $<HTMLCanvasElement>('#am-fd'),
  }),
  way = new Way($<HTMLCanvasElement>('#am-way'), $('#am-way-n'), $('#am-way-l')),
  player = new Player({
    source: track,
    db: VOL.v,
    onSnap: live,
    onState: () => {
      panel?.state();
      if (st.det === 'sync') showSinad();
    },
    onError: (e) => panel?.fail(e),
  });

/** 次のコマで描き直すもの */
const need = { scene: true, time: true, dial: true, way: true, rf: true, af: true, fd: true };

/* ---------- 揺らぎの時刻と断片 ---------- */
let snap: Snap | null = null,
  snapAt = 0,
  still: Snap | null = null,
  strokes = 0,
  flashUntil = 0,
  fadeT = 40;
/** 揺らぎの時刻 [s]。再生中は断片の時刻から進め、止めている間は止める */
const fadeNow = (now = performance.now()): number => (player.playing && snap ? snap.t + (now - snapAt) / 1000 : fadeT);

function live(s: Snap): boolean {
  if (!player.playing) return false;
  /* 同期検波のロックが外れた・戻ったら、音の SINAD の出し方を変える */
  if (st.det === 'sync' && s.lock < LOCK_MIN !== unlocked()) {
    snap = s;
    showSinad();
  }
  snap = s;
  snapAt = performance.now();
  charts.feed(s, player.fs, false);
  /* 雷の放電が増えたら、少しの間だけ稲光を描く */
  if (s.strokes > strokes) flashUntil = snapAt + FLASH_MS;
  strokes = s.strokes;
  need.way = need.rf = need.af = true;
  return true;
}
/** 再生中の同期検波がまだロックしていない（引き込みに数秒〜数十秒かかる） */
const unlocked = (): boolean => st.det === 'sync' && player.playing && !!snap && snap.lock < LOCK_MIN;
/** 数値の並びを出す。測った音の SINAD はロックした後の値なので、再生中にロックしていない間は数値と判定を出さない */
function showSinad(): void {
  showReadout(readout(r, unlocked() ? null : sinad), st.f);
}
/** 稲光を描く時間 [ms] */
const FLASH_MS = 140;

/* ---------- 測定と停止中の図 ---------- */
let clip: Float32Array | null = null,
  clipNo = 0,
  askMeasure = false,
  askStill = false,
  /** 条件の番号。条件を変えるたびに進め、前の条件の測定と図の応答を捨てる（早送りの時刻の進みでは進めない） */
  cond = 0,
  /** 最後に頼んだ計算の中身。Worker が落ちたら頼み直す */
  asked = { measure: false, still: false },
  sinHist: number[] = [],
  sinad: number | null = null;
const lab = new Lab({
  job: (): LabJob => {
    const job: LabJob = {
      n: cond,
      measure: askMeasure ? { p: r.params, t0: fadeNow() } : null,
      still:
        askStill && !player.playing ? { params: r.params, pcm: clip, gain: player.gain, raw, t0: fadeNow() } : null,
    };
    asked = { measure: !!job.measure, still: !!job.still };
    askMeasure = askStill = false;
    return job;
  },
  onSinad: (v, n) => {
    if (n !== cond) return;
    if (v === null) {
      /* 測れない（同期検波がまだ同期していない）間は、数値と判定を出さない */
      sinHist = [];
      sinad = null;
    } else {
      /* 揺らぐ条件では、条件を変えてからの直近 5 回の中央値を出す（揺らぎで跳ばないように） */
      sinHist.push(v);
      if (sinHist.length > 5) sinHist.shift();
      sinad = median(sinHist);
    }
    showSinad();
  },
  onStill: (s, n) => {
    if (player.playing || n !== cond) return;
    still = s;
    charts.feed(s, MEASURE_FS, true);
    need.way = need.rf = need.af = true;
  },
  onLost: () => {
    askMeasure ||= asked.measure;
    askStill ||= asked.still;
  },
});
/** 測定を頼むまで [ms]。動かしている間は測らない */
const MEASURE_MS = 220,
  STILL_MS = 90;
let measureWait: ReturnType<typeof setTimeout> | undefined, stillWait: ReturnType<typeof setTimeout> | undefined;
function measureSoon(ms = MEASURE_MS): void {
  clearTimeout(measureWait);
  measureWait = setTimeout(() => {
    askMeasure = true;
    lab.ask();
  }, ms);
}
/** 停止中の図を頼む。待っている間に呼ばれても待ちを延ばさない（早送りや動かしている間も描き変わるように） */
function refreshStill(): void {
  if (player.playing || stillWait !== undefined) return;
  stillWait = setTimeout(() => {
    stillWait = undefined;
    askStill = true;
    lab.ask();
  }, STILL_MS);
}
/** 揺らぐ場面の再生中は 2 秒ごとに測る（早送りの間は 1 秒ごと） */
setInterval(() => {
  if (player.playing && !ff && fading(r.params)) measureSoon(0);
}, 2000);

/** 断片に使う番組を読み直す。ファイルは今の再生位置から取る。読めなければ program() の雑音で描く */
async function loadClip(): Promise<void> {
  const n = ++clipNo,
    { source, file, time, duration } = player,
    pcm =
      source === 'file' && file
        ? await fileClip(file, duration ? time / duration : 0, STILL_SAMPLES)
        : await trackClip(BASE, source as TrackId);
  if (n !== clipNo) return;
  /* 再生と同じく、左右を平均して送信機へ入れる */
  const lr = pcm && loudest(pcm, STILL_SAMPLES);
  clip = lr ? lr[0].map((x, i) => (x + lr[1][i]) / 2) : null;
  refreshStill();
}

/* ---------- 音源と再生 ---------- */
const panel = new SourcePanel({
  prefix: 'am',
  lost: () => (player.lost ? `${player.lost}の音源を読み込めませんでした。` : ''),
  player,
  onSource: () => {
    if (player.source !== 'file') keep('track', player.source, DEF_TRACK);
    void loadClip();
  },
  onRest: () => {
    fadeT = fadeNow();
    if (player.source === 'file') void loadClip();
    else refreshStill();
  },
});
new ParamGroup<'vol'>([VOL], (v) => player.vol(v.vol));
const rawKey = new Toggle($('#am-raw'), { onChange: (on) => setRaw(on) });
function setRaw(on: boolean): void {
  raw = on;
  $('.am-waypnl').classList.toggle('am-thru', on);
  player.raw(on);
  refreshStill();
  need.way = true;
}
const ffKey = new Toggle($('#am-ff'), {
  onChange: (on) => {
    ff = on;
    ffAt = measureAt = 0;
    if (!on) persist();
  },
});
let ffAt = 0,
  measureAt = 0;

/* ---------- 条件の操作 ---------- */
const moves = new Moves(() => st);
/** 条件が変わった。受信の様子を求め直す。free なら場面から離れる。tick は早送りの時刻の進みで、測った値を消さない */
function changed(free = true, tick = false): void {
  if (free && scene !== FREE) {
    scene = FREE;
    pickers.scene.set(FREE);
  }
  r = solve(st);
  player.set(r.params);
  cov = null;
  tl = timeLine(st, r);
  charts.dropRange();
  if (!tick) {
    cond++;
    sinHist = [];
    sinad = null;
    measureSoon();
  }
  showSinad();
  refreshStill();
  sync();
  persist();
  Object.assign(need, { scene: true, time: true, dial: true, fd: true, rf: true });
}
/** 条件を動かす直前。途中の動きをやめる */
const settle = (): void => moves.settle();

const pickers = {
  scene: new Picker(
    'scn',
    SCENES.length,
    /* ‹ › の起点は、場面から離れていたら離れる前の場面（FM と同じ） */
    () => lastScene,
    (i) => {
      pickScene(i);
      if (!player.playing) panel.play();
    },
  ),
  ground: new Picker(
    'gnd',
    GROUND_CHOICES.length,
    () => GROUND_CHOICES.findIndex(([k]) => k === st.ground),
    (i) => {
      settle();
      /* 大地を選んだときに海岸を決め直す（「海を越える」のときだけ使う） */
      st.ground = GROUND_CHOICES[i][0];
      st.coast = makeCoast(st);
      fixAshore(st);
      changed();
    },
  ),
};
/** 場面を選ぶ。早送りと原音は切る */
function pickScene(i: number): void {
  const from = st;
  setFF(false);
  if (raw) {
    rawKey.set(false);
    setRaw(false);
  }
  scene = lastScene = i;
  st = sceneSetup(i);
  base = sceneSetup(i);
  moves.toScene(from, performance.now(), RM.matches);
  changed(false);
  pickers.scene.set(i);
}
function setFF(on: boolean): void {
  if (on === ff) return;
  ffKey.set(on);
  ff = on;
}

const controls = new Controls({ st: () => st, base: () => base, before: settle, touched: () => changed() }),
  handles = new Handles({
    sky: $('#am-sky'),
    canvas: $<HTMLCanvasElement>('#am-cv'),
    st: () => st,
    stage,
    onGrab: settle,
    onMove: () => changed(),
    onWalk: (to) => {
      moves.walk(to, performance.now(), RM.matches);
      changed();
    },
  }),
  timeChart = new TimeChart($<HTMLCanvasElement>('#am-tc'), (h, by) => {
    settle();
    const v = by === 'set' ? h : (((st.hour + h) % 24) + 24) % 24;
    if (v === st.hour) return;
    st.hour = v;
    changed();
  }),
  dial = new Dial(
    $<HTMLCanvasElement>('#am-dial'),
    (deg) => {
      if (deg === st.antDeg) return;
      settle();
      st.antDeg = deg;
      changed();
    },
    () => st.antDeg,
  );

function sync(): void {
  controls.sync();
  handles.sync();
  pickers.ground.set(GROUND_CHOICES.findIndex(([k]) => k === st.ground));
  const tc = $('#am-tc'),
    dl = $('#am-dial'),
    omni = isOmni(st),
    hour = hourText(st.hour);
  setText('#am-hour', hour);
  tc.setAttribute('aria-valuenow', st.hour.toFixed(2));
  tc.setAttribute('aria-valuetext', hour);
  dial.off = omni;
  dl.classList.toggle('am-off', omni);
  dl.classList.toggle('am-hot', !omni && (st.buzz || st.b.on || st.c.on));
  dl.setAttribute('aria-valuenow', String(st.antDeg));
  dl.setAttribute('aria-valuetext', omni ? '指向性なし' : `${st.antDeg}°`);
  dl.tabIndex = omni ? -1 : 0;
  setText('#am-way-det', detName(st));
  $('#am-sun').classList.toggle('am-night', skyState(r).el <= -0.03);
}

/* ---------- 1 コマ ---------- */
/** 早送りの速さ [時/s] */
const FF_RATE = 0.5;
/** 動きを減らす設定のときに、波形を描き直す間隔 [ms] */
const CALM_MS = 500;
let over: Over | null = null,
  wayAt = 0,
  /** 前のコマで稲光を描いた */
  lit = false;

const loop = frameLoop(
  (_d, now) => {
    if (moves.step(now)) changed(false);
    if (ff) {
      if (ffAt) {
        st.hour = (st.hour + Math.min(0.1, (now - ffAt) / 1000) * FF_RATE) % 24;
        changed(true, true);
      }
      ffAt = now;
      if (now - measureAt > 1000) {
        measureAt = now;
        measureSoon(0);
      }
    }
    if (player.playing) fadeT = fadeNow(now);
    const t = fadeNow(now),
      calm = RM.matches;
    cov ??= coverage(st, stage.g.sc);
    const flash = st.storm && now < flashUntil;
    /* 稲光が消えるコマも描き直す（動きを減らす設定の一時停止中に残らないように） */
    if (need.scene || !calm || player.playing || flash || lit) {
      lit = flash;
      need.scene = false;
      handles.place(
        stage.draw(
          {
            st,
            r,
            cov,
            sky: skyState(r),
            dev: deviations(r, strength(r, t)),
            t: calm ? 0 : now / 1000,
            flash,
            calm,
            over,
            coarse: coarse.matches,
          },
          palette,
        ),
      );
    }
    if (need.time) {
      need.time = false;
      timeChart.draw(tl, { hour: st.hour, b: st.b.on }, palette);
    }
    if (need.dial) {
      need.dial = false;
      dial.draw(st, r.params.ant, palette);
    }
    const s = player.playing && snap ? snap : still;
    if (
      !$('.am-waypnl').classList.contains('shut') &&
      s &&
      need.way &&
      (!calm || !player.playing || now - wayAt > CALM_MS)
    ) {
      need.way = false;
      wayAt = now;
      way.draw({ s, st, fs: s === still ? MEASURE_FS : player.fs, live: s === snap, raw }, palette);
    }
    if (!$('.am-sig').classList.contains('shut')) {
      if (need.rf) {
        need.rf = false;
        charts.drawRf(st, palette);
      }
      if (need.af) {
        need.af = false;
        charts.drawAf(palette);
      }
      if (need.fd || player.playing) {
        need.fd = false;
        charts.drawFd(r, t, palette, player.playing ? snap : null);
      }
    }
    panel.tick();
  },
  { maxDt: 0.1 },
);

/* ---------- 大きさと配色 ---------- */
/** 数値の並びが景色に重なっているときの、その下端と右上のボタンとの間 [px]（層の名前を避ける） */
function measure(): void {
  const sky = $('#am-sky').getBoundingClientRect(),
    hud = $('#am-hud'),
    h = hud.getBoundingClientRect(),
    add = $('.am-add').getBoundingClientRect();
  over =
    getComputedStyle(hud).position === 'absolute'
      ? { bottom: h.bottom - sky.top + 8, mid: (h.right + add.left) / 2 - sky.left }
      : null;
}
function layout(): void {
  if (!$('#am-sky').clientWidth) return;
  measure();
  if (stage.layout()) cov = null;
  Object.assign(need, { scene: true, time: true, dial: true, way: true, rf: true, af: true, fd: true });
}
new ResizeObserver(layout).observe($('#am-sky'));
for (const id of ['#am-tc', '#am-way', '#am-rf', '#am-af', '#am-fd'])
  new ResizeObserver(() => Object.assign(need, { time: true, way: true, rf: true, af: true, fd: true })).observe($(id));
/* 閉じた見出しを開いたら描き直す */
for (const b of $$('.am-page .fold'))
  b.addEventListener('click', () => Object.assign(need, { way: true, rf: true, af: true, fd: true }));
onThemeChange(() => {
  palette = readPalette();
  layout();
});

panel.state();
pickers.scene.set(scene);
player.set(r.params);
showReadout(readout(r, null), st.f);
sync();
measureSoon(0);
void loadClip();
layout();
loop.start();
