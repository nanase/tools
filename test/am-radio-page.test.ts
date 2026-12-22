import { describe, expect, it, vi } from 'vitest';
import { TRACKS } from '../src/lib/radio/tracks';
import { distScale } from '../src/tools/am-radio/coverage';
import { Dial } from '../src/tools/am-radio/dial';
import { keyPos, nextPos } from '../src/tools/am-radio/handles';
import { BIND, DEFS } from '../src/tools/am-radio/params';
import { Player, sideTrack } from '../src/tools/am-radio/player';
import { readSetup } from '../src/tools/am-radio/saved';
import { SCENES, sceneSetup } from '../src/tools/am-radio/scenes';
import { ashore, fixAshore, groundAt, roundPos, type Setup } from '../src/tools/am-radio/setup';
import { TimeChart } from '../src/tools/am-radio/time-chart';
import { twoRows } from '../src/tools/am-radio/way';

/* AM ラジオの画面の部品が使う、DOM に依存しない処理。保存・つまみ・図の操作・数値の欄・音源 */

describe('条件の保存', () => {
  it.each(SCENES.map((s, i) => [s.name, i] as const))('%s: 保存した条件をそのまま読む', (_, from) => {
    const setup = sceneSetup(from),
      back = readSetup(JSON.parse(JSON.stringify({ from, setup })));
    expect(back).toEqual({ from, setup });
  });

  it('形が違えば読まない', () => {
    for (const v of [null, undefined, 3, 'x', [], {}, { from: 0 }, { setup: [] }]) expect(readSetup(v)).toBeNull();
  });

  it('壊れた値は場面の値にし、範囲の外の値は収める', () => {
    const got = readSetup({ from: 99, setup: { pkW: 'a', pl: 99999, hour: -3, ant: 'dish', b: { on: 1 } } }),
      base = sceneSetup(0);
    expect(got?.from).toBe(0);
    expect(got?.setup.pkW).toBe(base.pkW);
    expect(got?.setup.pl).toBe(1500);
    expect(got?.setup.hour).toBe(0);
    expect(got?.setup.ant).toBe(base.ant);
    expect(got?.setup.b.on).toBe(base.b.on);
  });

  it('早送りで止めた時刻は、15 分刻みでなくてもそのまま読む', () => {
    for (const h of [23.9, 23.76, 0.1, 12.37]) expect(readSetup({ from: 0, setup: { hour: h } })?.setup.hour).toBe(h);
    expect(readSetup({ from: 0, setup: { hour: 24 } })?.setup.hour).toBe(0);
  });

  it('海岸は 2 つとも数のときだけ読み、小さい順に並べる', () => {
    const coast = (c: unknown) => readSetup({ from: 9, setup: { ground: 'cross', pa: 0, pl: 300, coast: c } })?.setup;
    expect(coast([250, 40])?.coast).toEqual([40, 250]);
    expect(coast([40, 'x'])?.coast).not.toEqual([40, 0]);
    expect(coast([40, Number.NaN])?.coast).not.toContain(Number.NaN);
  });

  it('場面「海を越える電波」で C 局を出しても、海の上に立たず、読み直しても同じ所にある', () => {
    const s = sceneSetup(SCENES.findIndex((x) => x.name === '海を越える電波'));
    s.c.on = true;
    expect(groundAt(s, s.c.p)).not.toBe('sea');
    const back = readSetup(JSON.parse(JSON.stringify({ from: 9, setup: s })));
    expect(back?.setup.c.p).toBe(s.c.p);
  });
});

describe('大地「海」', () => {
  it('局を岸へ寄せず、位置を保つ', () => {
    const s: Setup = { ...sceneSetup(0), ground: 'sea' };
    s.pa = 3;
    s.b.p = 40;
    fixAshore(s);
    expect([s.pa, s.b.p]).toEqual([3, 40]);
    expect(ashore(s, 7)).toBe(7);
  });
});

describe('つまみのキー操作', () => {
  const sc = distScale(30, 830);

  it('どの位置からでも、矢印キーで押した向きへ進む', () => {
    for (const start of [0, 19, 20, 30, 75, 150, 200, 700]) {
      for (const px of [6, -6, 40, -40]) {
        let v = start;
        for (let i = 0; i < 8; i++) {
          const next = keyPos(v, px, sc);
          if ((px < 0 && v === 0) || (px > 0 && v === 1500)) break;
          expect(px > 0 ? next > v : next < v, `${start} km から ${px} px（${v} km）`).toBe(true);
          v = next;
        }
      }
    }
  });

  it('進めた先は丸めの刻みに乗る', () => {
    for (const v of [19, 20, 21, 23, 25, 199, 200, 205]) {
      expect(roundPos(nextPos(v, 1))).toBe(nextPos(v, 1));
      expect(roundPos(nextPos(v, -1))).toBe(nextPos(v, -1));
    }
    expect([nextPos(20, 1), nextPos(20, -1), nextPos(30, -1), nextPos(200, 1), nextPos(200, -1)]).toEqual([
      25, 19, 25, 210, 195,
    ]);
  });
});

