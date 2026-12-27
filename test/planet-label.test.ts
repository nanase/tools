import { describe, expect, it } from 'vitest';
import {
  LabelBoard,
  type LabelBox,
  type LabelSpot,
  labelHeight,
  labelUp,
  labelWidth,
  labelX,
} from '../src/lib/planet/page/label';

describe('惑星の映像に重ねる衛星の名前', () => {
  it('映像の端に近い名前を内側へずらし、離れた名前は動かさない', () => {
    const w = labelWidth('エンケラドス');
    for (const px of [0, 5, 355, 360]) {
      const x = labelX(px, w, 360);
      expect(x - w / 2).toBeGreaterThanOrEqual(8);
      expect(x + w / 2).toBeLessThanOrEqual(352);
    }
    expect(labelX(180, w, 360)).toBe(180);
  });
  it('幅は名前と注記の長いほうに合わせる', () => {
    expect(labelWidth('イオ', '木星の影の中')).toBe(60);
    expect(labelWidth('エンケラドス', '環の裏')).toBe(66);
  });
  it('下の端で切れる名前は丸の上に、上の端で切れる名前は下に出す', () => {
    expect(labelUp(false, 290, 4, false, 300)).toBe(true);
    expect(labelUp(false, 150, 4, true, 300)).toBe(false);
    expect(labelUp(true, 10, 4, false, 300)).toBe(false);
    expect(labelUp(true, 150, 4, true, 300)).toBe(true);
  });
});

