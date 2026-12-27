import { existsSync, readdirSync, statSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parse } from '../src/lib/num/parse';
import { looped } from '../src/lib/radio/clips';
import { clock } from '../src/lib/radio/clock';
import { CREDITS } from '../src/lib/radio/credits';
import { clipUrl, musicUrl, TRACKS } from '../src/lib/radio/tracks';
import { FineInput, OffsetInput } from '../src/tools/fm-radio/chart-input';
import { type ChartKey, Charts } from '../src/tools/fm-radio/charts';
import { Played, STILL_SAMPLES } from '../src/tools/fm-radio/clips';
import { Link } from '../src/tools/fm-radio/link';
import { type Pcm, type Snap, still } from '../src/tools/fm-radio/measure';
import { BIND, DEFS, freqText, OFFSETS, offText, TX_H } from '../src/tools/fm-radio/params';
import { readFine, readSetup } from '../src/tools/fm-radio/saved';
import { SCENES, setupOf } from '../src/tools/fm-radio/scenes';
import { Sim } from '../src/tools/fm-radio/sim';
import { TERRAINS, Terrain } from '../src/tools/fm-radio/terrain';
import { intfTrack } from '../src/tools/fm-radio/tracks';
import { StripReader, type StripSetup } from '../src/tools/fm-radio/wave-strip';

/* FM ラジオの画面の部品が使う、DOM に依存しない処理。保存・数値の欄・波形の表示・音源の一覧 */

describe('条件の保存', () => {
  it.each(SCENES.map((s, i) => [s.name, i] as const))('%s: 保存した条件をそのまま読む', (_, from) => {
    const { terrain } = SCENES[from],
      setup = setupOf(SCENES[from], TERRAINS[terrain]),
      back = readSetup(JSON.parse(JSON.stringify({ terrain, from, setup })));
    expect(back).toEqual({ terrain, from, setup });
  });

  it('地形が分からなければ読まない', () => {
    for (const v of [null, undefined, 3, 'x', [], {}, { terrain: TERRAINS.length }, { terrain: -1 }, { terrain: 0.5 }])
      expect(readSetup(v)).toBeNull();
  });

  it('欠けた項目と壊れた値は場面の値にし、範囲の外の値は収める', () => {
    const got = readSetup({
        terrain: 0,
        from: 99,
        setup: { tx: { x: 'a', h: 9999, erp: null }, rx: { x: -5, ant: 'dish' }, mode: 'am', dev: 1e9 },
      }),
      base = setupOf(SCENES[0], TERRAINS[0]),
      land = new Terrain(TERRAINS[0]);
    expect(got?.from).toBe(0);
    expect(got?.setup).toEqual({
      ...base,
      tx: { ...base.tx, h: TX_H.max },
      rx: { ...base.rx, x: land.clampX(0) },
      dev: 150000,
    });
  });

  it('アンテナの前後の位置は、範囲へ収めて読む', () => {
    expect([2.5, 99, -99, '1', null, Number.NaN].map(readFine)).toEqual([2.5, 6, -6, 0, 0, 0]);
    expect(new Sim(5, null, readFine(6)).s.fine).toBe(6);
  });

  it('塔が海の上にあれば、陸へ移す', () => {
    const t = TERRAINS.findIndex((d) => d.name === '海と島'),
      land = new Terrain(TERRAINS[t]),
      wet = 18;
    expect(land.wet(wet)).toBe(true);
    const got = readSetup({ terrain: t, from: 6, setup: { tx: { x: wet, h: 50, erp: 100 } } });
    expect(land.wet(got?.setup.tx.x ?? wet)).toBe(false);
  });
});

describe('数値の欄', () => {
  it('どの欄も、読んだ値を書き戻すと元の条件になる', () => {
    for (const s of SCENES) {
      const a = setupOf(s, TERRAINS[s.terrain]),
        b = structuredClone(a);
      for (const d of DEFS) BIND[d.k].set(b, BIND[d.k].get(a));
      expect(b).toEqual(a);
    }
  });

  it('場面の値は、どれも欄の範囲に入る', () => {
    for (const s of SCENES)
      for (const d of DEFS) {
        const v = BIND[d.k].get(setupOf(s, TERRAINS[s.terrain]));
        expect(v, `${s.name} ${d.nm}`).toBeGreaterThanOrEqual(d.min);
        expect(v, `${s.name} ${d.nm}`).toBeLessThanOrEqual(d.max);
      }
  });

  it('欄に出している文字のまま入力しても、同じ値に読む', () => {
    for (const d of DEFS)
      for (const v of [d.min, d.v, d.max, ...(typeof d.list === 'function' ? d.list() : (d.list ?? []))]) {
        const text = d.format?.text?.(v) ?? String(v);
        expect(parse(text, d.unit, !!d.sign), `${d.nm} ${text}`).toBeCloseTo(v, 9);
      }
  });

  it('周波数の差は、小さい順に 0〜200 kHz', () => {
    expect([...OFFSETS].sort((a, b) => a - b)).toEqual([...OFFSETS]);
    expect([OFFSETS[0], OFFSETS[OFFSETS.length - 1]]).toEqual([0, 200]);
  });

  it('周波数の表記', () => {
    expect([0, 20, 500, 1000, 25000].map(offText)).toEqual(['0 kHz', '20 Hz', '500 Hz', '1 kHz', '25 kHz']);
    expect([0, 20, 25000, 100000, 600000].map(freqText)).toEqual([
      '80.4 MHz',
      '80.4 MHz +20 Hz',
      '80.425 MHz',
      '80.5 MHz',
      '81.0 MHz',
    ]);
  });
});

