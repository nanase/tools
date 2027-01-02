/**
 * リコーダーのページのエントリポイント: 指孔・鍵盤・MIDI 機器・曲 → 運指 → 管の共鳴と息（tone.ts）→ 音（AudioWorklet）。
 * 図と表示は、同じモデルを画面側でも少しずつ動かして（shadow.ts）、鳴っている高さと振れ幅を読む
 */
import { bindRoom } from '@lib/audio/room-panel';
import { GL_LOST, watchGL } from '@lib/gfx/context-loss';
import { isUnsupportedGL } from '@lib/gfx/gl';
import { glNote } from '@lib/gfx/gl-art';
import { autoPause } from '@lib/music/auto-pause';
import { MidiBox } from '@lib/music/midi';
import { pickSingle } from '@lib/music/midi-file';
import { NO_PART } from '@lib/music/midi-file-box';
import { noteName } from '@lib/music/note';
import { NoteStack } from '@lib/music/note-stack';
import { PiecePlayer } from '@lib/music/piece-player';
import { outVol, type PlayKey, TEMPO } from '@lib/music/play-params';
import { StartGate } from '@lib/music/start-gate';
import { Transport } from '@lib/music/transport';
import { ro } from '@lib/num/format';
import { initToolPage } from '@lib/page/tool-page';
import { oscTrace } from '@lib/plot/osc-trace';
import { Choice } from '@lib/ui/choice';
import { $, setHtml, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { ParamGroup } from '@lib/ui/param';
import { storeToggle } from '@lib/ui/store';
import { Toggle } from '@lib/ui/toggle';
import { RecorderAudio } from './audio';
import { BODY } from './body';
import { field } from './bore';
import { Figure } from './figure';
import { type Sys, table } from './fingers';
import { PMAX, speedOf } from './flute';
import { Keyboard } from './keyboard';
import { DIST, STRENGTH, VOL0 } from './params';
import { nearNote, pitchText } from './pitch';
import { LEAD, type Part, partOf } from './play';
import { fileSong, SONGS, type Song } from './score';
import { Shadow } from './shadow';
import { cents, kanaOf, LOW, midiOf, TOP, type Tone, tone } from './tone';
import { Zoom } from './zoom';

initToolPage();

/* ---------- 状態 ---------- */
const audio = new RecorderAudio(),
  shadow = new Shadow();
let sys: Sys = 'b',
  /** 押さえ方（fingers.ts の書き方）。初めはソ */
  fingers = 'xxxxoooo',
  strength = 1,
  tempo = 1,
  /** 鍵盤・MIDI の鍵を押している間 */
  pressing = false,
  /** 孔を押したあと、しばらく鳴らしている間 */
  trying = false,
  /** 前に音へ伝えたとき、手で吹いていたか */
  blown = false,
  wave = true,
  timer: ReturnType<typeof setTimeout> | undefined;
/** 演奏中の曲。from は弾き始めた時間 [s]、i は鳴らしているイベントの番号、pos は今の拍 */
let playing: { song: Song; part: Part; from: number; i: number; pos: number } | null = null;
const now = (): Tone => tone(sys, fingers),
  breath = (): number => Math.min(PMAX, now().p * strength),
  blowing = (): boolean => (playing ? !!playing.part.notes[playing.i] : pressing || trying || hold.on);
const NO_SOUND = '音を出せませんでした。';
const say = (s: string): void => setText('#snd-msg', s);

/* ---------- 手で鳴らす ---------- */
/** 今の押さえ方と息を、音と図へ伝える。tongue なら舌で鳴らし直す */
function update(tongue = false): void {
  figure.marks(fingers);
  loop.resume();
  if (playing) return;
  const on = blowing();
  /* 吹き始めは、音の側（audio.ts）も舌で始める */
  if (tongue || (on && !blown)) shadow.start(now(), strength);
  blown = on;
  if (on) void audio.blow(now(), breath(), tongue).then((ok) => say(ok ? '' : NO_SOUND));
  else audio.stop();
}
/** 孔で鳴らすのをやめる */
function endTry(): void {
  clearTimeout(timer);
  trying = false;
}
function press(m: number): void {
  breakSong();
  endTry();
  fingers = table(sys)[m];
  pressing = true;
  update(true);
}
function release(): void {
  pressing = false;
  update();
}
/** 指孔を押すと指を動かし、しばらく鳴らす。親指と二つ穴は「ふさぐ → 半開き → 開く」の順 */
const TRY_MS = 900;
const figure = new Figure(
  (i) => {
    breakSong();
    clearTimeout(timer);
    const c = fingers[i],
      half = i === 0 || i > 5,
      next = c === 'x' ? (half ? 'h' : 'o') : c === 'h' ? 'o' : 'x';
    fingers = fingers.slice(0, i) + next + fingers.slice(i + 1);
    trying = true;
    update();
    timer = setTimeout(() => {
      trying = false;
      update();
    }, TRY_MS);
  },
  () => loop.resume(),
);
const zoom = new Zoom(() => loop.resume()),
  keyboard = new Keyboard($('#rc-kb'), press, release),
  hold = new Toggle($('#rc-hold'), {
    onChange: () => {
      breakSong();
      update(hold.on);
    },
  });

/* ---------- 曲と MIDI ファイル ---------- */
const player = new PiecePlayer<Song, { piece: Song }>({
  select: $<HTMLSelectElement>('#piece'),
  pieceOf: (v) => SONGS.find((s) => s.v === v) ?? SONGS[0],
  pick: 'one',
  inst: 'リコーダー',
  range: () => [LOW, TOP],
  defaults: (ps) => {
    const id = pickSingle(ps, LOW, TOP);
    return new Map(id ? [[id, true as const]] : []);
  },
  fileSong: (smf, [p], box) => ({ piece: fileSong(smf, p.notes, box.shift, box.name) }),
  changed: () => {
    gate.cancel();
    stopSong();
    transport.setLine(player.current()?.line ?? null);
  },
  say,
  ready: () => audio.ready(),
  playNew: () => transport.playNew(),
});
const gate = new StartGate();
/** 拍 beat から弾き始める */
function playFrom(song: Song, beat: number): void {
  const part = partOf(song, sys, beat, tempo);
  if (!part.ev.length) {
    /* 終わりの位置からは、先頭に戻って弾く */
    if (beat > 0) playFrom(song, 0);
    return;
  }
  endTry();
  hold.set(false);
  pressing = blown = false;
  playing = { song, part, from: song.line.sec(beat), i: -1, pos: beat };
  audio.play(part.ev);
  loop.resume();
  transport.sync();
}
async function startSong(): Promise<void> {
  const song = await gate.start(async (live) => {
    const ok = await audio.ready();
    if (!live()) return null;
    const s = player.current();
    say(!ok ? NO_SOUND : s ? '' : NO_PART);
    return ok ? s : null;
  });
  if (song && !playing) playFrom(song, transport.at);
}
function stopSong(): void {
  if (!playing) return;
  playing = null;
  audio.stop();
  transport.sync();
}
/** 演奏の操作の外（鍵盤・指孔など）で曲を止める。止めた位置は残す */
function breakSong(): void {
  gate.cancel();
  if (!playing) return;
  stopSong();
  transport.stopped(false);
}
/** 演奏中に設定が変わったら、今の位置から弾き直す */
function replay(): void {
  if (!playing) return;
  const { song, pos } = playing;
  playFrom(song, pos);
}
const transport = new Transport({
  active: () => !!playing,
  start: startSong,
  stop: stopSong,
  pause: () => {
    const b = playing?.pos ?? 0;
    stopSong();
    return b;
  },
  tempo: () => tempo * 100,
});
transport.setLine(player.current()?.line ?? null);
audio.onProgress = (i, t) => {
  if (!playing) return;
  const { song, part, from } = playing;
  if (i !== playing.i) {
    playing.i = i;
    const x = part.notes[i];
    if (x) {
      fingers = table(sys)[x.n];
      shadow.start(now(), strength);
      figure.marks(fingers);
    }
  }
  playing.pos = Math.min(song.line.end, Math.max(0, song.beat(from + Math.max(0, t - LEAD) * tempo)));
  transport.setPos(playing.pos);
};
audio.onEnd = () => {
  if (!playing) return;
  playing = null;
  transport.stopped(true);
};
autoPause(audio, {
  pause: () => {
    transport.pause();
    if (!hold.on && !pressing && !trying) return;
    endTry();
    hold.set(false);
    release();
  },
  hidden: () => {},
});

/* ---------- フレームごと ---------- */
/** 音と動きが止まってから、描くのをやめるまでの時間 [s] */
const REST = 3;
/** 画面側のモデルを 1 フレームに進める時間の上限 [s] */
const SHADOW_STEP = 0.014;
let phase = 0,
  idle = 0,
  field200: Float32Array<ArrayBufferLike> = new Float32Array(200),
  fieldKey = '';
/** 管の中の圧力の色。揺れは実際よりずっと遅くし、高い音ほど少し速くする */
function airOf(t: Tone, f: number, dt: number): { p: Float32Array; k: number } {
  const hz = f || t.f,
    key = `${sys}${t.s}${Math.round(hz / 6)}`;
  if (key !== fieldKey) {
    fieldKey = key;
    field200 = field(BODY[sys], t.open, hz);
  }
  const rate = 0.55 + 0.35 * Math.log2(hz / 523);
  phase += dt * 2 * Math.PI * rate;
  const amp = wave && f ? Math.min(1, 0.45 + shadow.a / 9) : 0;
  setText('#rc-rate', amp ? `実際の 1/${Math.round(hz / rate / 100) * 100} の速さ` : '');
  return { p: field200, k: amp * Math.sin(phase) };
}
function read(t: Tone, f: number, on: boolean): void {
  /* 吹いているのに鳴らないとき */
  const mute = on && !f && !playing,
    m = midiOf(f || t.f),
    near = nearNote(m, t.m),
    s = pitchText(f || t.f, t.m, on),
    p = breath(),
    /* 鳴っている高さに最も近い共鳴 */
    mode = t.modes.reduce((q, x) => (Math.abs(x.f - (f || t.f)) < Math.abs(q.f - (f || t.f)) ? x : q));
  setText('#rc-name', mute ? '鳴りません' : s.name);
  setText('#rc-sub', mute ? '' : s.sub);
  keyboard.light(near, on);
  setHtml('#o-p', ro(p, 'Pa', 3));
  setHtml('#o-u', ro(speedOf(p), 'm/s', 3));
  setHtml('#o-r', `${Math.round(mode.f)}<span class="u">Hz</span>`);
  setHtml('#o-c', !on || mute ? '—' : `${cents(100 * (m - near))}<span class="u">セント</span>`);
}
/** 波形の横軸の全体 [s] と、線がないときの横線 */
const OSC_SPAN = 0.005,
  FLAT = 'M0 50H200',
  osc = $<SVGPathElement>('#rc-osc-t');
function scope(): void {
  const w = audio.wave();
  osc.setAttribute('d', w ? oscTrace(w.x, w.fs, OSC_SPAN, 200) : FLAT);
}
const loop = frameLoop(
  (dt: number) => {
    const t = now(),
      on = blowing(),
      p = on ? breath() : 0;
    shadow.set(t, p);
    shadow.run(Math.min(dt, SHADOW_STEP));
    const { f, a } = shadow;
    figure.draw(sys, t, airOf(t, f, dt), dt);
    zoom.draw(t, f, a, p, dt);
    read(t, f, on);
    scope();
    idle = on || playing || f || figure.moving ? 0 : idle + dt;
    return idle < REST;
  },
  { maxDt: 0.05 },
);

/* 保存した値へ戻すときに onChange が動くので、loop のあとに置く */
new Toggle($('#rc-wave'), {
  onChange: (on) => {
    wave = on;
    loop.resume();
  },
});
storeToggle($('#rc-wave'));

/* ---------- MIDI 機器 ---------- */
const stack = new NoteStack(),
  /** 音域の外の鍵は、オクターブを移して鳴らす */
  into = (n: number): number =>
    n < LOW ? n + 12 * Math.ceil((LOW - n) / 12) : n > TOP ? n - 12 * Math.ceil((n - TOP) / 12) : n;
const midi = new MidiBox(
  {
    on: (n, vel) => {
      const m = into(n);
      midi.show(noteName(n), vel, m === n ? kanaOf(m) : `${kanaOf(m)}（${noteName(m)}）`);
      stack.push(n);
      press(m);
    },
    off: (n) => {
      const r = stack.release(n);
      if (r.kind === 'back') press(into(r.n));
      else if (r.kind === 'empty') release();
    },
  },
  { ready: () => audio.ready() },
);

/* ---------- 設定 ---------- */
new Choice<Sys>($('#p-sys'), (v) => {
  const m = now().m;
  sys = v;
  /* 押さえ方が運指表の音なら、同じ音の押さえ方に替える */
  if (m) fingers = table(sys)[m];
  replay();
  update();
});
new ParamGroup<'st'>([STRENGTH], (v) => {
  strength = v.st / 100;
  audio.strength(strength);
  update();
});
const room = bindRoom({
  dist: () => listen.get('dist'),
  setOff: (off, note) => listen.setOff('dist', off, note),
  setRoom: (r) => audio.setRoom(r),
});
let placed = false;
const listen = new ParamGroup<'dist'>([DIST], () => {
  if (placed) room();
});
placed = true;
room();
new ParamGroup<PlayKey>([TEMPO, outVol(VOL0)], (v, k) => {
  audio.vol(v.vol);
  if (tempo === v.tempo / 100) return;
  tempo = v.tempo / 100;
  if (playing) replay();
  else if (k) transport.refresh();
});

/* ---------- 図の準備 ---------- */
/** 図を用意する。使えなければ、図の位置にメッセージを表示する（音は鳴らせる） */
function prepare(fig: Figure | Zoom, box: HTMLElement): void {
  const msg = $('.rc-msg', box),
    tell = (s: string): void => {
      box.classList.add('nogl');
      msg.hidden = false;
      setText(msg, s);
      glNote(msg);
    },
    watch = fig.canvases.map((cv) =>
      watchGL(cv, { lost: () => tell(GL_LOST), text: tell }, { kept: () => false, stop: () => fig.stop() }),
    );
  fig.init().then(
    () => loop.resume(),
    (e: unknown) => {
      fig.stop();
      watch[0].fail(
        e,
        isUnsupportedGL(e)
          ? 'このブラウザでは WebGL2 を使えないため、図を表示できません。音は再生できます。'
          : '図を準備できませんでした。ページを再読み込みしてください。',
      );
    },
  );
}
prepare(figure, $('#rc-stage'));
prepare(zoom, $('#rc-zoom'));
new ResizeObserver(() => {
  idle = 0;
  loop.resume();
}).observe($('#rc-stage'));
update();
