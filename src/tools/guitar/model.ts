/**
 * ギターのページの物理モデル: 弦と胴のモデルを作り直し、弦とフレットごとのモードを覚えておく。
 * 弾き方の指定（弾く位置・強さ・角度）と、撥弦を音を作る部分へ渡す形（弦の共鳴・ステレオの定位）を作る
 */

import { type BodySpec, makeBody } from '@lib/acoustics/guitar/body';
import { type BodyDesc, bodyDesc, type PluckMsg, type VibSpec } from '@lib/acoustics/guitar/engine';
import {
  type Guitar,
  type Modes,
  modesOf,
  type Partner,
  type Pluck,
  type PluckSpec,
  symOf,
  toolOf,
  tuneCoupled,
} from '@lib/acoustics/guitar/model';
import { fretX, matOf, type StringSpec, setOf, stringPhys, tensionFor, tuningOf } from '@lib/acoustics/guitar/strings';
import { noteHz } from '@lib/music/note';
import type { Choice } from '@lib/ui/choice';
import { store } from '@lib/ui/store';
import type { GuitarAudio } from './audio';
import type { Neck } from './neck';
import { TEN } from './params';

/** モデルが読むページの状態と、ほかの部分の操作（client.ts が渡す） */
export interface ModelCtx {
  S: {
    readonly set: 'nylon' | 'steel';
    readonly body: 'classical' | 'dread';
    readonly specs: Record<'nylon' | 'steel', StringSpec[]>;
    readonly left: readonly number[];
    readonly mute: readonly boolean[];
    readonly last: { fret: number };
  };
  V: {
    readonly pos: number;
    readonly slant: number;
    readonly amp: number;
    readonly ang: number;
    readonly L: number;
    readonly h: number;
    readonly V: number;
    readonly dh: number;
  };
  specs: () => StringSpec[];
  audio: GuitarAudio;
  tun: Choice<string>;
  tm: Choice<'auto' | 'man'>;
  wood: Choice<string>;
  tool: Choice<string>;
  symc: Choice<string>;
  neck: () => Neck;
  player: () => { fileBox: { redraw(): void } };
  syncStrRows: () => void;
  table: () => void;
  results: () => void;
  bodyView: () => void;
  renderOut: () => void;
}

