/** ドラムセットの、音の計算以外: 叩いた場所の判定、強さと場所の選び方、キーの表示、ビート、しくみの図の値 */
import { describe, expect, it, vi } from 'vitest';
import { lcgNr } from '../src/lib/num/rng';
import { Camera, KICK } from '../src/tools/drum-kit/camera';
import { build, PEDAL } from '../src/tools/drum-kit/geometry';
import { Hands } from '../src/tools/drum-kit/hands';
import { ENERGY, ENERGY_AT, FORCE, FORCE_MS, LEVEL, LEVEL_AT, STEPS } from '../src/tools/drum-kit/how';
import { type Box, FILL_KEY, KEYS, KeyCaps, SIZE } from '../src/tools/drum-kit/keys';
import { ROWS } from '../src/tools/drum-kit/params';
import { onFace, PIECES } from '../src/tools/drum-kit/pieces';
import { forceName, keyOf, nameAt, PLACES } from '../src/tools/drum-kit/places';
import { LEVELS, levelOf, SPOTS, spotOf } from '../src/tools/drum-kit/sound';
import { ringing } from '../src/tools/drum-kit/syn/cymbal';
import { drumWave } from '../src/tools/drum-kit/syn/drum';
import { PLAIN, SOUNDS, speed, wave } from '../src/tools/drum-kit/syn/kit';
import { drumOf, plateOf } from '../src/tools/drum-kit/syn/models';
import { KitView, PRESS } from '../src/tools/drum-kit/view';

const camera = (w: number, h: number): Camera => {
  const c = new Camera();
  c.w = w;
  c.h = h;
  c.aim(null, 0);
  return c;
};

describe('叩いた場所の判定', () => {
  it.each([
    [1280, 560],
    [380, 440],
  ])('面の上の点を画面に移して押すと、同じ面と場所になる（%d × %d）', (w, h) => {
    const cam = camera(w, h);
    for (const p of PIECES) {
      if (p.id === 'kick' || p.bell !== undefined) continue;
      for (const r of [0.05, 0.5, 0.85])
        for (const th of [0.4, 2]) {
          const [x, y] = cam.project(onFace(p, r, th)),
            at = cam.pick(x, y);
          /* ライドに隠れるロータムの一部は、手前のライドになる */
          if (p.id === 'tom2' && at?.id === 'ride') continue;
          expect(at?.id).toBe(p.id);
          expect(at?.r).toBeCloseTo(r, 3);
          expect(Math.cos((at?.th ?? 0) - th)).toBeCloseTo(1, 3);
        }
    }
  });
  it.each([7, 21, 35])('シンバルは、盛り上がりと開き具合に合わせて場所を求める（ハイハットの隙間 %d mm）', (gap) => {
    const cam = camera(1280, 560);
    for (const p of PIECES.filter((q) => q.bell !== undefined))
      for (const r of [0.15, 0.6, 0.93])
        for (const th of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
          const [x, y] = cam.project(onFace(p, r, th, p.id === 'hat' ? gap : 0)),
            at = cam.pick(x, y, gap);
          expect(at?.id).toBe(p.id);
          expect(Math.abs((at?.r ?? 0) - r), `${p.id} ${r} ${th}`).toBeLessThan(0.03);
        }
  });
  it('バスドラムは面のどこを押しても中央を叩き、何もない所では叩かない', () => {
    const cam = camera(1280, 560),
      kick = PIECES[0];
    expect(cam.pick(...cam.project(onFace(kick, 0.3, 1.2)))).toEqual(KICK);
    expect(cam.pick(4, 4)).toBeNull();
  });
});