describe('波形の帯', () => {
  /** 440 Hz の音（左右で違う大きさ）を流した断片 */
  const tone = (): Pcm => {
      const make = (a: number) =>
        Float32Array.from({ length: 11264 }, (_, i) => a * Math.sin((2 * Math.PI * 440 * i) / 48000));
      return [make(0.6), make(0.3)];
    },
    setup: StripSetup = { dev: 75000, stereo: true, pre: 50e-6, us: 0, raw: false, live: false, fs: 480000 },
    /** 2 つの波の似ている度合い（−1〜1） */
    alike = (a: Float32Array, b: Float32Array, from: number, n: number) => {
      let ab = 0,
        aa = 0,
        bb = 0;
      for (let i = from; i < from + n; i++) {
        ab += a[i] * b[i];
        aa += a[i] ** 2;
        bb += b[i] ** 2;
      }
      return ab / Math.sqrt(aa * bb);
    };

  it('雑音がなければ、送った波と受けた波が時刻も形もそろう', () => {
    const r = new StripReader().read(still({ ...new Link(48000).p, cnr: 80 }, tone(), null), setup);
    expect(alike(r.sent, r.heard, r.from, 200)).toBeGreaterThan(0.99);
    expect(alike(r.mpx, r.detected, r.from * 10, 700)).toBeGreaterThan(0.98);
  });

  it('描き始めは、上向きに 0 を通る所', () => {
    const r = new StripReader().read(still({ ...new Link(48000).p, cnr: 80 }, tone(), null), setup);
    expect(r.sent[r.from]).toBeLessThanOrEqual(0);
    expect(r.sent[r.from + 1]).toBeGreaterThan(0);
  });

  it('原音は、送信の方式によらず番組そのものの波になる', () => {
    /* 左右が逆の音は、モノラルの送信では打ち消し合って消える */
    const [l] = tone(),
      s = still({ ...new Link(48000).p, stereo: false }, [l, l.map((v) => -v)], null),
      raw = new StripReader().read(s, { ...setup, stereo: false, raw: true }),
      sent = new StripReader().read(s, { ...setup, stereo: false });
    expect(Math.max(...raw.sent)).toBeCloseTo(0.6, 1);
    expect(Math.max(...sent.sent)).toBeLessThan(0.01);
  });

  it('原音の波は、受けた波と時刻がそろう', () => {
    const r = new StripReader().read(still({ ...new Link(48000).p, cnr: 80 }, tone(), null), { ...setup, raw: true });
    expect(alike(r.sent, r.heard, r.from, 200)).toBeGreaterThan(0.99);
  });

  it('雑音に埋もれると、受けた波が崩れる', () => {
    const r = new StripReader().read(still({ ...new Link(48000).p, cnr: 0 }, tone(), null), setup);
    expect(alike(r.mpx, r.detected, r.from * 10, 700)).toBeLessThan(0.8);
  });
});

describe('停止中の図に使う断片', () => {
  it('短い音はくり返し、空なら作らない', () => {
    const x = Float32Array.of(1, 2, 3);
    expect([...(looped([x, x], 7)?.[0] ?? [])]).toEqual([1, 2, 3, 1, 2, 3, 1]);
    expect(looped([new Float32Array(0), new Float32Array(0)], 7)).toBeNull();
  });

  it('鳴らした所を、重なりを除いてつなぐ', () => {
    const played = new Played(),
      /* 1536 サンプルごとに届く、2048 サンプルの断片 */
      snap = (k: number) => {
        const srcL = Float32Array.from({ length: 2048 }, (_, i) => k * 1536 + i);
        return { srcL, srcR: srcL.map((v) => -v) } as unknown as Snap;
      };
    expect(played.pcm).toBeNull();
    for (let k = 0; k < 20; k++) played.push(snap(k));
    const [l, r] = played.pcm ?? [];
    expect(l).toHaveLength(STILL_SAMPLES);
    expect(l?.[STILL_SAMPLES - 1]).toBe(19 * 1536 + 2047);
    expect(l?.every((v, i) => !i || v === l[i - 1] + 1)).toBe(true);
    expect(r?.[0]).toBe(-(l?.[0] ?? 0));
    played.clear();
    expect(played.pcm).toBeNull();
  });
});

