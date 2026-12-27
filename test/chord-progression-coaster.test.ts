/** コード進行の緊張のレール（coaster.ts・rail-art.ts）: 流れている間、同じ拍の骨組みの組み方が変わらない */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Coaster, type CoasterState } from '../src/tools/chord-progression/coaster';
import { SAMPLES, sampleSong } from '../src/tools/chord-progression/samples';
import { compute, parseChords, type Song } from '../src/tools/chord-progression/song';

/** レールの左の端の余白・1 拍の幅・トロッコを置く位置（coaster.ts の PAD・PXB・AT） */
const PAD = 6,
  PXB = 20,
  AT = 0.35;
type Seg = [x0: number, y0: number, x1: number, y1: number];

beforeEach(() => {
  vi.stubGlobal('devicePixelRatio', 1);
  vi.stubGlobal('document', { documentElement: {} });
  /* 木の色は変数の名前のまま返し、線を色で見分ける */
  vi.stubGlobal('getComputedStyle', () => ({
    getPropertyValue: (n: string) => (n.startsWith('--cp-w-') ? n : '#808080'),
  }));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

/** 引いた線を色ごとに集める canvas */
function recorder() {
  const strokes: { color: string; segs: Seg[] }[] = [];
  let segs: Seg[] = [],
    at: [number, number] = [0, 0];
  const own = {
    strokeStyle: '',
    beginPath: () => {
      segs = [];
    },
    moveTo: (x: number, y: number) => {
      at = [x, y];
    },
    lineTo: (x: number, y: number) => {
      segs.push([...at, x, y]);
      at = [x, y];
    },
    stroke: () => {
      strokes.push({ color: own.strokeStyle, segs });
    },
    measureText: (s: string) => ({ width: s.length * 10 }),
  };
  const ctx = new Proxy(own, { get: (t, k) => Reflect.get(t, k) ?? (() => {}) });
  return { cv: { style: {}, getContext: () => ctx } as unknown as HTMLCanvasElement, strokes };
}

/** 曲を cart の拍で描き、見える拍ごとの骨組み（柱の高さ・横木の高さ・筋交いの両端の高さ）を返す。拍は cart を含む周の先頭から数える */
function frameOf(song: Song, loop: boolean, cart: number, w: number, h: number): Map<number, string> {
  const { entries, beats } = compute(song),
    { cv, strokes } = recorder(),
    rail = new Coaster(cv);
  rail.layout(w, h);
  strokes.length = 0;
  const st: CoasterState = { entries, beats, sel: null, play: 0, cart, playing: true, loop, caret: null };
  rail.draw(st);
  const left = cart - ((w - PAD * 2) / PXB) * AT,
    out = new Map<number, string>(),
    add = (color: string, use: (s: Seg) => boolean) => {
      for (const s of strokes
        .filter((q) => q.color === color)
        .flatMap((q) => q.segs)
        .filter(use)) {
        const x = Math.min(s[0], s[2]);
        /* 見えている拍だけを比べる */
        if (x + PXB <= PAD || x >= w - PAD) continue;
        const b = Math.round(((x - PAD) / PXB + left) * 1000) / 1000;
        out.set(b, `${out.get(b) ?? ''} ${s[0] <= s[2] ? [s[1], s[3]] : [s[3], s[1]]}`);
      }
    };
  /* 手前の横木と筋交い。高さは左の端・右の端の順に並べる */
  add('--cp-w-brace', () => true);
  /* 手前の柱。同じ色のレールの板は縦の線でないので除く */
  add('--cp-w-front', (s) => s[0] === s[2]);
  return out;
}
const custom = (src: string): Song => ({ ...sampleSong('canon'), chords: parseChords(src) });

/** 1 拍を割り切れない細かさで流し、同じ拍の組み方の種類を数える。繰り返す曲は 1 周を過ぎた所も、同じ拍として比べる */
function variants(song: Song, loop: boolean, w: number, h: number): number {
  const { beats } = compute(song),
    seen = new Map<number, Set<string>>();
  for (let cart = 0; cart < beats; cart += 0.0937)
    for (const [b, v] of frameOf(song, loop, cart, w, h)) {
      const k = loop ? (Math.round((((b % beats) + beats) % beats) * 100) / 100) % beats : b;
      seen.set(k, (seen.get(k) ?? new Set()).add(v));
    }
  return Math.max(...[...seen.values()].map((s) => s.size));
}

describe('流れるコースターの骨組み', () => {
  it.each(SAMPLES.map((s) => s.id))('%s の同じ拍の段数・筋交いの向き・柱の高さは変わらない', (id) => {
    for (const [w, h] of [
      [276, 150],
      [380, 128],
    ])
      expect(variants(sampleSong(id), true, w, h)).toBe(1);
  });

  it('横木の段の境目に来る高さでも変わらない', () => {
    for (let h = 110; h <= 175; h += 3) expect(variants(custom('C F G7 C'), true, 276, h)).toBe(1);
  });

  it('拍の数が奇数の曲を繰り返しても変わらない', () => {
    expect(variants(custom('C F:3'), true, 276, 150)).toBe(1);
  });

  it('拍の数が小数の MIDI ファイルを繰り返しても変わらず、継ぎ目の柱も近づきすぎない', () => {
    for (const last of [3.1, 3.5, 3.95]) {
      const song = custom('C F G7 C'),
        { chords } = song;
      chords[chords.length - 1].b = last;
      expect(variants(song, true, 276, 150)).toBe(1);
      const at = [...frameOf(song, true, 12 + last - 1, 380, 128).keys()].sort((a, b) => a - b);
      expect(Math.min(...at.slice(1).map((b, i) => b - at[i]))).toBeGreaterThanOrEqual(0.25);
    }
  });

  it('繰り返さない曲でも変わらない', () => {
    expect(variants(custom('C F G7 C'), false, 276, 150)).toBe(1);
  });

  it('短い曲の繰り返しでも、見える範囲のどの拍にも骨組みがある', () => {
    for (const src of ['C:1', 'C:1 G:1', 'C F:3'])
      for (let cart = 0; cart < compute(custom(src)).beats; cart += 0.31) {
        const w = 380,
          left = cart - ((w - PAD * 2) / PXB) * AT,
          got = frameOf(custom(src), true, cart, w, 128);
        for (let b = Math.floor(left); b < left + (w - PAD * 2) / PXB; b++) expect(got.has(b)).toBe(true);
      }
  });

  it('繰り返さない曲は、先頭より左と終わりより右に骨組みがない', () => {
    const at = (cart: number) => [...frameOf(custom('C G7'), false, cart, 380, 128).keys()];
    expect(Math.min(...at(0.4))).toBe(0);
    expect(Math.max(...at(7.6))).toBe(8);
  });
});
