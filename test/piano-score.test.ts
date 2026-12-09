import { describe, expect, it } from 'vitest';
import { boardDesc, Engine } from '../src/lib/acoustics/piano/engine';
import { NO_DAMPER, strikeKey } from '../src/lib/acoustics/piano/model';
import { KEY_HI, KEY_LO } from '../src/lib/acoustics/piano/strings';
import { barStarts } from '../src/lib/music/bars';
import { dynamics } from '../src/lib/music/expression';
import { parse } from '../src/lib/num/parse';
import { ripRadius, ripTime } from '../src/tools/piano/keys';
import {
  eventsFrom,
  PIECES,
  type PlayEv,
  pedalPoints,
  pieceOf,
  playEvents,
  TempoMap,
  tempoOf,
  voicing,
} from '../src/tools/piano/score';
import { FS } from './helpers/audio';
import { P } from './piano-helpers';

describe('曲のベロシティとペダル', () => {
  it('和音の最も高い右手の音を強く、間の音を弱くする', () => {
    const k = voicing([
      { t: 0, d: 1, n: 48, h: 1 },
      { t: 0, d: 1, n: 60, h: 0 },
      { t: 0, d: 1, n: 64, h: 0 },
      { t: 0, d: 1, n: 67, h: 0 },
    ]);
    expect(k[3]).toBeGreaterThan(k[1]);
    expect(k[0]).toBeGreaterThan(k[2]);
  });
  it('楽譜のベロシティは、曲の中央の値を 1 として、比を縮めた倍率にする。ベロシティのない曲は null', () => {
    const n = (v?: number) => ({ t: 0, d: 1, n: 60, h: 0, ...(v === undefined ? {} : { v }) });
    expect(dynamics([n(), n()])).toBeNull();
    const k = dynamics([n(62), n(62), n(62), n(95), n(123)]) as Float64Array;
    expect(k[0]).toBe(1);
    expect(k[3]).toBeGreaterThan(1.5);
    expect(k[4]).toBeGreaterThan(k[3]);
    /* pp（62）と f（95）の打鍵の速さの比は、強弱の目安（0.8 と 4 m/s）の 5 倍より小さい */
    expect(k[3]).toBeLessThan(2.5);
  });
  it('ジムノペディにはすべての音にベロシティがあり、自動の打鍵の速さは旋律の f で大きく、範囲に収まる', async () => {
    for (const p of PIECES) {
      const { notes } = await p.load(),
        has = notes.filter((x) => x.v !== undefined).length;
      /* ベロシティは、ある曲ではすべての音にある（ジムノペディのほか、MIDI を編集して強弱を付けた曲） */
      expect([0, notes.length]).toContain(has);
      if (p.v.startsWith('gymno')) expect(has).toBe(notes.length);
      const vs = playEvents(p, notes, 2.5, 'auto').flatMap((e) => (e.type === 'on' ? [e.v] : []));
      expect(Math.min(...vs)).toBeGreaterThanOrEqual(0.3);
      expect(Math.max(...vs)).toBeLessThanOrEqual(7);
      if (p.v === 'gymno2') expect(Math.max(...vs) / Math.min(...vs)).toBeGreaterThan(3);
    }
  });
  it('輪の大きさはハンマーの速さとともに増え、pp は mf の半分より小さく、ff は mf の 1.4 倍より小さい', () => {
    for (const [a, b] of [
      [0.3, 0.8],
      [0.8, 1.5],
      [1.5, 2.5],
      [2.5, 4],
      [4, 7],
    ])
      expect(ripRadius(b)).toBeGreaterThan(ripRadius(a));
    expect(ripRadius(0.8) / ripRadius(2.5)).toBeLessThan(0.5);
    expect(ripRadius(6) / ripRadius(2.5)).toBeLessThan(1.4);
  });
  it('輪は強い音ほど長く続き、ff は mf の 1.5 倍より長い。最も弱い音でも 0.25 s は続く', () => {
    for (const [a, b] of [
      [0.8, 1.5],
      [1.5, 2.5],
      [2.5, 4],
      [4, 7],
    ])
      expect(ripTime(b)).toBeGreaterThan(ripTime(a));
    expect(ripTime(2.5)).toBeCloseTo(0.6, 12);
    expect(ripTime(6) / ripTime(2.5)).toBeGreaterThan(1.5);
    expect(ripTime(0.3)).toBe(0.25);
  });
  it('低音の音名が変わる拍で踏みかえる', () => {
    const pts = pedalPoints([
      { t: 0, d: 4, n: 36, h: 1 },
      { t: 0, d: 1, n: 60, h: 0 },
      { t: 1, d: 1, n: 64, h: 0 },
      { t: 4, d: 4, n: 43, h: 1 },
      { t: 8, d: 4, n: 43, h: 1 },
      { t: 12, d: 4, n: 41, h: 1 },
    ]);
    expect(pts).toEqual([0, 4, 12]);
  });
  it('演奏の記録のペダルがある曲（ブゾーニ編のシャコンヌ）は、自動のとき記録のとおりに踏み、踏む・踏まないは今までどおり', async () => {
    const pc = pieceOf('chaconne'),
      { notes, pedal } = await pc.load(),
      ons = (m: 'auto' | 'on' | 'off') =>
        playEvents(pc, notes, 2.5, m, pedal).filter((e) => e.type === 'pedal' && e.on).length;
    expect(pedal?.length).toBeGreaterThan(1000);
    expect(ons('auto')).toBe(pedal?.filter((x) => x[1] === 1).length);
    expect(ons('on')).toBe(1);
    expect(ons('off')).toBe(0);
  });
  it('単位: 速さ m/s・セント', () => {
    expect(parse('2.5m/s', 'm/s')).toBe(2.5);
    expect(parse('1.5セント', 'セント')).toBe(1.5);
    expect(parse('2cents', 'セント')).toBe(2);
  });
  it('テンポの比の表: 比 0.5 の区間は 2 倍の時間がかかり、拍に戻せる', () => {
    const tm = new TempoMap([
      [4, 0.5],
      [6, 1],
    ]);
    expect(tm.tau(4)).toBe(4);
    expect(tm.tau(6)).toBe(8);
    expect(tm.tau(10)).toBe(12);
    for (const b of [0, 3.5, 5, 7.25]) expect(tm.beat(tm.tau(b))).toBeCloseTo(b, 12);
  });
  it('どの曲も、鍵盤の音域に収まり、小節の長さがそろう', async () => {
    const bars: Record<string, number> = {
      bwv846: 35,
      gymno1: 78,
      gymno2: 65,
      gymno3: 60,
      moon1: 69,
      moon3: 264,
      fantaisie: 138,
      campanella: 144,
      jeux: 88,
      arabesque1: 107,
    };
    for (const p of PIECES) {
      const { notes, meter } = await p.load(),
        end = Math.max(...notes.map((x) => x.t + x.d));
      expect(notes.length).toBeGreaterThan(300);
      for (const x of notes) {
        expect(x.n).toBeGreaterThanOrEqual(KEY_LO);
        expect(x.n).toBeLessThanOrEqual(KEY_HI);
        expect(x.d).toBeGreaterThan(0);
        expect([0, 1]).toContain(x.h);
      }
      /* 拍子の変わる曲は、拍子の変化から小節を数える */
      const n = meter ? barStarts(meter, p.pickup, end).length : Math.ceil((end - p.pickup) / p.bar - 1e-9);
      if (bars[p.v]) expect(n).toBe(bars[p.v]);
    }
  });
});

