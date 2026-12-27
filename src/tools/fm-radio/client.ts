/**
 * FM ラジオのページのエントリポイント。条件（sim.ts）を操作（controls.ts・handles.ts・chart-input.ts）が変え、1 コマごとに、
 * 変わった分だけ受信の様子を求め直して、音（player.ts）・測定（lab.ts）・絵（stage.ts・way.ts・charts.ts）へ渡す
 */
import { initToolPage } from '@lib/page/tool-page';
import { fileClip, loudest, trackClip } from '@lib/radio/clips';
import { SourcePanel } from '@lib/radio/source-panel';
import { TRACKS, type TrackId } from '@lib/radio/tracks';
import { initTips } from '@lib/ui/bubble';
import { $ } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { forget, store, stored } from '@lib/ui/store';
import { onThemeChange } from '@lib/ui/theme';
import { Toggle } from '@lib/ui/toggle';
import { FineInput, OffsetInput } from './chart-input';
import { Charts } from './charts';
import { Played, REF_SAMPLES, STILL_SAMPLES, silentClip } from './clips';
import { Controls, Picker } from './controls';
import { Handles } from './handles';
import { Lab, type LabJob } from './lab';
import type { LinkParams } from './link';
import type { Pcm, Snap } from './measure';
import { Moves } from './moves';
import { readPalette } from './palette';
import { VOL } from './params';
import type { Box } from './places';
import { Player } from './player';
import { showReading, showSinad, showStereo } from './readout';
import { linkParams, PLANE_SPEED } from './reception';
import { readFine, readSetup } from './saved';
import { SCENES } from './scenes';
import { FREE, Sim } from './sim';
import { Stage } from './stage';
import { TERRAINS } from './terrain';
import { intfTrack, REF_TRACKS } from './tracks';
import { VIEWS, type View } from './views';
import { envelope, sourceWave } from './wave-strip';
import { Way } from './way';

initToolPage();
initTips($('.fr-page'));

const BASE = import.meta.env.BASE_URL;

/* ---------- 保存した設定 ---------- */
const DEF_VIEW: View = 'wave',
  DEF_TRACK: TrackId = 'jazz';
const keep = <T>(k: string, v: T, def: T): void => {
  if (v === def) forget(k);
  else store(k, v);
};
const index = (v: unknown, n: number) =>
  Number.isInteger(v) && (v as number) >= 0 && (v as number) < n ? (v as number) : 0;
const track = TRACKS.find((t) => t.id === stored('track'))?.id ?? DEF_TRACK;
const sim = new Sim(index(stored('scene'), SCENES.length), readSetup(stored('setup')), readFine(stored('fine')));
/** 条件を保存する。場面のままなら番号とアンテナの前後の位置だけ、動かしたら条件をまとめて持つ */
function persist(): void {
  if (sim.scene === FREE) {
    forget('scene');
    forget('fine');
    store('setup', { terrain: sim.terrainNo, from: sim.lastScene, setup: structuredClone(sim.s) });
  } else {
    forget('setup');
    keep('scene', sim.scene, 0);
    keep('fine', sim.s.fine, 0);
  }
}

/* ---------- 部品 ---------- */
let palette = readPalette(),
  raw = false,
  sinad: number | null = null;
const coarse = matchMedia('(pointer: coarse)'),
  stage = new Stage($<HTMLCanvasElement>('#fr-cv')),
  charts = new Charts(
    {
      rf: $<HTMLCanvasElement>('#fr-rf'),
      mpx: $<HTMLCanvasElement>('#fr-mpx'),
      fine: $<HTMLCanvasElement>('#fr-fine'),
    },
    palette,
  ),
  way = new Way($<HTMLCanvasElement>('#fr-way'), $('#fr-way-l'), palette),
  player = new Player({
    source: track,
    db: VOL.v,
    onSnap: live,
    onState: () => {
      panel?.state();
      /* B 局の番組を読めたかどうかで、SINAD を出すかが変わる */
      need.way = need.fine = true;
    },
    onError: (e) => panel?.fail(e),
  });
stage.view = VIEWS.find((v) => v[0] === stored('view'))?.[0] ?? DEF_VIEW;

/** 次のコマで直すもの */
const need = {
  /** 受信の様子・波紋・聞こえる範囲のバー */
  all: true,
  /** 受信の様子だけ（アンテナの前後・位相の追いかけ・飛行機） */
  fine: false,
  scene: true,
  rf: true,
  mpx: true,
  fineChart: true,
  way: true,
};

