/** 日食のページの、時刻の図のイベントと SVG・一覧の小さな絵 */
import { describe, expect, it } from 'vitest';
import { eclipseIcon, typicalDisks } from '../src/tools/solar-eclipse/icon';
import { HORIZON, type Local } from '../src/tools/solar-eclipse/local';
import { eventsOf, fluxOf, type Sample, sunEvents, timelineSvg, timeX } from '../src/tools/solar-eclipse/timeline';

const at = (t: number) => ({ t, visible: true });
/** 0 時が食の最大の、作り物の地方食 */
const local = (over: object) =>
  ({
    kind: 'total',
    seen: { t: 0, edge: null },
    c1: at(-1),
    c2: at(-0.02),
    max: at(0),
    c3: at(0.02),
    c4: at(1),
    ...over,
  }) as unknown as Local;
/** 太陽の高度が alt(t) のサンプル */
const samples = (alt: (t: number) => number, n = 20): Sample[] =>
  Array.from({ length: n + 1 }, (_, k) => {
    const t = -1.25 + (2.5 * k) / n;
    return { t, f: 1, alt: alt(t) };
  });
const SPAN = [-1.25, 1.25] as const;
const high = samples(() => 1);
const names = (L: Local, s = high) => eventsOf(L, 0.5, s, SPAN).map((e) => e.name);

describe('時刻の図のイベント', () => {
  it('皆既・金環・部分で、名前と順番が変わる', () => {
    expect(names(local({}))).toEqual([
      '部分食の始め',
      'ダイヤモンドリング',
      '皆既の始め',
      '食の最大',
      '皆既の終わり',
      '部分食の終わり',
    ]);
    expect(names(local({ kind: 'annular' })).slice(1, 3)).toEqual(['金環の 5 秒前', '金環の始め']);
    expect(names(local({ kind: 'partial', c2: null, c3: null }))).toEqual([
      '部分食の始め',
      '食の最大',
      '部分食の終わり',
    ]);
  });

  it('観測地で見えない日食は、世界での食の最大だけにする', () => {
    expect(names(local({ seen: null }))).toEqual(['世界での食の最大']);
    expect(names(local({ kind: 'none', seen: null }))).toEqual(['世界での食の最大']);
  });

  it('日の出・日の入りを、サンプルの間を直線でつないだ時刻に置く', () => {
    const rise = sunEvents(samples((t) => HORIZON + (t - 0.3) * 0.2));
    expect(rise).toEqual([{ name: '日の出', t: expect.closeTo(0.3, 10), sun: true }]);
    expect(sunEvents(samples((t) => HORIZON - (t - 0.3) * 0.2))[0].name).toBe('日の入り');
    expect(
      names(
        local({}),
        samples((t) => HORIZON + (t + 0.5) * 0.2),
      ).slice(0, 2),
    ).toEqual(['部分食の始め', '日の出']);
  });

  it('日の入りが見える最大になる日食では、日の入りの時刻をその時刻にそろえる', () => {
    const t = -0.5 + 0.5 / 3600;
    const set = samples((x) => HORIZON - (x + 0.5) * 0.2);
    const sun = (L: Local) => eventsOf(L, 0, set, SPAN).find((e) => e.sun)?.t;
    expect(sun(local({ seen: { t, edge: 'set' } }))).toBe(t);
    expect(sun(local({}))).toBeCloseTo(-0.5, 10);
  });

  it('図の範囲の外のイベントを出さない', () => {
    expect(eventsOf(local({ c4: at(2) }), 0, high, SPAN).at(-1)?.name).toBe('皆既の終わり');
  });
});

describe('時刻の図', () => {
  const svg = (over: Partial<Parameters<typeof timelineSvg>[0]> = {}) =>
    timelineSvg({
      w: 800,
      h: 160,
      span: SPAN,
      samples: high,
      events: eventsOf(local({}), 0, high, SPAN),
      central: [-0.02, 0.02],
      minute0: 23 * 60,
      ...over,
    });
  const labels = (s: string) => [...s.matchAll(/text-anchor="middle">([^<]+)</g)].map((m) => m[1]);

  it('範囲の端が図の端に当たる', () => {
    expect(timeX(-1.25, SPAN, 800)).toBe(1);
    expect(timeX(1.25, SPAN, 800)).toBe(799);
  });

  it('目盛りの数字は、日付をまたいでも 0 時から数え直す。狭い図では 1 時間ごとにする', () => {
    expect(labels(svg())).toEqual(['23:30', '0:00', '0:30', '1:00']);
    expect(labels(svg({ w: 300 }))).toEqual(['0:00', '1:00']);
  });

  it('太陽が地平線の下の間だけを暗くする', () => {
    expect(svg()).not.toContain('se-tnight');
    expect(svg({ samples: samples((t) => HORIZON + t) }).match(/se-tnight/g)).toHaveLength(1);
    expect(svg({ samples: samples((t) => HORIZON + 0.5 - Math.abs(t)) }).match(/se-tnight/g)).toHaveLength(2);
  });

  it('皆既・金環の間は、短くても 2 px の幅で出す', () => {
    const w = (s: string) => Number(/se-tcen" x="[^"]+" y="[^"]+" width="([^"]+)"/.exec(s)?.[1]);
    expect(w(svg({ central: [0, 1e-5] }))).toBe(2);
    expect(svg({ central: null })).not.toContain('se-tcen');
  });

  it('数でない値を書かない', () => {
    expect(svg({ samples: high.map((s) => ({ ...s, f: 0 })) })).not.toMatch(/NaN|Infinity/);
  });
});

describe('残っている光の量', () => {
  it('離れていれば 1、隠れていれば 0', () => {
    const d = { sun: 1, moon: 1.03, pa: 0, scale: 1 };
    expect(fluxOf({ ...d, sep: 2.1 })).toBe(1);
    expect(fluxOf({ ...d, sep: 0 })).toBe(0);
  });
});

describe('一覧の小さな絵', () => {
  const moon = (s: string) => {
    const m = /se-ico-moon" cx="([^"]+)" cy="([^"]+)" r="([^"]+)"/.exec(s);
    return { x: Number(m?.[1]), y: Number(m?.[2]), r: Number(m?.[3]) };
  };

  it('月を、天頂を上にした向きへずらす', () => {
    // ang = 0 は月が天頂の側、90° は左（東）の側
    expect(moon(eclipseIcon('partial', { sun: 1, moon: 1, sep: 1, ang: 0 }))).toEqual({ x: 0, y: -9, r: 9 });
    expect(moon(eclipseIcon('partial', { sun: 1, moon: 1, sep: 1, ang: Math.PI / 2 })).x).toBe(-9);
  });

  it('食分がほぼ 1 の部分食でも、光っている所を残す', () => {
    const m = moon(eclipseIcon('partial', { sun: 1, moon: 1.03, sep: 0.04, ang: 0 }));
    expect(9 + Math.hypot(m.x, m.y) - m.r).toBeCloseTo(1.6, 1);
  });

  it('食分だけから描くと、隠れた直径の割合が食分になる', () => {
    const m = moon(eclipseIcon('partial', typicalDisks('partial', 0.5)));
    expect((9 + m.r - Math.hypot(m.x, m.y)) / 18).toBeCloseTo(0.5, 2);
  });

  it('金環は月が太陽の中に収まる', () => {
    expect(moon(eclipseIcon('annular', typicalDisks('annular', 0.95))).r).toBeLessThan(9);
  });
});
