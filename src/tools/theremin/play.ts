/**
 * 操作パネルの位置（高さ・大きさ）から両手の位置を決め、その手の位置から音を計算して鳴らす。
 * 映像・しくみの図・音は、いつも同じ手の位置から求める
 */
import { noteHz } from '@lib/music/note';
import { clamp } from '@lib/num/clamp';
import { nowS } from '@lib/num/clock';
import { RM } from '@lib/ui/motion';
import { chordAt, drone } from './chords';
import { loud, Tuning } from './field';
import { Guide } from './guide';
import { SONGS, type Song } from './songs';
import { Tone } from './tone';

export interface Pose {
  /** 右手とアンテナの距離 [cm] */
  x: number;
  /** 左手の、輪からの高さ [cm] */
  h: number;
}
/** 音の跡を残す時間 [s] */
export const TRAIL = 0.8;
/** 音が出ない下の端 */
export const FLOOR = 0.07;
export const levelOf = (v: number): number => Math.max(0, (v - FLOOR) / (1 - FLOOR)) ** 1.1;
/** 大きさから左手の高さ [cm] */
const heightOf = (l: number): number => {
  if (l <= 0.002) return 5.5;
  let a = 7.6,
    b = 26;
  for (let i = 0; i < 18; i++) {
    const m = (a + b) / 2;
    if (loud(m) < l) a = m;
    else b = m;
  }
  return b;
};
const ease = (k: number): number => k * k * (3 - 2 * k);

/** 演奏の記録の 1 コマ。音そのものではなく手の動きを残すので、聴き直すときに音色や伴奏を替えられる */
interface Frame {
  t: number;
  m: number;
  v: number;
  on: boolean;
  /** 次の音・いまの音の番号と、いまの音の長さの目安の割合 */
  i: number;
  cur: number;
  k: number;
  /** 同じ高さの音へ移った */
  cut: boolean;
}
/** 記録の長さの上限 [s] と、残しておく無音の長さ [s] */
const MAX_REC = 300,
  GAP = 0.8;
export type Backing = 'none' | 'drone' | 'chord';

export class Perf {
  readonly tune = new Tuning();
  readonly tone = new Tone();
  readonly guide = new Guide();
  song: Song | null = SONGS[0];
  /** パネルの上の位置。高さは MIDI の番号、大きさは 0〜1 */
  at = { m: 60, v: 0.6 };
  on = false;
  /** 合った高さへ寄せる */
  assist = true;
  /** 合ったとみなす幅。パネルの広さで決める */
  tol = 0.5;
  tv = 0.09;
  touched = false;
  /** 矢印キーで位置を選んでいる。押していない間もパネルに位置を出す */
  aim = false;
  /** 音の高さ（寄せた後）と、パネルに出す位置 */
  m = 60;
  shown = { m: 60, v: 0.3, on: false };
  trail: { m: number; v: number; t: number; on: boolean }[] = [];
  /** デモ演奏を鳴らしている位置 [拍]。鳴らしていなければ −1 */
  demo = -1;
  /** 聴き直しの位置 [s]。鳴らしていなければ −1 */
  replay = -1;
  /** 演奏の記録 */
  rec: Frame[] = [];
  backing: Backing = 'none';
  /** ビブラートの深さ（片側）[セント] */
  vib = 0;
  private quiet = 0;
  /** 音を離してからの時間 [s]。伴奏は、短く離しただけなら続ける */
  private hush = 9;
  private heard = false;
  private at0 = 0;
  /** ビブラート: 続けて鳴っている・高さが落ち着いてからの時間 [s]・ならした速さ [半音/秒]・揺れの位置 [周期] */
  private steady = false;
  private calm = 0;
  private speed = 0;
  private phase = 0;
  private prevM = 60;
  pose: Pose = { x: 20, h: 5.5 };
  /** 映像の手。跳んだときに滑らかに追いつかせる */
  body: Pose = { x: 20, h: 5.5 };
  private born = nowS();
  private dip = 0;
  private amp = 0;

