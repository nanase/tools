/**
 * 楽器のページの演奏の予約（PlayClock）が、各ページの tick() にあった予約の骨組みと同じ予約列を作ること。
 * 下の old* は、まとめる前の各ページの文をそのまま写したもの。全曲を、テンポの変更・タイマの止まり・
 * 画面が隠れている間・消音の巻き戻し・一時停止と再開を含めて動かし、予約したイベント・時刻・表示の時刻を toBe で比べる
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlayClock } from '../../src/lib/music/play-clock';
import { TempoMap } from '../../src/lib/music/tempo';
import { setPerfSource } from '../../src/lib/num/clock';
import { mulberry32 } from '../../src/lib/num/rng';
import { PIECES as FM_PIECES } from '../../src/tools/fm-synth/score';
import { PIECES as GUITAR_PIECES } from '../../src/tools/guitar/score';
import { PIECES as ORGAN_PIECES } from '../../src/tools/organ/score';
import { eventsFrom, PIECES as PIANO_PIECES, type PlayEv, playEvents } from '../../src/tools/piano/score';

afterEach(() => {
  setPerfSource(null);
  vi.unstubAllGlobals();
});

/** 予約のイベント。jit は時刻の揺らぎ [s]、on は揺らぎを足すイベントか（ピアノは打鍵だけ） */
interface Ev {
  b: number;
  jit: number;
  on: boolean;
}
/** 揺らぎの扱い: none は揺らぎなし（オルガン・FM 音源）、at は鳴らす時刻だけ（ピアノ）、due は予約する時も（ギター） */
type Mode = 'none' | 'at' | 'due';

type Fire = (e: Ev, at: number, toPerf: (a: number) => number) => void;
/** 比べる 2 つの実装に共通の操作 */
interface Engine {
  tick(an: number, spb: number, fire: Fire): void;
  tau(an: number): number;
  rewind(an: number): void;
  readonly done: boolean;
  /** 対応の状態（at0・τ0・1 拍の秒数・予約を済ませた先・次の番号） */
  state(): number[];
}

/* ---------- まとめる前の各ページの文のコピー ---------- */
const AHEAD = 0.3;
const nowS = () => perfNowMs / 1000;
let perfNowMs = 0;
/** lib/music/auto-pause.ts の lookahead と同じ */
const lookahead = (s: number): number => (document.hidden ? Math.max(s, 2) : s);

/** piano・organ・fm-synth・fm-synthesizer の Play と atOf・beatOf（ギターは τ0 を b0 と呼び、拍がすでに τ） */
class Old implements Engine {
  i = 0;
  at0: number;
  until: number;
  constructor(
    readonly ev: Ev[],
    private readonly tm: { tau(b: number): number },
    public tau0: number,
    now: number,
    lead: number,
    public spb: number,
    private readonly mode: Mode,
  ) {
    this.at0 = now + lead;
    this.until = now + AHEAD;
  }
  private atOf(b: number) {
    return this.at0 + (this.tm.tau(b) - this.tau0) * this.spb;
  }
  tau(an: number) {
    return this.tau0 + Math.max(0, an - this.at0) / this.spb;
  }
  get done() {
    return this.i >= this.ev.length;
  }
  state() {
    return [this.at0, this.tau0, this.spb, this.until, this.i];
  }
  rewind(an: number) {
    if (this.mode === 'due')
      while (this.i > 0 && this.atOf(this.ev[this.i - 1].b) + this.ev[this.i - 1].jit >= an) this.i--;
    else while (this.i > 0 && this.atOf(this.ev[this.i - 1].b) >= an) this.i--;
    this.until = an;
  }
  tick(an: number, spb: number, fire: Fire) {
    const ahead = lookahead(AHEAD);
    if (an > this.until) this.at0 += an - this.until;
    this.until = Math.max(this.until, an + ahead);
    if (spb !== this.spb) {
      this.tau0 += Math.max(0, an - this.at0) / this.spb;
      this.at0 = Math.max(an, this.at0);
      this.spb = spb;
    }
    const toPerf = (a: number) => nowS() + (a - an);
    if (this.mode === 'due')
      while (this.i < this.ev.length && this.atOf(this.ev[this.i].b) + this.ev[this.i].jit < an + ahead) {
        const e = this.ev[this.i++],
          at = Math.max(an, this.atOf(e.b) + e.jit);
        fire(e, at, toPerf);
      }
    else if (this.mode === 'at')
      while (this.i < this.ev.length && this.atOf(this.ev[this.i].b) < an + ahead) {
        const e = this.ev[this.i++],
          at = Math.max(an, this.atOf(e.b) + (e.on ? e.jit : 0));
        fire(e, at, toPerf);
      }
    else
      while (this.i < this.ev.length && this.atOf(this.ev[this.i].b) < an + ahead) {
        const e = this.ev[this.i++],
          at = Math.max(an, this.atOf(e.b));
        fire(e, at, toPerf);
      }
  }
}