/* ---------- 停止中の図と測定 ---------- */
/** 停止中の図に使う、番組と B 局の番組の断片 */
let clip: Pcm | null = null,
  clipB: Pcm | null = null,
  clipNo = 0,
  played = new Played(),
  askHear = false,
  askStill = false;
const link = (): LinkParams => ({ limit: true, ...linkParams(sim.s, sim.now), gain: player.gain });
const lab: Lab = new Lab({
  job: (): LabJob => {
    const p = link(),
      job: LabJob = {
        hear: askHear && hearable() ? { p, own: sim.now.own } : null,
        still: askStill && !player.playing && clip ? { p, a: clip, b: p.intf ? clipB : null } : null,
      };
    askHear = askStill = false;
    return job;
  },
  onQuality: (q) => {
    if (!hearable()) return;
    putSinad(q.sinad);
    if (!player.playing) showStereo(q);
  },
  onStill: (s) => {
    if (player.playing) return;
    charts.rate = 480;
    charts.takeStill(s);
    show(s, 480000);
    need.rf = need.mpx = true;
  },
});
function putSinad(v: number | null): void {
  sinad = v;
  showSinad(v);
  need.scene = true;
}
/** 測る間隔の下限 [ms]。動かしている間も 1 コマごとには測らない */
const ASK_MS = 100;
let askAt = Number.NEGATIVE_INFINITY,
  askWait: ReturnType<typeof setTimeout> | undefined;
/** 測定と停止中の図を頼む。続けて呼ばれたら間引き、最後の 1 回は必ず頼む */
function ask(): void {
  if (askWait !== undefined) return;
  askWait = setTimeout(
    () => {
      askWait = undefined;
      askAt = performance.now();
      lab.ask();
    },
    Math.max(0, askAt + ASK_MS - performance.now()),
  );
}
/** 断片を読み直す。ファイルから取れなければ直前に鳴らした所、それもなければ無音で描き、別の曲は見せない */
async function loadClip(): Promise<void> {
  const n = ++clipNo,
    { source, file, time, duration } = player,
    cut = (p: Pcm | null) => p && loudest(p, STILL_SAMPLES),
    [a, b] = await Promise.all([
      source === 'file' && file
        ? fileClip(file, duration ? time / duration : 0, STILL_SAMPLES).then((p) => cut(p) ?? played.pcm)
        : trackClip(BASE, source as TrackId).then(cut),
      trackClip(BASE, intfTrack(source)).then(cut),
    ]);
  if (n !== clipNo) return;
  clip = a ?? silentClip();
  clipB = b;
  refreshStill();
}
function refreshStill(): void {
  if (player.playing) return;
  askStill = true;
  ask();
}

/** 混信を測るための断片を、読めなかったあとに取り直すまでの間隔 [ms] */
const REF_RETRY_MS = 3000;
let refAt = Number.NEGATIVE_INFINITY;
/** 音の SINAD を出せるか。B 局が出ている間は、混信を測るための断片と、聞こえている局の番組が要る */
const hearable = (): boolean => !sim.now.b || (lab.ready && !(sim.now.own && player.intfLost));
/** 混信を測るための断片を読む。読めなければ、次に要るときに取り直す */
async function loadRef(): Promise<void> {
  const now = performance.now();
  if (lab.ready || now - refAt < REF_RETRY_MS) return;
  refAt = now;
  const [a, b] = await Promise.all(
    REF_TRACKS.map((id) => trackClip(BASE, id).then((p) => p && loudest(p, REF_SAMPLES))),
  );
  if (!a || !b) return;
  lab.setRef([a, b]);
  need.all = true;
}
void loadRef();

/* ---------- 表示用の断片 ---------- */
let snap: Snap | null = null,
  snapRate = 480000,
  snapNo = 0;
function show(s: Snap, rate: number): void {
  snap = s;
  snapRate = rate;
  const { tune, tx2 } = sim.s;
  envelope(s.T, stage.sent);
  /* 同調のずれで付く直流を除く */
  envelope(s.M, stage.heard, (tune - (sim.now.own ? tx2.off : 0)) / 75000);
  sourceWave(s, stage.source);
  need.way = need.scene = true;
}
/** 再生中の断片。電波のスペクトルと検波した信号の図を、1 回おきに描く。波形の表示で使うので、次の断片まで持つ */
function live(s: Snap): boolean {
  if (!player.playing) return false;
  snapNo++;
  if (player.source === 'file') played.push(s);
  charts.rate = player.rate / 1000;
  let sum = 0;
  for (let i = 0; i < 1600; i++) sum += s.T[i];
  stage.train.target = Math.min(1.6, Math.max(-1.2, (sum / 1600) * 9 * (sim.s.dev / 75000)));
  if (snapNo % 2) {
    charts.takeRf(s);
    need.rf = true;
  } else {
    charts.takeMpx(s);
    need.mpx = true;
  }
  show(s, player.rate);
  showStereo(s);
  return true;
}