  constructor() {
    this.pick(SONGS[0].id);
    this.tone.onLost = () => this.halt();
    this.tone.held = () => this.on || this.auto;
  }
  /** 演奏もデモ演奏も止めて、音をすぐに消す */
  halt(): void {
    this.release();
    this.stopDemo();
    this.tone.mute();
    /* 画面に戻ったときに、伴奏や音が少しだけ鳴るのを防ぐ */
    this.hush = 9;
    this.amp = 0;
  }
  /** 音を出せる状態か。出せなくても、図の動きは続ける */
  sound = true;
  private open(): void {
    this.sound = this.tone.open();
  }
  /** 鳴り終わって、画面を描くほかにすることがない */
  get still(): boolean {
    return !this.on && !this.auto && this.hush > 1;
  }
  pick(id: string): void {
    this.song = SONGS.find((s) => s.id === id) ?? null;
    this.stopDemo();
    this.guide.load(this.song);
    this.at.m = clamp(this.at.m, this.guide.lo, this.guide.hi);
    this.trail = [];
    this.rec = [];
  }
  press(m: number, v: number): void {
    this.stopDemo();
    this.touched = true;
    this.open();
    /* 弾き終えた後にもう一度押したら、最初の音から */
    if (this.guide.done) this.guide.jump(0);
    /* 曲の最初から弾くときと、自由に弾いて聴き直した後は、記録を取り直す */
    if (this.guide.notes.length ? this.guide.i === 0 : this.heard) this.rec = [];
    this.heard = false;
    if (!this.on) this.amp = 0;
    this.on = true;
    this.at = { m, v };
  }
  drag(m: number, v: number): void {
    if (this.on) this.at = { m, v };
  }
  /** 押さずに位置だけを動かす（矢印キー）。fine なら半音にそろえない */
  nudge(dm: number, dv: number, fine: boolean): void {
    const { lo, hi } = this.guide;
    this.stopDemo();
    this.touched = this.aim = true;
    this.at = { m: clamp((fine ? this.at.m : Math.round(this.at.m)) + dm, lo, hi), v: clamp(this.at.v + dv, 0.1, 1) };
  }
  release(): void {
    this.on = false;
  }
  get beats(): number {
    const n = this.guide.notes.at(-1);
    return n ? n.at + n.b : 0;
  }
  /** デモ演奏か聴き直しを鳴らしている */
  get auto(): boolean {
    return this.demo >= 0 || this.replay >= 0;
  }
  play(on: boolean): void {
    this.stopDemo();
    if (!on || !this.song) return;
    this.open();
    this.release();
    this.touched = true;
    this.demo = 0;
  }
  /** 聴き直せる長さの演奏が残っている */
  get canReplay(): boolean {
    return this.rec.length > 20;
  }
  listen(on: boolean): void {
    this.stopDemo();
    if (!on || !this.canReplay) return;
    this.open();
    this.release();
    this.heard = true;
    this.at0 = 0;
    this.replay = this.rec[0].t;
  }
  stopDemo(): void {
    this.demo = -1;
    this.replay = -1;
  }
  /** 聴き直しの、いまのコマ */
  private get frame(): Frame {
    const { rec } = this;
    while (this.at0 < rec.length - 1 && rec[this.at0 + 1].t <= this.replay) this.at0++;
    return rec[this.at0];
  }
  /** デモ演奏か聴き直しの、いまの音の番号と、長さの目安の割合 */
  get now(): { i: number; k: number } {
    const n = this.guide.notes;
    if (this.demo >= 0) {
      const i = this.demoAt;
      return { i, k: i < 0 ? 0 : (this.demo - n[i].at) / n[i].b };
    }
    const f = this.frame;
    return { i: Math.max(0, f.cur >= 0 ? f.cur : f.i - 1), k: f.cur >= 0 ? f.k : 0 };
  }
  /** デモ演奏の、いまの音の番号 */
  get demoAt(): number {
    return this.demo < 0 ? -1 : this.guide.notes.findIndex((n) => this.demo < n.at + n.b);
  }
  /** デモ演奏の手の位置 */
  private demoPos(): { m: number; v: number; on: boolean } {
    const { notes } = this.guide,
      i = this.demoAt,
      n = notes[i],
      nx = notes[i + 1],
      s = 60 / (this.song?.bpm ?? 60),
      d = (this.demo - n.at) * s,
      left = (n.at + n.b - this.demo) * s;
    if (d < 0) return { m: n.m, v: 0, on: false };
    let m = n.m,
      v = n.v;
    if (nx && left < 0.1) {
      const k = ease(1 - left / 0.1);
      m += (nx.m - m) * k;
      v = nx.same ? 0.12 : v + (nx.v - v) * k;
    }
    if (d < 0.05 && n.same) v = 0.12 + (n.v - 0.12) * (d / 0.05);
    m += 0.22 * Math.sin(2 * Math.PI * 5.6 * d) * Math.min(1, Math.max(0, (d - 0.3) / 0.4)) * Math.min(1, left / 0.15);
    if (!nx && left < 0.25) v *= left / 0.25;
    return { m, v, on: true };
  }
  /** 触る前の案内の動き。最初の丸へ指を置いて見せる（音は出さず、ガイドも進めない） */
  private ghost(now: number): { m: number; v: number; on: boolean } {
    const n = this.guide.next,
      u = RM.matches ? 0.6 : ((now - this.born) % 3.6) / 3.6,
      k = ease(Math.min(1, u / 0.42));
    if (!n) return { m: this.at.m, v: 0.3, on: false };
    return { m: Math.max(this.guide.lo, n.m - 4.5 * (1 - k)), v: n.v - 0.34 * (1 - k), on: u > 0.42 && u < 0.86 };
  }
  /** 1 コマ進める。dt は前のコマからの時間 [s] */
  step(dt: number): void {
    const now = nowS(),
      { guide: G } = this;
    let to: { m: number; v: number; on: boolean };
    if (this.demo >= 0) {
      this.demo += (dt * (this.song?.bpm ?? 60)) / 60;
      if (this.demo >= this.beats) this.stopDemo();
    }
    if (this.replay >= 0) {
      this.replay += dt;
      if (this.replay > (this.rec.at(-1)?.t ?? 0)) this.stopDemo();
    }
    if (this.demo >= 0) to = this.demoPos();
    else if (this.replay >= 0) {
      const f = this.frame;
      to = { m: f.m, v: f.v, on: f.on };
      if (f.cut && now - this.dip > 0.2) this.dip = now;
    } else if (!this.touched) to = this.ghost(now);
    else {
      to = { ...this.at, on: this.on };
      const cut =
        !!G.notes.length &&
        G.step(dt, this.on && levelOf(this.at.v) > 0.01, this.at.m, this.at.v, this.tol, this.tv) &&
        G.slid;
      if (cut) this.dip = now;
      this.note(dt, cut);
    }
    this.shown = to;
    this.m = (this.touched && !this.auto ? this.pull(to.m) : to.m) + (this.demo >= 0 ? 0 : this.shake(dt, to));
    this.hush = to.on ? 0 : this.hush + dt;
    this.back(this.hush < 0.3);
    /* 同じ高さの音へ上下に動かして移ったときは、左手で音を一瞬だけ切る */
    const gate = now - this.dip < 0.07 ? 0 : 1,
      want = to.on ? levelOf(to.v) * gate : 0;
    this.amp += (want - this.amp) * (1 - Math.exp(-dt / (want > this.amp ? 0.018 : 0.03)));
    const ring = this.touched || this.auto;
    if (to.on || !ring) this.pose.x = this.tune.dist(noteHz(this.m));
    this.pose.h = heightOf(this.amp);
    this.tone.set(this.hz, ring ? this.level : 0);
    const k = 1 - Math.exp(-dt / (this.auto ? 0.02 : 0.045));
    this.body = {
      x: this.body.x + (this.pose.x - this.body.x) * k,
      h: this.body.h + (this.pose.h - this.body.h) * (k * 0.8),
    };
    if (ring) this.trail.push({ m: this.m, v: to.v, t: now, on: to.on });
    while (this.trail.length && now - this.trail[0].t > TRAIL) this.trail.shift();
  }
  /** 演奏を記録する。長い無音は縮める */
  private note(dt: number, cut: boolean): void {
    const { rec, guide: G } = this;
    this.quiet = this.on ? 0 : this.quiet + dt;
    if ((!rec.length && !this.on) || this.quiet > GAP) return;
    const t = (rec.at(-1)?.t ?? 0) + dt,
      c = G.notes[G.cur];
    if (t - (rec[0]?.t ?? 0) > MAX_REC) {
      if (this.song) return;
      rec.shift();
    }
    rec.push({
      t,
      m: this.pull(this.at.m),
      v: this.at.v,
      on: this.on,
      i: G.i,
      cur: G.cur,
      k: c ? G.age / (c.b * G.spb) : 0,
      cut,
    });
  }
  /**
   * 自動のビブラート。高さが落ち着いてから、ゆっくり深くする [半音]。
   * 指の細かいぶれで揺れが途切れないように、動く速さをならし、深さは少しずつ戻す
   */
  private shake(dt: number, to: { m: number; on: boolean }): number {
    if (!to.on) {
      this.steady = false;
      return 0;
    }
    if (!this.steady) {
      this.steady = true;
      this.calm = this.speed = this.phase = 0;
      this.prevM = to.m;
    }
    const v = Math.abs(to.m - this.prevM) / Math.max(dt, 0.004);
    this.prevM = to.m;
    this.speed += (v - this.speed) * (1 - Math.exp(-dt / 0.08));
    this.calm = clamp(this.calm + (this.speed < 5 ? dt : -4 * dt), 0, 0.47);
    this.phase += dt * 5.6;
    return (this.vib / 100) * Math.sin(2 * Math.PI * this.phase) * ease(clamp((this.calm - 0.12) / 0.35, 0, 1));
  }
  /** 伴奏。和音は、弾く人が次の音へ進んだときだけ替わる */
  private back(on: boolean): void {
    this.tone.chord(on && this.touched ? this.harmony() : null);
  }
  private harmony(): number[] | null {
    const { guide: G, song } = this;
    if (this.backing === 'none') return null;
    if (this.backing === 'drone' || !song) return drone(song?.id);
    const i = this.auto ? this.now.i : Math.max(0, G.cur >= 0 ? G.cur : G.i - 1);
    return chordAt(song.id, G.notes[Math.min(i, G.notes.length - 1)].at);
  }
  /** ガイドの音の近くでは、音の高さを真ん中へ寄せる */
  private pull(m: number): number {
    const { guide: G, tol } = this;
    if (!this.assist || !G.notes.length) return m;
    let best = m,
      d = 1e9;
    for (const n of [G.notes[G.cur], G.next])
      if (n && Math.abs(m - n.m) < d) {
        d = Math.abs(m - n.m);
        best = n.m;
      }
    const e = d / (tol * 1.25);
    return e >= 1 ? m : best + (m - best) * (0.15 + 0.85 * e ** 3);
  }
  /** テルミンの音が出ている */
  get sounding(): boolean {
    return (this.touched || this.auto) && this.level > 0.01;
  }
  get hz(): number {
    return this.tune.beat(this.pose.x);
  }
  get level(): number {
    return loud(this.pose.h);
  }
}