describe('曲の音符がすべて鳴る', () => {
  it('月光 第 1 楽章の 3 連符は途切れない（LilyPond の MIDI で落ちていた小節 9・46 の E4 を戻した）', async () => {
    const { notes } = await pieceOf('moon1').load(),
      on = new Set(notes.map((x) => Math.round(x.t * 3)));
    for (const b of [9, 46])
      expect(notes.some((x) => x.n === 64 && Math.abs(x.t - ((b - 1) * 4 + 2 / 3)) < 1e-6)).toBe(true);
    const last = Math.max(...on);
    for (let k = 1; k < last; k++) if (on.has(k - 1) && on.has(k + 1)) expect(on.has(k)).toBe(true);
  });
  it('アラベスク 第 1 番の小節 38 の E5 は、楽譜のタイのとおり小節 39 で打ち直さない', async () => {
    const { notes } = await pieceOf('arabesque1').load(),
      e5 = notes.filter((x) => x.n === 76 && x.h === 0 && x.t >= 37 * 4 && x.t <= 38 * 4);
    expect(e5.map((x) => x.t)).toEqual([37 * 4]);
    expect(e5[0].d).toBeCloseTo(4 + 1 / 3, 2);
  });
  it('どの曲も、すべての音符に打鍵の出来事がちょうど 1 つあり、同じ鍵の離鍵は打鍵の数だけある', async () => {
    for (const p of PIECES) {
      const { notes } = await p.load(),
        ev = playEvents(p, notes, 2.5, 'auto'),
        ons = ev.filter((e) => e.type === 'on');
      expect(ons.length).toBe(notes.length);
      expect(new Set(ons.map((e) => (e.type === 'on' ? e.i : -1))).size).toBe(notes.length);
      expect(ev.filter((e) => e.type === 'off').length).toBe(notes.length);
    }
  });
  /** 曲の範囲 [b0, b1) 拍を演奏のとおりに予約して鳴らし、打った鍵のモードが 40 ms 後も鳴っていない音符を返す */
  async function silent(v: string, b0: number, b1: number): Promise<number[]> {
    const pc = pieceOf(v),
      data = await pc.load(),
      notes = data.notes,
      ev = playEvents(pc, notes, 2.5, 'auto').filter((e) => e.b >= b0 && e.b < b1),
      tm = new TempoMap(tempoOf(pc, data)),
      spb = 60 / pc.bpm,
      t0 = tm.tau(b0) * spb,
      e = new Engine(FS),
      /* 打鍵ごとの声（Engine の中の配列は、鳴らすたびに作り直される） */
      voices = () => (e as unknown as { voices: { n: number; own: Int16Array }[] }).voices,
      held = new Map<number, number>(),
      wait: { at: number; i: number; key: number; v: { n: number; own: Int16Array } }[] = [],
      bad: number[] = [],
      y = new Float32Array(128);
    let pedal = false,
      k = 0;
    e.setBoard(boardDesc(P.board));
    for (let i = 0; k < ev.length || wait.length; i += 128) {
      const t = t0 + i / FS;
      while (k < ev.length && tm.tau(ev[k].b) * spb <= t) {
        const x = ev[k++];
        if (x.type === 'pedal') {
          pedal = x.on;
          e.setPedal(pedal);
        } else if (x.type === 'off') {
          const c = (held.get(x.key) ?? 1) - 1;
          if (c > 0) held.set(x.key, c);
          else {
            held.delete(x.key);
            e.release(x.key);
          }
        } else {
          held.set(x.key, (held.get(x.key) ?? 0) + 1);
          e.strike(
            strikeKey(P, { key: x.key, v: x.v, soft: false, free: (q) => pedal || held.has(q) || q >= NO_DAMPER }, FS)
              .msg,
          );
          wait.push({ at: t + 0.04, i: x.i, key: x.key, v: voices()[voices().length - 1] });
        }
      }
      e.render(y, 0, 128);
      for (let j = wait.length - 1; j >= 0; j--) {
        const w = wait[j];
        if (w.at > t) continue;
        let own = 0;
        for (let m = 0; m < w.v.n; m++) if (w.v.own[m] === w.key) own++;
        if (!own) bad.push(w.i);
        wait.splice(j, 1);
      }
    }
    return bad;
  }
  it('打った鍵のモードは、刈り込まれずに 40 ms 後も鳴っている（月光 第 1 楽章の小節 9、第 3 楽章の初め）', async () => {
    expect(await silent('moon1', 32, 36)).toEqual([]);
    expect(await silent('moon3', 0, 12)).toEqual([]);
  });
});