/* ---------- 音源と再生 ---------- */
const panel = new SourcePanel({
  prefix: 'fr',
  lost: () => (player.intfLost ? 'B 局の音源を読み込めませんでした。' : ''),
  player,
  onSource: () => {
    played.clear();
    if (player.source !== 'file') keep('track', player.source, DEF_TRACK);
    void loadClip();
  },
  onRest: () => {
    if (player.source === 'file') void loadClip();
    else refreshStill();
  },
});
/* 前の保存（音量のスライダーの vol。左端の −40 dB は消音）を数値の行の保存（p:vol）へ移す */
const oldVol = stored('vol');
if (typeof oldVol === 'number' && stored('p:vol') === undefined) store('p:vol', oldVol <= -40 ? VOL.min : oldVol);
forget('vol');
new ParamGroup<'vol'>([VOL], (v) => player.vol(v.vol));
new Toggle($('#fr-raw'), {
  onChange: (on) => {
    raw = on;
    $('.fr-waypnl').classList.toggle('fr-thru', on);
    player.raw(on);
    need.way = need.scene = true;
  },
});

/* ---------- 条件の操作 ---------- */
const moves = new Moves(sim);
/** 途中の動きをやめる。条件を変える前に呼ぶ */
const settle = (): void => moves.settle();
/** 場面から離れる */
function freed(): void {
  sim.scene = FREE;
  need.all = true;
  sync();
  persist();
}
/** 条件を動かした */
function touched(): void {
  settle();
  freed();
}
const pickers = {
  scene: new Picker(
    'scn',
    SCENES.length,
    () => sim.lastScene,
    (i) => {
      toScene(i);
      if (player.playing) return;
      /* 前の場面の条件のまま鳴らすと、要らない B 局の番組を読みに行くことがある */
      read(0);
      panel.play();
    },
  ),
  terrain: new Picker(
    'ter',
    TERRAINS.length,
    () => sim.terrainNo,
    (i) => {
      leave();
      settle();
      sim.setTerrain(i);
      touched();
      stage.layout(sim, palette);
    },
  ),
  view: new Picker(
    'view',
    VIEWS.length,
    () => VIEWS.findIndex((v) => v[0] === stage.view),
    (i) => {
      const v = VIEWS[i][0];
      stage.setView(v, sim);
      pickers.view.set(i);
      keep('view', v, DEF_VIEW);
      need.scene = true;
    },
  ),
};
const leave = () => stage.leave(performance.now());

function toScene(i: number): void {
  const stay = SCENES[i].terrain === sim.terrainNo;
  if (!stay) leave();
  moves.toScene(i, performance.now(), RM.matches);
  need.all = true;
  if (!stay) stage.layout(sim, palette);
  sync();
  persist();
}

const controls = new Controls(sim, settle, touched),
  offset = new OffsetInput($<HTMLCanvasElement>('#fr-rf'), () => sim.s, touched),
  fine = new FineInput(
    $<HTMLCanvasElement>('#fr-fine'),
    () => sim.s,
    /* アンテナの前後だけを動かしたときは、場面の名前を残す */
    () => {
      need.fine = true;
      persist();
    },
  ),
  handles = new Handles({
    canvas: $<HTMLCanvasElement>('#fr-cv'),
    sim,
    stage,
    onGrab: settle,
    onMove: touched,
    onWalk: (to) => {
      moves.walk(to, performance.now(), RM.matches);
      freed();
    },
  });
function sync(): void {
  controls.sync();
  handles.sync();
  offset.sync();
  pickers.scene.set(sim.scene);
  pickers.terrain.set(sim.terrainNo);
  need.rf = true;
}

/* ---------- 1 コマ ---------- */
/** コマの間隔の下限 [s]。速い画面でも、毎秒 40 コマより多くは描かない */
const FRAME = 0.0235;
/** 飛行機が動いている間に、受信の様子を求め直す間隔 [s] */
const PLANE_EVERY = 0.22;
/** 絵の飛行機の速さの、実際に対する倍率（横幅 40 km の地形で）。どの地形でも、端から端まで同じ時間で飛ばす */
const PLANE_FAST = 3;
/** 動きを減らす設定のときに、波形の表示を描き直す間隔 [ms] */
const CALM_MS = 500;
let gap = 0,
  planeWait = 0,
  wayAt = 0,
  hud: Box | null = null,
  tools: Box | null = null;