/** PlayClock を同じ操作で包む */
function fresh(
  ev: Ev[],
  tm: { tau(b: number): number },
  tau0: number,
  now: number,
  lead: number,
  spb: number,
  mode: Mode,
): Engine {
  const c = new PlayClock<Ev>({
    ev,
    tauOf: (b) => tm.tau(b),
    tau0,
    now,
    lead,
    ahead: AHEAD,
    spb,
    jit: mode === 'due' ? (e) => e.jit : mode === 'at' ? (e) => (e.on ? e.jit : 0) : undefined,
    jitDue: mode === 'due',
  });
  return {
    tick: (an, s, f) => c.tick(an, s, f),
    tau: (an) => c.tau(an),
    rewind: (an) => c.rewind(an),
    get done() {
      return c.done;
    },
    state: () => [c.at0, c.tau0, c.spb, c.until, c.i],
  };
}

type Make = typeof fresh;

/** 1 曲の材料。from(b0) は拍 b0 から弾くときのイベント */
interface Case {
  name: string;
  tm: { tau(b: number): number; beat(t: number): number };
  bpm: number;
  last: number;
  from: (b0: number) => Ev[];
  mode: Mode;
}

/**
 * 1 曲を動かして、予約したもの・対応の状態・位置を 1 行ずつ書く。
 * テンポを途中で 2 回変え、タイマが止まる間・画面が隠れている間・消音を挟み、途中で一時停止して止めた拍から再開する
 */
function run(c: Case, make: Make, tempo: number): string[] {
  const log: string[] = [],
    r = mulberry32(c.last * 1000 + tempo),
    hidden = { v: false };
  vi.stubGlobal('document', {
    get hidden() {
      return hidden.v;
    },
  });
  setPerfSource(() => perfNowMs);
  let an = 10,
    tp = tempo,
    b0 = 0,
    pass = 0;
  const spbOf = () => 60 / (c.bpm * (tp / 100));
  while (pass < 2) {
    const e0 = c.from(b0),
      idx = new Map(e0.map((e, i) => [e, i])),
      p = make(e0, c.tm, c.tm.tau(b0), an, 0.15 + 0.05 * pass, spbOf(), c.mode),
      fire: Fire = (e, at, toPerf) => log.push(`${idx.get(e)} ${at} ${toPerf(at)}`);
    let n = 0;
    for (;;) {
      n++;
      /* タイマの間隔（40 ms 前後、ときどき止まる） */
      an += n % 97 === 0 ? 1.3 : 0.04 + (r() - 0.5) * 0.01;
      perfNowMs = an * 1000 + 777.125 + r();
      if (n === 50) tp = tempo * 1.37;
      if (n === 400) tp = tempo * 0.61;
      hidden.v = n >= 200 && n < 260;
      if (n % 151 === 0) {
        p.rewind(an);
        log.push(`rewind ${p.state().join(' ')}`);
      }
      p.tick(an, spbOf(), fire);
      const beat = c.tm.beat(p.tau(an));
      log.push(`${p.state().join(' ')} ${beat}`);
      if (pass === 0 && n === 700) {
        b0 = Math.min(c.last, beat);
        log.push(`pause ${b0}`);
        break;
      }
      if (p.done && beat > c.last + 2) break;
    }
    pass++;
    if (pass === 1 && b0 >= c.last) break;
    tp = tempo * 1.5;
  }
  return log;
}

/** 曲の音から、音の始まりと終わりのイベントを作る（同じ拍では終わりが先） */
function noteEvents(notes: readonly { t: number; d: number }[], jit: (i: number) => number): Ev[] {
  const ev: Ev[] = [];
  notes.forEach((x, i) => {
    ev.push({ b: x.t, jit: jit(i), on: true }, { b: x.t + Math.max(x.d * 0.95, x.d - 0.06), jit: 0, on: false });
  });
  return ev.sort((a, b) => a.b - b.b || +a.on - +b.on);
}
const after = (ev: Ev[], b0: number) => ev.filter((e) => e.b >= b0 - 1e-6);
const endOf = (notes: readonly { t: number; d: number }[]) => Math.max(...notes.map((x) => x.t + x.d));