describe('途中から弾く', () => {
  const on = (b: number, key: number, i: number): PlayEv => ({ b, type: 'on', key, v: 2, jit: 0.003, i }),
    off = (b: number, key: number): PlayEv => ({ b, type: 'off', key });
  it('その拍より前の出来事を飛ばし、押している鍵だけを打ち直す。ペダルはその時点の状態', () => {
    const ev = [
      on(0, 60, 0),
      { b: 0.12, type: 'pedal', on: true },
      on(1, 62, 1),
      off(1.94, 62),
      on(2, 64, 2),
      off(3.88, 60),
    ];
    const r = eventsFrom(ev as PlayEv[], 2);
    expect(r.pedal).toBe(true);
    expect(r.ev).toEqual([{ ...on(2, 60, 0), jit: 0 }, on(2, 64, 2), off(3.88, 60)]);
  });
  it('同じ鍵を重ねて押していれば 1 回だけ打ち直し、余る離鍵は除く', () => {
    const r = eventsFrom([on(0, 60, 0), on(1, 60, 1), off(1.94, 60), off(3.88, 60)], 1.5);
    expect(r.ev).toEqual([{ ...on(1.5, 60, 1), jit: 0 }, off(3.88, 60)]);
  });
  it('どの曲のどこから弾いても、鍵ごとに打鍵と離鍵の数がそろう', async () => {
    for (const p of PIECES) {
      const { notes } = await p.load(),
        ev = playEvents(p, notes, 2.5, 'auto'),
        end = Math.max(...notes.map((x) => x.t + x.d));
      for (const f of [0.1, 0.37, 0.5, 0.83]) {
        const b0 = end * f,
          r = eventsFrom(ev, b0).ev,
          n = new Map<number, number>();
        for (const e of r) {
          expect(e.b).toBeGreaterThanOrEqual(b0 - 1e-6);
          if (e.type !== 'pedal') n.set(e.key, (n.get(e.key) ?? 0) + (e.type === 'on' ? 1 : -1));
        }
        expect([...n.values()].every((c) => c === 0)).toBe(true);
      }
    }
  });
});