describe('波形の選び方', () => {
  it('叩く強さの 3 段階は、弱い・中・強い波形になる', () => {
    expect([0.2, 0.6, 0.95].map((v) => LEVELS[levelOf(v)])).toEqual([0, 0.5, 1]);
    expect([0.2, 0.6, 0.95].map(forceName)).toEqual(['弱い', '普通', '強い']);
  });
  it('最も近い場所の波形を選ぶ', () => {
    expect(SPOTS.sn.at[spotOf('sn', 0.1)]).toBe(0.08);
    expect(SPOTS.sn.at[spotOf('sn', 0.8)]).toBe(0.86);
    expect(SPOTS.rd.at[spotOf('rd', 0.62)]).toBe(0.62);
    expect(spotOf('k22', 0.9)).toBe(0);
  });
  it('比べる 2 つの叩き方は、違う波形か違う強さになる', () => {
    const own = { kick: 'k22', snare: 'sn', tom1: 't1', tom2: 't2', floor: 'fl', hat: 'hc', crash: 'cr', ride: 'rd' };
    for (const p of PIECES) {
      const id = own[p.id] as keyof typeof SPOTS,
        [a, b] = PLACES[p.id];
      expect([spotOf(id, a.r), a.v]).not.toEqual([spotOf(id, b.r), b.v]);
      expect([nameAt(p.id, a.r), a.v]).not.toEqual([nameAt(p.id, b.r), b.v]);
    }
  });
  it('スネアの目印には、同じ場所を叩くキーが付く', () => {
    expect([keyOf('snare', 0)?.name, keyOf('snare', 1)?.name]).toEqual(['V', 'C']);
    expect([keyOf('ride', 0)?.name, keyOf('ride', 1)?.name]).toEqual(['O', 'I']);
  });
});

describe('楽器ごとの設定', () => {
  it('太鼓には高さと余韻、シンバルには余韻だけ、スネアには響き線もある', () => {
    const keys = Object.fromEntries(ROWS.map((r) => [r.id, r.defs.map((d) => d.k)]));
    expect(keys.snare).toEqual(['ten-snare', 'dur-snare', 'wire-snare']);
    expect(keys.kick).toEqual(['ten-kick', 'dur-kick']);
    expect(keys.ride).toEqual(['dur-ride']);
    expect(new Set(ROWS.flatMap((r) => r.defs.map((d) => d.k))).size).toBe(ROWS.flatMap((r) => r.defs).length);
  });
});