/** 押して、順に動かし、離す図（cancel なら、スクロールが始まってブラウザに取り上げられる） */
class FakeCanvas extends EventTarget {
  tabIndex = 0;
  setPointerCapture = () => undefined;
  getBoundingClientRect = () => ({ left: 0, top: 0, width: 332, height: 96 });
  drag(kind: string, points: readonly (readonly [number, number])[], end = 'pointerup'): void {
    const send = (type: string, [clientX, clientY]: readonly [number, number]) =>
      this.dispatchEvent(
        Object.assign(new Event(type), { button: 0, pointerId: 1, pointerType: kind, clientX, clientY }),
      );
    send('pointerdown', points[0]);
    for (const p of points.slice(1)) send('pointermove', p);
    send(end, points[points.length - 1]);
  }
  key(key: string, shiftKey = false): void {
    this.dispatchEvent(Object.assign(new Event('keydown'), { key, shiftKey }));
  }
}
const asCanvas = (c: FakeCanvas) => c as unknown as HTMLCanvasElement;

describe('時刻のグラフの操作', () => {
  /* 幅 332 px。左の余白 26 px・右 66 px で、240 px が 24 時間 */
  const X12 = 26 + 120;

  it('指の縦のスクロールでは時刻を変えず、軽く押すか横に動かすと変える', () => {
    const c = new FakeCanvas(),
      on = vi.fn();
    new TimeChart(asCanvas(c), on);
    c.drag(
      'touch',
      [
        [X12, 40],
        [X12 + 2, 20],
        [X12 - 40, -160],
      ],
      'pointercancel',
    );
    c.drag('touch', [
      [X12, 40],
      [X12 + 2, 20],
      [X12 + 3, -160],
    ]);
    expect(on).not.toHaveBeenCalled();
    c.drag('touch', [[X12, 40]]);
    expect(on).toHaveBeenLastCalledWith(12, 'set');
    c.drag('touch', [
      [X12, 40],
      [X12 + 60, 42],
    ]);
    expect(on).toHaveBeenLastCalledWith(18, 'set');
  });

  it('マウスは押した所の時刻へすぐ移す', () => {
    const c = new FakeCanvas(),
      on = vi.fn();
    new TimeChart(asCanvas(c), on);
    c.drag('mouse', [[26 + 60, 40]], 'pointercancel');
    expect(on).toHaveBeenLastCalledWith(6, 'set');
  });

  it('矢印は 15 分、Shift と矢印・PageUp は 1 時間、Home・End は端', () => {
    const c = new FakeCanvas(),
      on = vi.fn();
    new TimeChart(asCanvas(c), on);
    c.key('ArrowRight');
    c.key('ArrowLeft', true);
    c.key('PageUp');
    c.key('Home');
    c.key('End');
    expect(on.mock.calls).toEqual([
      [0.25, 'step'],
      [-1, 'step'],
      [1, 'step'],
      [0, 'set'],
      [23.75, 'set'],
    ]);
  });
});

describe('アンテナの向きの図の操作', () => {
  it('矢印は 5°、Shift と矢印は 45°、Home・End は端。向きのないアンテナでは動かさない', () => {
    const c = new FakeCanvas(),
      on = vi.fn();
    let deg = 90;
    const dial = new Dial(asCanvas(c), on, () => deg);
    c.key('ArrowRight');
    c.key('ArrowLeft', true);
    deg = 170;
    c.key('ArrowRight', true);
    c.key('Home');
    c.key('End');
    expect(on.mock.calls.map(([d]) => d)).toEqual([95, 45, 35, 0, 175]);
    dial.off = true;
    c.key('ArrowRight');
    expect(on).toHaveBeenCalledTimes(5);
  });
});

describe('波形の段', () => {
  it('見出しの 4 つ目が下の行にあれば、絵も 2 行にする', () => {
    expect(twoRows([0, 0, 0, 0, 0, 0])).toBe(false);
    expect(twoRows([0, 0, 0, 122, 122, 122])).toBe(true);
    expect(twoRows([0, 0, 0, 4, 4, 4])).toBe(false);
  });
});

describe('数値の欄', () => {
  it('どの欄も、読んだ値を書き戻すと元の条件になる', () => {
    for (let i = 0; i < SCENES.length; i++) {
      const a = sceneSetup(i),
        b = structuredClone(a);
      for (const d of DEFS) BIND[d.k].set(b, BIND[d.k].get(a));
      expect(b, SCENES[i].name).toEqual(a);
    }
  });

  it('場面の値は、どれも欄の並びに入る', () => {
    for (let i = 0; i < SCENES.length; i++)
      for (const d of DEFS) {
        const v = BIND[d.k].get(sceneSetup(i));
        if (d.list) expect(d.list, `${SCENES[i].name} の ${d.k}`).toContain(v);
        else expect(v).toBeGreaterThanOrEqual(d.min);
      }
  });
});

describe('混信の局の番組', () => {
  it('B 局と C 局は、A 局と同じ番組にならず、互いにも重ならない', () => {
    for (const t of TRACKS) {
      const b = sideTrack(0, t.id),
        c = sideTrack(1, t.id);
      expect(b).not.toBe(t.id);
      expect(c).not.toBe(t.id);
      expect(b).not.toBe(c);
    }
  });

  it('読めなかった局の名前を「と」でつなぐ', () => {
    const lost = (b: boolean, c: boolean) => {
      const p = Object.create(Player.prototype) as Player & { sideLost: (k: number) => boolean };
      p.sideLost = (k) => (k ? c : b);
      return p.lost;
    };
    expect([lost(false, false), lost(true, false), lost(false, true), lost(true, true)]).toEqual([
      '',
      'B 局',
      'C 局',
      'B 局と C 局',
    ]);
  });
});