describe('図の操作', () => {
  /** 幅 260 px（縦軸の値の幅 30 px を含む）の図 */
  class FakeChart extends EventTarget {
    setPointerCapture = () => undefined;
    getBoundingClientRect = () => ({ left: 0, width: 260 });
    /** 押して、順に動かし、離す（cancel なら、スクロールが始まってブラウザに取り上げられる） */
    drag(kind: string, points: readonly (readonly [number, number])[], end = 'pointerup'): void {
      const send = (type: string, [clientX, clientY]: readonly [number, number]) =>
        this.dispatchEvent(
          Object.assign(new Event(type), { button: 0, pointerId: 1, pointerType: kind, clientX, clientY }),
        );
      send('pointerdown', points[0]);
      for (const p of points.slice(1)) send('pointermove', p);
      send(end, points[points.length - 1]);
    }
  }
  const make = () => {
    const el = new FakeChart(),
      s = setupOf(SCENES[7], TERRAINS[SCENES[7].terrain]),
      moved = vi.fn();
    return { el, s, moved, canvas: el as unknown as HTMLCanvasElement };
  };
  /** B 局のマーク（差 20 Hz なら図の真ん中）の位置 [px] */
  const MID = 30 + 115;

  it('B 局の印は、縦のスクロールや押しただけでは動かさない', () => {
    for (const kind of ['touch', 'mouse']) {
      const { el, s, moved, canvas } = make();
      s.tx2.off = 20;
      new OffsetInput(canvas, () => s, moved);
      el.drag(kind, [[MID, 100]]);
      el.drag(
        kind,
        [
          [MID, 100],
          [MID + 3, 90],
          [MID + 5, 40],
        ],
        'pointercancel',
      );
      expect([s.tx2.off, moved.mock.calls.length], kind).toEqual([20, 0]);
    }
  });

  it('B 局の印は、横に動かした分だけ動く', () => {
    const { el, s, moved, canvas } = make();
    s.tx2.off = 0;
    new OffsetInput(canvas, () => s, moved);
    el.drag('touch', [
      [MID + 10, 100],
      [MID + 35, 102],
      [MID + 60, 130],
    ]);
    expect(s.tx2.off).toBe(100000);
  });

  it('アンテナの前後は、指の縦のスクロールでは動かさず、軽く押すか横に動かすと動く', () => {
    const { el, s, moved, canvas } = make();
    new FineInput(canvas, () => s, moved);
    el.drag(
      'touch',
      [
        [30, 100],
        [32, 80],
        [33, 40],
      ],
      'pointercancel',
    );
    el.drag('touch', [
      [30, 100],
      [32, 80],
      [33, 40],
    ]);
    expect([s.fine, moved.mock.calls.length]).toEqual([0, 0]);
    el.drag('touch', [[30, 100]]);
    expect(s.fine).toBe(-6);
    el.drag('touch', [
      [30, 100],
      [MID, 100],
    ]);
    expect(s.fine).toBe(0);
    el.drag('mouse', [[260, 100]], 'pointercancel');
    expect(s.fine).toBe(6);
  });
});

describe('図の大きさ', () => {
  afterEach(() => void vi.unstubAllGlobals());

  it('閉じていた枠を開くと、その図を知らせる', () => {
    let fire: (list: { target: unknown }[]) => void = () => undefined;
    const seen: unknown[] = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(f: typeof fire) {
          fire = f;
        }
        observe = (el: unknown) => void seen.push(el);
      },
    );
    const el = { rf: {}, mpx: {}, fine: {} } as Record<ChartKey, HTMLCanvasElement>,
      got: ChartKey[] = [];
    new Charts(el, {} as ConstructorParameters<typeof Charts>[1]).watch((k) => got.push(k));
    expect(seen).toEqual([el.rf, el.mpx, el.fine]);
    fire([{ target: el.rf }, { target: el.fine }]);
    expect(got).toEqual(['rf', 'fine']);
  });
});

describe('音源', () => {
  const PUBLIC = new URL('../public/', import.meta.url),
    size = (url: string) => statSync(new URL(url, PUBLIC)).size;

  it('一覧・ファイル・出典がそろっている', () => {
    const files = TRACKS.flatMap((t) => [musicUrl('', t.id), clipUrl('', t.id)]);
    for (const f of files) expect(existsSync(new URL(f, PUBLIC)), f).toBe(true);
    expect(readdirSync(new URL('fm-radio/', PUBLIC)).sort()).toEqual(
      files.map((f) => f.replace('fm-radio/', '')).sort(),
    );
    expect(CREDITS.map((c) => c.id)).toEqual(TRACKS.map((t) => t.id));
  });

  it('開いたときに読む断片は、全部で 30 KB に収まる', () => {
    expect(TRACKS.reduce((n, t) => n + size(clipUrl('', t.id)), 0)).toBeLessThan(30_000);
  });

  it('B 局は、A 局と同じ番組にならない', () => {
    for (const t of TRACKS) expect(intfTrack(t.id)).not.toBe(t.id);
  });

  it('時間の表記', () => {
    expect([0, 9.9, 65, 3599, 10800, Number.NaN].map(clock)).toEqual([
      '0:00',
      '0:09',
      '1:05',
      '59:59',
      '3:00:00',
      '0:00',
    ]);
  });
});