describe('名前どうしの重なり', () => {
  const H = 300;
  /** 中心 (x, y)、半径 2 px の衛星の名前 */
  const spot = (key: string, x: number, y: number, more: Partial<LabelSpot> = {}): LabelSpot => ({
    key,
    x,
    w: labelWidth(key),
    h: labelHeight(false),
    above: y - 6,
    below: y + 6,
    up: false,
    ...more,
  });
  /** 1 フレームに名前を置き、置いた長方形を返す（出さなかった名前は null） */
  const place = (b: LabelBoard, spots: LabelSpot[], now: number | null = null): (LabelBox | null)[] => {
    b.begin(H, now);
    return spots.map((s) => {
      const at = b.put(s);
      return at && { x: s.x, y: at.up ? at.y - s.h : at.y, w: s.w, h: s.h };
    });
  };
  const hit = (a: LabelBox, b: LabelBox) =>
    Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.min(a.y + a.h, b.y + b.h) > Math.max(a.y, b.y);
  const clean = (list: (LabelBox | null)[]) => {
    const on = list.filter((v) => v !== null);
    return on.every((a, i) => on.slice(i + 1).every((b) => !hit(a, b)));
  };

  it('離れた名前は、出したい側の元の位置に置く', () => {
    const [a, b] = place(new LabelBoard(), [spot('イオ', 100, 150), spot('エウロパ', 200, 150, { up: true })]);
    expect(a?.y).toBe(156);
    expect(b?.y).toBeCloseTo(144 - labelHeight(false));
  });

  it('重なる名前は反対側へ移し、それでも重なるなら縦にずらし、収まらなければ出さない', () => {
    const at = place(
      new LabelBoard(),
      ['イオ', 'レア', 'テティス', 'ディオネ', 'ミマス', 'タイタン', 'ヒペリオン'].map((n) => spot(n, 150, 150)),
    );
    expect(at[0]?.y).toBe(156);
    expect(at[1]?.y).toBeLessThan(144);
    expect(at[2]?.y).toBeGreaterThan(156);
    expect(at[3]?.y).toBeGreaterThan(at[2]?.y ?? 300);
    expect(at[4]?.y).toBeLessThan(at[1]?.y ?? 0);
    expect(at.at(-1)).toBeNull();
    expect(clean(at)).toBe(true);
  });

  it('動かさない名前とずらす長さを絞った名前は、収まらなければ出さない', () => {
    const one = [spot('イオ', 150, 150), spot('メティス', 150, 150, { fixed: true })];
    expect(place(new LabelBoard(), one)[1]).toBeNull();
    const two = [spot('イオ', 150, 150), spot('レア', 150, 150), spot('ミマス', 150, 150, { shift: 12 })];
    expect(place(new LabelBoard(), two)[2]).toBeNull();
  });

  it('映像の上下の端を越える所へは移さない', () => {
    const at = place(new LabelBoard(), [spot('イオ', 150, 12), spot('レア', 150, 12), spot('ミマス', 150, 12)]);
    for (const v of at) expect(v?.y).toBeGreaterThanOrEqual(8);
    expect(clean(at)).toBe(true);
  });

  it('動かす先では衛星の丸を避け、元の位置では避けない', () => {
    const b = new LabelBoard();
    const run = (dots: [number, number][]) => {
      b.begin(H);
      for (const [x, y] of dots) b.dot(x, y, 2.5);
      return [spot('イオ', 150, 150), spot('レア', 150, 150, { shift: 12 })].map((s) => b.put(s)?.up);
    };
    expect(run([[150, 150]])).toEqual([false, true]);
    /* 上の丸をまたいで遠くへずらすことはせず、名前を出さない */
    expect(run([[150, 138]])).toEqual([false, undefined]);
    expect(run([[150, 162]])).toEqual([false, true]);
  });

  it('止まっているときの位置は、前のフレームに依らない', () => {
    const b = new LabelBoard();
    place(b, [spot('イオ', 150, 150), spot('レア', 150, 150)]);
    const near = [spot('イオ', 150, 150), spot('レア', 150 + labelWidth('イオ') + 3, 150)];
    expect(place(b, near)).toEqual(place(new LabelBoard(), near));
  });

  it('再生中に衛星が通り過ぎても、位置が変わるのは避けるときと戻るときだけ', () => {
    const b = new LabelBoard();
    const ups: boolean[] = [];
    for (let i = 0; i <= 600; i++) {
      const at = place(b, [spot('タイタン', 150, 150), spot('レア', 50 + i / 3, 151)], i * 16);
      expect(clean(at)).toBe(true);
      ups.push((at[1]?.y ?? 0) < 151);
    }
    expect(ups.filter((v, i) => i > 0 && v !== ups[i - 1])).toEqual([true, false]);
  });

  it('再生中に一瞬だけ空いた所へは戻らない', () => {
    const b = new LabelBoard();
    const run = (x: number, now: number) =>
      place(b, [spot('タイタン', x, 150), spot('レア', 150, 150)], now)[1]?.y ?? 0;
    expect(run(150, 0)).toBeLessThan(150);
    expect(run(20, 16)).toBeLessThan(150);
    expect(run(20, 200)).toBeLessThan(150);
    expect(run(150, 216)).toBeLessThan(150);
    expect(run(20, 232)).toBeLessThan(150);
    expect(run(20, 700)).toBe(156);
  });

  /** 図の端の名前。rank は並びの順 */
  const sides = (bases: number[]) => bases.map((base, i) => ({ key: `${i}`, w: 60, base, rank: i }));
  const apart = (tops: (number | null)[]) => {
    const on = tops.filter((v) => v !== null).sort((p, q) => p - q);
    return on.every((y, i) => i === 0 || y - on[i - 1] >= 33.4);
  };

  it('図の端の名前は、置いた名前と互いを避けて上下にずれる', () => {
    const b = new LabelBoard();
    b.begin(300);
    b.put(spot('エンケラドゥス', 45, 110));
    const tops = b.putSides(sides([120, 120]), true, 412, 44, 228);
    expect(apart(tops)).toBe(true);
    for (const y of tops) expect(y !== null && (y + 33.4 <= 116 || y >= 116 + labelHeight(false))).toBe(true);
    /* 反対の端は埋まっていない */
    expect(b.putSides(sides([120]), false, 412, 44, 228)).toEqual([120]);
  });

  it('図の端の名前は、近い所に置くと入りきらないなら詰め直し、それでも余れば rank の大きいものを出さない', () => {
    const b = new LabelBoard();
    b.begin(213);
    const three = b.putSides(sides([76.5, 76.5, 76.5]), true, 320, 44, 141);
    expect(three).not.toContain(null);
    expect(apart(three)).toBe(true);
    b.begin(213);
    const four = b.putSides(sides([140, 100, 60, 44]), true, 320, 44, 141);
    expect(four.map((y) => y === null)).toEqual([false, false, false, true]);
    expect(apart(four)).toBe(true);
  });

  it('再生中に端の名前の高さが変わっても、出る数は変わらない', () => {
    const b = new LabelBoard();
    for (let i = 0; i <= 300; i++) {
      b.begin(213, i * 16);
      const y = 92 + 40 * Math.sin(i / 20);
      const tops = b.putSides(sides([y, y + 1, y - 1]), true, 320, 44, 141);
      expect(tops).not.toContain(null);
      expect(apart(tops)).toBe(true);
    }
  });
});