/** すべての曲の材料 */
async function cases(): Promise<Case[]> {
  const out: Case[] = [];
  for (const pc of PIANO_PIECES) {
    const d = await pc.load(),
      tm = new TempoMap(d.tempo),
      all = playEvents(pc, d.notes, 2, 'auto', d.pedal),
      toEv = (e: PlayEv): Ev => ({ b: e.b, jit: e.type === 'on' ? e.jit : 0, on: e.type === 'on' });
    out.push({
      name: `ピアノ ${pc.v}`,
      tm,
      bpm: pc.bpm,
      last: endOf(d.notes),
      from: (b0) => eventsFrom(all, b0).ev.map(toEv),
      mode: 'at',
    });
  }
  for (const pc of ORGAN_PIECES) {
    const d = await pc.load(),
      tm = new TempoMap(pc.tempoMap.length ? pc.tempoMap : d.tempo),
      all = noteEvents(d.notes, () => 0);
    out.push({
      name: `オルガン ${pc.v}`,
      tm,
      bpm: pc.bpm,
      last: endOf(d.notes),
      from: (b0) => after(all, b0),
      mode: 'none',
    });
  }
  for (const pc of FM_PIECES) {
    const d = await pc.load(),
      tm = new TempoMap(d.tempo),
      all = noteEvents(d.notes, () => 0);
    out.push({
      name: `FM 音源 ${pc.v}`,
      tm,
      bpm: pc.bpm,
      last: endOf(d.notes),
      from: (b0) => after(all, b0),
      mode: 'none',
    });
  }
  /* ギターのイベントの拍は τ（拍から時刻へは τ をそのまま使う） */
  for (const pc of GUITAR_PIECES) {
    const d = (await pc.load?.()) ?? { notes: pc.notes, tempo: [] },
      tm = new TempoMap(d.tempo),
      r = mulberry32(7),
      all = noteEvents(
        d.notes.map((x) => ({ t: tm.tau(x.t), d: tm.tau(x.t + x.d) - tm.tau(x.t) })),
        () => (r() - 0.5) * 0.012,
      );
    out.push({
      name: `ギター ${pc.v}`,
      tm: { tau: (b) => b, beat: (t) => t },
      bpm: pc.bpm,
      last: Math.max(...all.map((e) => e.b)),
      from: (b0) => after(all, b0),
      mode: 'due',
    });
  }
  return out;
}

const make =
  (mode: Mode): Make =>
  (ev, tm, tau0, now, lead, spb) =>
    new Old(ev, tm, tau0, now, lead, spb, mode);

describe('演奏の予約', () => {
  it('全曲で、まとめる前と同じ予約列になる（テンポ 100 %・55 %・180 %）', async () => {
    const all = await cases();
    expect(all.length).toBeGreaterThan(40);
    for (const c of all)
      for (const tempo of [100, 55, 180]) {
        const a = run(c, (...x) => make(c.mode)(...x), tempo),
          b = run(c, fresh, tempo);
        expect(a.length, `${c.name} ${tempo} %`).toBeGreaterThan(100);
        expect(b.join('\n'), `${c.name} ${tempo} %`).toBe(a.join('\n'));
      }
  });

  it('揺らぎを予約する時にも使うかで、予約の順が変わる（ギターとピアノの違いを残している）', () => {
    const ev: Ev[] = [
        { b: 0, jit: 0.05, on: true },
        { b: 0.1, jit: 0, on: true },
      ],
      tm = { tau: (b: number) => b },
      fire = (out: number[]) => (e: Ev) => out.push(ev.indexOf(e));
    setPerfSource(() => 0);
    vi.stubGlobal('document', { hidden: false });
    const at: number[] = [],
      due: number[] = [];
    /* 今の時刻 0、待ち 0、1 拍 1 秒。先に予約する範囲は 0.3 秒の手前まで */
    new PlayClock<Ev>({ ev, tauOf: tm.tau, tau0: 0, now: 0, lead: 0.26, ahead: AHEAD, spb: 1, jit: (e) => e.jit }).tick(
      0,
      1,
      fire(at),
    );
    new PlayClock<Ev>({
      ev,
      tauOf: tm.tau,
      tau0: 0,
      now: 0,
      lead: 0.26,
      ahead: AHEAD,
      spb: 1,
      jit: (e) => e.jit,
      jitDue: true,
    }).tick(0, 1, fire(due));
    expect(at).toEqual([0]);
    expect(due).toEqual([]);
  });
});