/* キーの表示の要素の代わり。置いた位置を読めればよい */
vi.mock('../src/lib/ui/dom', () => {
  const made = new Map<string, unknown>();
  const el = (keys: number) => ({
    children: { length: keys },
    hidden: false,
    style: {} as Record<string, string>,
    up: false,
    classList: {
      toggle(this: void) {},
    },
    setAttribute() {},
  });
  return {
    $: (s: string) => {
      const n = /kit="(snare|ride)"/.test(s) ? 2 : 1;
      if (!made.has(s)) made.set(s, el(n));
      return made.get(s);
    },
    svgEl: () => el(0),
  };
});
const TARGETS = [...new Set(KEYS.map((q) => q.id))];
describe('キーの配置', () => {
  it('11 個のキーは重ならず、どの楽器とペダルにもある', () => {
    expect(new Set([...KEYS.map((q) => q.code), FILL_KEY]).size).toBe(12);
    expect(new Set(TARGETS)).toEqual(new Set([...PIECES.map((p) => p.id), 'pedal']));
  });
  it('キーボードの段が上のキーほど奥の楽器で、同じ段では左のキーほど左にある', () => {
    const cam = camera(1146, 560),
      rows = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'].map((row) =>
        [...row].flatMap((c) => KEYS.filter((q) => q.name === c)).map((q) => q.id),
      ),
      at = (id: string): [number, number] => {
        const p = PIECES.find((x) => x.id === id);
        return cam.project(p ? p.c : PEDAL[0]);
      };
    for (const row of rows) {
      const x = [...new Set(row)].map((id) => at(id)[0]);
      expect(x).toEqual([...x].sort((a, b) => a - b));
    }
    const y = rows.map((row) => row.reduce((n, id) => n + at(id)[1], 0) / row.length);
    expect(y[0]).toBeLessThan(y[1]);
    expect(y[1]).toBeLessThan(y[2]);
  });
});
describe('キーの表示', () => {
  it.each([
    [1146, 560, SIZE.wide],
    [766, 560, SIZE.wide],
    [378, 440, SIZE.small],
    [286, 440, SIZE.small],
  ])('映像の幅 %d では、キーが映像からはみ出さず、ほかのキーに重ならない', async (w, h, size) => {
    const { $ } = await import('../src/lib/ui/dom'),
      up = new Map<unknown, boolean>(),
      root = { classList: { toggle: () => {} } } as unknown as HTMLElement;
    const caps = new KeyCaps(root, build().rods);
    for (const id of TARGETS) {
      const e = $(`[data-kit="${id}"]`);
      e.classList.toggle = (_: string, on?: boolean) => {
        up.set(id, !!on);
        return !!on;
      };
    }
    caps.layout(camera(w, h));
    const boxes = TARGETS.map((id): Box => {
      const e = $(`[data-kit="${id}"]`),
        [x, y] = (e.style.transform.match(/-?\d+/g) ?? []).map(Number),
        n = e.children.length,
        one = id === 'kick' ? size.long : size.w,
        long = up.get(id),
        bw = long ? one : n * one + (n - 1) * 4,
        bh = long ? n * size.h + (n - 1) * 4 : size.h;
      expect(e.hidden).toBe(false);
      return { x: x + bw / 2, y: y + bh / 2, w: bw, h: bh };
    });
    boxes.forEach((b, i) => {
      expect(b.x - b.w / 2).toBeGreaterThanOrEqual(0);
      expect(b.x + b.w / 2).toBeLessThanOrEqual(w);
      expect(b.y - b.h / 2).toBeGreaterThanOrEqual(0);
      expect(b.y + b.h / 2).toBeLessThanOrEqual(h);
      for (const o of boxes.slice(i + 1))
        expect(Math.abs(b.x - o.x) < (b.w + o.w) / 2 && Math.abs(b.y - o.y) < (b.h + o.h) / 2).toBe(false);
    });
  });
});

describe('ハイハットのペダル', () => {
  it.each([
    [1146, 560],
    [766, 560],
    [378, 440],
    [286, 440],
  ])('映像の幅 %d でも、ペダルの全体が映像に入る', (w, h) => {
    const cam = camera(w, h);
    for (const p of PEDAL) {
      const [x, y] = cam.project(p);
      expect(x).toBeGreaterThan(0);
      expect(y).toBeLessThan(h - 4);
    }
  });
  it.each([
    [1146, 560],
    [378, 440],
    [286, 440],
  ])('映像の幅 %d でも、48 px 四方を押せて、どの楽器にも重ならない', (w, h) => {
    vi.stubGlobal('document', { createElement: () => ({}) });
    const view = new KitView({} as HTMLCanvasElement);
    Object.assign(view.cam, { w, h });
    view.cam.aim(null, 0);
    const q = PEDAL.map((p) => view.cam.project(p)),
      mid = (i: 0 | 1) => (Math.min(...q.map((p) => p[i])) + Math.max(...q.map((p) => p[i]))) / 2;
    for (const dx of [-PRESS / 2 + 0.1, 0, PRESS / 2 - 0.1])
      for (const dy of [-PRESS / 2 + 0.1, 0, PRESS / 2 - 0.1]) {
        expect(view.onPedal(mid(0) + dx, mid(1) + dy)).toBe(true);
        expect(view.pick(mid(0) + dx, mid(1) + dy)).toBeNull();
      }
    expect(view.onPedal(mid(0) + 90, mid(1))).toBe(false);
    vi.unstubAllGlobals();
  });
});