/** 受信の様子を求め直し、音と測定へ渡す */
function read(dt: number): void {
  sim.read(player.playing ? dt : 0);
  player.set(linkParams(sim.s, sim.now));
  if (!hearable()) {
    if (sinad !== null) putSinad(null);
    void loadRef();
  }
  askHear = true;
  if (!player.playing) askStill = true;
  ask();
  showReading(sim.s, sim.now);
  $('#fr-lg-r').classList.toggle('b', sim.now.own);
  need.fineChart = need.scene = true;
}

function fly(dt: number): void {
  const { s, terrain, phases, now } = sim,
    ray = now.rays.find((p) => p.kind === 'plane');
  if (!RM.matches) s.plane.x += (PLANE_SPEED * PLANE_FAST * (terrain.km / 40) * dt) / 1000;
  if (s.plane.x > terrain.km * 1.02) s.plane.x = -terrain.km * 0.02;
  if (ray && (player.playing || !RM.matches)) phases.turnPlane(ray.rate, dt);
  planeWait += dt;
  if (planeWait > PLANE_EVERY) {
    need.fine = true;
    planeWait = 0;
  }
  need.scene = true;
}

const loop = frameLoop(
  (d, now) => {
    gap += d;
    if (gap < FRAME) return;
    const dt = Math.min(0.1, gap);
    gap = 0;
    if (moves.step(now)) {
      need.all = true;
      sync();
      if (!moves.active) persist();
    }
    if (sim.s.plane.on) fly(dt);
    if (sim.s.plane.on && !need.all && !RM.matches) sim.stepBand();
    if (need.all) {
      need.all = need.fine = false;
      read(dt);
      stage.rebuild(sim);
      sim.rebuildBand();
    } else if (need.fine) {
      need.fine = false;
      read(dt);
    }
    /* 位相が行き先に届くまで、次のコマでも求め直す */
    if (sim.phases.turning && player.playing) need.fine = true;
    if (!player.playing) stage.train.target = 0;
    if (stage.step(now, dt, sim) || stage.fading) need.scene = true;
    if (need.scene) {
      need.scene = false;
      handles.place(
        stage.draw(sim, {
          now,
          dt,
          raw,
          sinad,
          hud,
          tools: sim.s.tx2.on ? tools : null,
          buttons,
          coarse: coarse.matches,
        }),
      );
    }
    if (need.fineChart) {
      need.fineChart = false;
      fine.sync();
      charts.drawFine(sim.s, sim.now, sim.phases.plane);
    }
    if (need.rf) {
      need.rf = false;
      charts.drawRf(sim.s);
    }
    if (need.mpx) {
      need.mpx = false;
      charts.drawMpx();
    }
    if (need.way && (!RM.matches || !player.playing || now - wayAt > CALM_MS)) {
      need.way = false;
      wayAt = now;
      way.draw({ s: sim.s, o: sim.now, snap, raw, live: player.playing, fs: snapRate }, player.playing && !RM.matches);
    }
    panel.tick();
  },
  { maxDt: 0.1 },
);

/* ---------- 大きさと配色 ---------- */
let buttons = true;
/** 図に重ねて置いたものの位置。ラベルとつまみが避ける */
function measure(): void {
  const sky = $('#fr-sky').getBoundingClientRect(),
    boxOf = (id: string): Box | null => {
      const r = $(id).getBoundingClientRect();
      return r.width && r.bottom > sky.top + 4
        ? { x: r.left - sky.left, y: r.top - sky.top, w: r.width, h: r.height, hard: true }
        : null;
    };
  hud = boxOf('#fr-hud');
  tools = boxOf('#fr-bset');
  buttons = boxOf('.fr-add') !== null;
}
function layout(): void {
  if (!$('#fr-sky').clientWidth) return;
  measure();
  stage.layout(sim, palette);
  Object.assign(need, { scene: true, rf: true, mpx: true, fineChart: true, way: true });
}
new ResizeObserver(layout).observe($('#fr-sky'));
/* B 局を出したときに、設定欄の大きさを測り直す */
new ResizeObserver(() => {
  measure();
  need.scene = true;
}).observe($('#fr-bset'));
new ResizeObserver(() => {
  need.way = true;
}).observe($('#fr-way'));
charts.watch((k) => {
  need[k === 'fine' ? 'fineChart' : k] = true;
});
onThemeChange(() => {
  palette = readPalette();
  charts.setPalette(palette);
  way.setPalette(palette);
  layout();
});

panel.state();
pickers.view.set(VIEWS.findIndex((v) => v[0] === stage.view));
sync();
void loadClip();
layout();
loop.start();