export function createModel(c: ModelCtx) {
  const {
    S,
    V,
    specs,
    audio,
    tun,
    tm,
    wood,
    tool,
    symc,
    neck,
    player,
    syncStrRows,
    table,
    results,
    bodyView,
    renderOut,
  } = c;

  let G: Guitar,
    BD: BodyDesc,
    cache = new Map<string, Modes>(),
    cacheFs = 0;
  function modes(si: number, fret: number): Modes {
    const fs = audio.fs;
    if (fs !== cacheFs) {
      cache = new Map();
      cacheFs = fs;
    }
    const k = `${si}:${fret}`;
    let m = cache.get(k);
    if (!m) {
      m = modesOf(G, si, fret, fs);
      cache.set(k, m);
    }
    return m;
  }
  /**
   * 弦 si の弾く位置（駒から） [m]。弾く位置は 3 弦と 4 弦の間の値で、傾き φ のぶん弦ごとにずらす。
   * 弦の間隔はナット 8.6 mm から駒 11.6 mm へ広がるとする
   */
  function posOf(si: number): number {
    const p = V.pos / 1000,
      L = G?.L ?? 0.65,
      sp = (8.6 + 3 * (1 - p / L)) / 1000;
    return Math.min(0.9 * L, Math.max(0.005, p + (si - 2.5) * sp * Math.tan((V.slant * Math.PI) / 180)));
  }
  const posAll = () => [0, 1, 2, 3, 4, 5].map(posOf);
  const pluckSpec = (si: number, amp = V.amp): PluckSpec => ({
    pos: posOf(si),
    amp: amp / 1000,
    width: toolOf(tool.value).w,
    soft: toolOf(tool.value).soft,
    angle: (V.ang * Math.PI) / 180,
  });
  const f64 = (a: number[]) => Float64Array.from(a);
  /**
   * 撥弦を音を作る部分へ渡す形にする。frets は弦ごとの今の押さえ方（null は鳴らさない弦）。
   * 弦の共鳴がありなら、弾いていない弦の部分音の近いモードと駒で結合する
   */
  function msgOf(si: number, m: Modes, pl: Pluck, frets: readonly (number | null)[], vib?: VibSpec): PluckMsg {
    const ps: Partner[] =
      symc.value === '1' ? frets.flatMap((f, j) => (j === si || f === null ? [] : [{ si: j, m: modes(j, f) }])) : [];
    if (!ps.length) return { si, N: m.N, w: m.w, s: m.s, f: pl.f, vib };
    const { main, sym } = symOf(G, si, pl, ps);
    return {
      si,
      N: 0,
      w: f64(main.w),
      s: f64(main.s),
      f: f64(main.fr),
      fi: f64(main.fi),
      pol: Uint8Array.from(main.pol),
      vib,
      sym: [...sym].map(([j, o]) => ({
        si: j,
        w: f64(o.w),
        s: f64(o.s),
        f: f64(o.fr),
        fi: f64(o.fi),
        pol: Uint8Array.from(o.pol),
        pan: panOf(j, frets[j] ?? 0),
      })),
    };
  }
  /** 手で弾くときの弦ごとの押さえ方（コードで鳴らさない弦は null） */
  const handFrets = () => S.left.map((f, j) => (S.mute[j] ? null : f));

  /*
   * ステレオの定位（再生だけ。−1 が左、1 が右）。物理モデルには基づかない聞こえ方の目安で、図の向き（左がヘッド、右が駒）に合わせる。
   * 低い弦をわずかに左、高い弦を右に置き、弾く点が駒に近いほど右、ネックに寄るほど左へずらす。
   * 押さえるフレットが高いほど、振動する部分が駒の側へ寄るので少し右へ。胴のモードごとの広がりは lib/acoustics/guitar/engine.ts で付ける
   */
  const strPan = (si: number) => (0.12 * (2.5 - si)) / 2.5;
  function panOf(si: number, fret: number): number {
    const L = G.L;
    return strPan(si) + (1.2 * (0.13 - posOf(si))) / L + (0.25 * fretX(L, fret)) / L;
  }
  /** フレットノイズの定位: 左手のある、すべる区間の中ほど */
  function slidePan(si: number, a: number, b: number): number {
    const L = G.L;
    return strPan(si) - 0.45 + (0.5 * (fretX(L, a) + fretX(L, b))) / 2 / L;
  }

  /** 調弦に合わせる間は、張力を音程の合う値にする（i を省くと全部） */
  function retune(i?: number): void {
    if (tm.value !== 'auto') return;
    const L = V.L / 1000,
      notes = tuningOf(tun.value).notes;
    for (const k of i === undefined ? [0, 1, 2, 3, 4, 5] : [i]) {
      const sp = specs()[k],
        T = tensionFor(stringPhys(sp), L, noteHz(notes[k]));
      sp.T = Math.min(TEN.max, Math.max(TEN.min, T));
    }
  }

  function rebuild(): void {
    const set = setOf(S.set),
      spec: BodySpec = { type: S.body, wood: wood.value, h: V.h / 1000, V: V.V / 1000, dh: V.dh / 1000 };
    G = { L: V.L / 1000, frets: set.frets, str: specs().map(stringPhys), body: makeBody(spec) };
    /* 調弦に合わせる間は、胴との結合でずれる分も補う（チューナーで合わせるのと同じ） */
    if (tm.value === 'auto') {
      const notes = tuningOf(tun.value).notes;
      specs().forEach((sp, i) => {
        sp.T = Math.min(TEN.max, Math.max(TEN.min, tuneCoupled(G, i, noteHz(notes[i]))));
      });
      G.str = specs().map(stringPhys);
    }
    cache = new Map();
    BD = bodyDesc(G.body);
    audio.setBody(BD);
    neck().setGeo({
      L: G.L,
      frets: G.frets,
      body: S.body,
      dh: spec.dh,
      d: specs().map((s) => s.d),
      wound: specs().map((s) => matOf(s.m).wound),
      nylon: S.set === 'nylon',
    });
    if (S.last.fret > G.frets) S.last.fret = 0;
    store('str', S.specs);
    syncStrRows();
    table();
    results();
    bodyView();
    renderOut();
    /* 調弦とフレットの数でギターの音域が変わるので、MIDI ファイルのパートの図と移す幅を求め直す */
    player().fileBox.redraw();
  }
  /** 図・演奏・コードが読むモデル */
  const M = {
    get G() {
      return G;
    },
    get BD() {
      return BD;
    },
  };

  return { M, modes, posOf, posAll, pluckSpec, msgOf, handFrets, panOf, slidePan, retune, rebuild };
}
