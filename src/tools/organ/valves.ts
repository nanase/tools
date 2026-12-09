/**
 * オルガンのページの鍵と弁: 押している鍵ごとに、入っているストップの管の弁を開け閉めする。
 * 手で押した鍵と曲の鍵は、鍵ごとに押している数を数え、押したときに弁を開いた管を覚えておいて、その管の弁を閉じる
 */

import type { OrganAudio } from './audio';
import type { PipeMsg } from './engine';
import type { Div } from './score';
import { STOPS } from './stops';

/** 押している鍵 1 つ（鍵盤と鍵ごと） */
export interface Held {
  div: Div;
  key: number;
  /** 押している数（手と曲の音、曲の中で重なる同じ鍵の音） */
  n: number;
  /** 弁を開いた時刻（AudioContext の時刻。0 ならすぐ） */
  at: number;
  /** 弁を開いた管の番号（ストップ → 列） */
  ids: Map<string, string[]>;
}
export const keyOf = (d: Div, k: number) => `${d}:${k}`;
export const splitKey = (s: string): [Div, number] => {
  const i = s.indexOf(':');
  return [s.slice(0, i) as Div, Number(s.slice(i + 1))];
};

/** 弁が読むページの状態と、ほかの部分の操作（client.ts が渡す） */
export interface ValvesCtx {
  audio: OrganAudio;
  /** 入っているストップ */
  on: ReadonlySet<string>;
  msgsOf: (id: string, k: number) => PipeMsg[];
  sourcesOf: (d: Div) => Div[];
}

export function createValves(c: ValvesCtx) {
  const { audio, on, msgsOf, sourcesOf } = c;

  const held = new Map<string, Held>();
  /**
   * 弁を開いている管（管の番号 → 開けている鍵の数と、弁を開いた時刻）。カプラーで、同じ管を 2 つの鍵盤の鍵が開けることがある
   */
  const pipes = new Map<string, { n: number; at: number }>();
  /**
   * 押している鍵 h の、ストップ id の管の弁を開く（調律がまだなら開かず、調律が届いたときに開く）。ほかの鍵が開けている管は、
   * 数を足すだけ（こちらのほうが早く開くなら、その時刻にも開く）
   */
  function openStop(h: Held, id: string, at: number): void {
    const m = msgsOf(id, h.key);
    if (!m.length || h.ids.has(id)) return;
    h.ids.set(
      id,
      m.map((x) => x.id),
    );
    const send = m.filter((x) => {
      const c = pipes.get(x.id);
      if (!c) {
        pipes.set(x.id, { n: 1, at });
        return true;
      }
      c.n++;
      if (at >= c.at) return false;
      c.at = at;
      return true;
    });
    audio.on(send, at);
  }
  /** 押している鍵 h の、ストップ id の管の弁を閉じる（ほかの鍵が開けていない管だけ。弁を開く前なら、開いた時刻に） */
  function closeStop(h: Held, id: string, at: number): void {
    closePipes(h.ids.get(id) ?? [], at);
    h.ids.delete(id);
  }
  function closePipes(ids: string[], at: number): void {
    const out: [string, number][] = [];
    for (const x of ids) {
      const c = pipes.get(x);
      if (!c || --c.n > 0) continue;
      pipes.delete(x);
      out.push([x, Math.max(at, c.at)]);
    }
    /* 閉じる時刻ごとにまとめて送る */
    const byAt = new Map<number, string[]>();
    for (const [x, t] of out) byAt.set(t, [...(byAt.get(t) ?? []), x]);
    for (const [t, xs] of byAt) audio.off(xs, t);
  }
  /** 鍵を押す（at は AudioContext の時刻。0 ならすぐ）。押している数が 0 から 1 になったら、入っているストップの弁を開く */
  function keyOn(d: Div, k: number, at: number): void {
    const key = keyOf(d, k),
      cur = held.get(key);
    if (cur) {
      cur.n++;
      return;
    }
    const h: Held = { div: d, key: k, n: 1, at, ids: new Map() },
      src = sourcesOf(d);
    held.set(key, h);
    for (const s of STOPS) if (src.includes(s.div) && on.has(s.id)) openStop(h, s.id, at);
  }
  /** 鍵を離す。押している数が 0 になったら、押したときに開いた管の弁を閉じる（弁を開く前なら、開いた時刻に閉じる） */
  function keyOff(d: Div, k: number, at: number): void {
    const key = keyOf(d, k),
      h = held.get(key);
    if (!h || --h.n > 0) return;
    held.delete(key);
    closePipes([...h.ids.values()].flat(), Math.max(at, h.at));
  }

  return { held, pipes, openStop, closeStop, keyOn, keyOff };
}