describe('スティックの動き', () => {
  const hit = (t: number) => ({ t, pos: [100, 600, 300] as const, n: [0, 1, 0] as const });
  it('叩く時刻に先が面に届き、しばらくすると休む位置へ戻って止まる', () => {
    const h = new Hands();
    h.strike('snare', { ...hit(1), pos: [100, 600, 300], n: [0, 1, 0] });
    const y = (t: number) => h.at(t, false).mats[0][13];
    expect(y(1)).toBeLessThan(610);
    expect(y(1.2)).toBeGreaterThan(650);
    expect(h.at(1.2, false).busy).toBe(true);
    expect(h.at(4, false).busy).toBe(false);
    expect(y(4)).toBeCloseTo(new Hands().at(0, false).mats[0][13] + 130, -1);
  });
  it('先の打を予約した後に手で叩いても、時刻の順に動き、止めると先の打をすべて取り消す', () => {
    const h = new Hands(),
      at = (t: number) => ({
        t,
        pos: [100, 600, 300] as [number, number, number],
        n: [0, 1, 0] as [number, number, number],
      });
    for (const t of [1.2, 1.4, 1]) h.strike('snare', at(t));
    const y = (t: number) => h.at(t, false).mats[0][13];
    for (const t of [1, 1.2, 1.4]) expect(y(t)).toBeLessThan(610);
    h.cut(1.05);
    expect(y(1.2)).toBeGreaterThan(650);
  });
  it('動きを減らす設定では、休む位置から動かない', () => {
    const h = new Hands(),
      rest = h.at(0, true).mats;
    h.strike('snare', { t: 1, pos: [100, 600, 300], n: [0, 1, 0] });
    expect(h.at(1, true).mats).toEqual(rest);
  });
});

describe('しくみの図の値', () => {
  const plain = { ...PLAIN, seed: 3, size: 1, ten: 1 };
  it('スティックが押す力は、太鼓の計算と同じ', () => {
    for (const [list, s] of [
      [FORCE.weak, 0],
      [FORCE.hard, 1],
    ] as const) {
      const got: number[] = [];
      drumWave(...drumOf('snare', { ...plain, at: 0.08, v: speed(SOUNDS.sn, s), len: 0.004 }), (i, B) => {
        /* 胴の空気とつながらないモードには、スティックの力だけがかかる */
        const j = B.m.findIndex((m) => m > 5);
        if (i % (FORCE_MS * 48) === 0) got.push(B.force[j] / B.phi[j]);
      });
      list.forEach((v, i) => {
        expect(Math.abs(got[i] - v)).toBeLessThan(0.02 * Math.max(...list));
      });
    }
  });
  it('クラッシュの揺れのエネルギーは、シンバルの計算と同じ', () => {
    const [c, tap] = plateOf('crash', { ...plain, at: 0.94, v: speed(SOUNDS.cr, 1), len: 1 }),
      { modes, size } = ringing(c, tap, lcgNr(tap.seed));
    for (const [list, lo, hi] of [
      [ENERGY.low, 60, 700],
      [ENERGY.high, 2500, 6000],
    ] as const)
      list.forEach((v, k) => {
        let e = 0;
        modes.forEach(({ f }, i) => {
          if (f >= lo && f < hi) e += size(i, ENERGY_AT[k]) ** 2;
        });
        expect(Math.abs(10 * Math.log10(e) - v)).toBeLessThan(0.3);
      });
  });
  it('ハイハットの音の消え方は、波形と同じ', () => {
    for (const [list, id] of [
      [LEVEL.shut, 'hc'],
      [LEVEL.open, 'ho'],
    ] as const) {
      const { x } = wave(id, 0.9, 0.5, 0, PLAIN),
        db = LEVEL_AT.map((t) => {
          const p = x.subarray(Math.round(t * 48000), Math.round(t * 48000) + 960);
          return 10 * Math.log10(p.reduce((s, v) => s + v * v, 0) / 960 + 1e-12);
        });
      list.forEach((v, i) => {
        expect(Math.abs(db[i] - db[0] - v)).toBeLessThan(1.5);
      });
    }
  });
  it('説明は 1 文で、句点で終わる', () => {
    for (const { p } of STEPS) {
      expect(typeof p).toBe('string');
      expect((p as string).match(/。/g)).toHaveLength(1);
      expect((p as string).endsWith('。')).toBe(true);
    }
  });
});
