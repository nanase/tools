/** 木琴と鉄琴の計算: 板の振動と調律、板の並び、共鳴管、音の部品と波形、曲の音域 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { noteHz } from '../src/lib/music/note';
import { carve, flat, MATS, type MatId, modesOf, nodes } from '../src/tools/xylophone/bar';
import { line } from '../src/tools/xylophone/galop';
import { barOf, KIND_IDS, KINDS, makeBar, read, whites } from '../src/tools/xylophone/kinds';
import { shapeRows } from '../src/tools/xylophone/params';
import { Player } from '../src/tools/xylophone/player';
import { Rebuild } from '../src/tools/xylophone/rebuild';
import { layout, tubeLen } from '../src/tools/xylophone/scene';
import { buildBar, midMax, plainRig } from '../src/tools/xylophone/setup';
import { SOURCES, shiftOf, songFor, songsFor } from '../src/tools/xylophone/songs';
import { Sound } from '../src/tools/xylophone/sound';
import { hitOf, MALLETS, render, tuned } from '../src/tools/xylophone/tone';
import { stubAudio } from './helpers/fake-audio';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const cents = (a: number, b: number): number => 1200 * Math.log2(a / b);

describe('板の振動', () => {
  it('細長い一様な板の振動の比と節は、両端自由の棒の理論値になる', () => {
    /* 薄い板では、せん断と回転の影響が小さく、オイラー梁の値へ近づく */
    const m = modesOf(MATS.steel, 1, 0.03, flat(0.004), 4),
      f1 = ((4.730041 ** 2 * 0.004) / (2 * Math.PI * Math.sqrt(12))) * Math.sqrt(MATS.steel.E / MATS.steel.rho);
    expect(m[0].f / f1).toBeCloseTo(1, 2);
    [1, 2.7565, 5.4039, 8.933].forEach((r, i) => {
      expect(m[i].f / m[0].f).toBeCloseTo(r, 1);
    });
    const [a, b] = nodes(m[0].w);
    expect((1 + a) / 2).toBeCloseTo(0.2242, 3);
    expect((1 + b) / 2).toBeCloseTo(0.7758, 3);
  });
  it('長さを半分にすると約 4 倍の高さになり、中央を削ると低くなる', () => {
    const f = (L: number, h1 = 0.004): number => modesOf(MATS.alu, L, 0.03, carve(0.004, h1, 0.7, 2), 1)[0].f;
    expect(f(0.2) / f(0.4)).toBeCloseTo(4, 1);
    expect(f(0.4, 0.002)).toBeLessThan(f(0.4) * 0.85);
  });
  it('中央を叩くと、2 つ目の振動は鳴らない', () => {
    const { ps } = hitOf(barOf(KINDS.marimba, 60), MALLETS.plastic, 0, false);
    expect(Math.abs(ps[1].a)).toBeLessThan(Math.abs(ps[0].a) * 1e-6);
  });
});

describe('楽器', () => {
  it('どの板も、音の名前の高さに 1 セント以内で合う', () => {
    for (const id of KIND_IDS)
      for (let n = KINDS[id].lo; n <= KINDS[id].hi; n++)
        expect(Math.abs(cents(barOf(KINDS[id], n).modes[0].f, noteHz(n))), `${id} ${n}`).toBeLessThan(1);
  });
  it('低い側の板は、2 つ目の振動が調律の比になる', () => {
    for (const id of KIND_IDS) {
      const k = KINDS[id];
      if (!k.r2) continue;
      /* シロフォンの最も低い所では、実物の寸法のままだと少し上へ外れる */
      const wide = id === 'xylo' ? 0.07 : 0.02;
      for (let n = k.lo; n < k.lo + (k.hi - k.lo) * 0.5; n++) {
        const { modes } = barOf(k, n);
        expect(Math.abs(modes[1].f / modes[0].f / k.r2 - 1), `${id} ${n}`).toBeLessThan(wide);
      }
    }
  });
  it('低い板ほど長く、手前の列の板どうしは重ならない', () => {
    for (const id of KIND_IDS) {
      const k = KINDS[id];
      for (let n = k.lo; n < k.hi; n++) expect(barOf(k, n).L).toBeGreaterThan(barOf(k, n + 1).L);
      for (const acc of [false, true]) {
        const row = layout(k).filter((s) => s.acc === acc);
        for (let i = 1; i < row.length; i++)
          expect(row[i].x - row[i].hw - (row[i - 1].x + row[i - 1].hw)).toBeGreaterThan(1);
      }
      expect(layout(k).filter((s) => !s.acc)).toHaveLength(whites(k).length);
    }
  });
  it('寸法の表の間を補い、外では端の値にする', () => {
    const t = [
      [10, 1],
      [20, 3],
    ] as const;
    expect([5, 10, 15, 20, 30].map((n) => read(t, n))).toEqual([1, 1, 2, 3, 3]);
  });
  it('材料だけを替えると高さが変わり、もとに戻すと同じ板になる', () => {
    const k = KINDS.marimba,
      was = barOf(k, 60);
    expect(makeBar(k, 60, { mat: 'steel' }).modes[0].f).toBeGreaterThan(was.modes[0].f * 1.05);
    expect(makeBar(k, 60, { L: was.L * 0.9 }).modes[0].f).toBeGreaterThan(was.modes[0].f);
    expect(makeBar(k, 60, { h1: was.h[0] * 0.8 }).modes[0].f).toBeLessThan(was.modes[0].f);
    expect(makeBar(k, 60).modes[0].f).toBe(was.modes[0].f);
  });
  it('板の形の行の範囲には、どの楽器でも既定値が入る', () => {
    for (const id of KIND_IDS)
      for (const d of Object.values(shapeRows({ len: 100, mid: 100 }, midMax(KINDS[id])))) {
        expect(d.v, `${id} ${d.k}`).toBeGreaterThanOrEqual(d.min);
        expect(d.v, `${id} ${d.k}`).toBeLessThanOrEqual(d.max);
      }
  });
  it('共鳴管は 4 分の 1 波長から口の補正を引いた長さで、板の高さが外れると効かなくなる', () => {
    expect(tubeLen(343, 20)).toBeCloseTo(250 - 12.2, 6);
    expect(tuned(440, 440)).toBe(1);
    expect(tuned(noteHz(71), noteHz(69))).toBeLessThan(0.25);
  });
});

describe('板の設定', () => {
  const all = (id: (typeof KIND_IDS)[number]): number[] =>
    Array.from({ length: KINDS[id].hi - KINDS[id].lo + 1 }, (_, i) => KINDS[id].lo + i);
  it.each(KIND_IDS)('%s: 材料を替えても、高さを保つときはどの板も目標から 1 セント以内になる', (id) => {
    const k = KINDS[id],
      rig = plainRig(k);
    for (const mat of Object.keys(MATS) as MatId[]) {
      rig.all.mat = mat;
      for (const n of all(id)) {
        const b = buildBar(k, n, rig);
        expect(Math.abs(cents(b.modes[0].f, noteHz(n))), `${mat} ${n}`).toBeLessThan(1);
        expect(b.mat.id).toBe(mat);
      }
    }
  });
  it('高さを保たないときは、寸法が変わらず高さが変わる', () => {
    const k = KINDS.marimba,
      rig = plainRig(k);
    Object.assign(rig.all, { mat: 'steel', keep: false });
    const b = buildBar(k, 60, rig);
    expect(b.L).toBe(barOf(k, 60).L);
    expect(Math.abs(cents(b.modes[0].f, noteHz(60)))).toBeGreaterThan(50);
  });
  it('割合はすべての板に効き、1 枚だけ変えた板は自分の値を使う', () => {
    const k = KINDS.xylo,
      rig = plainRig(k);
    expect(buildBar(k, 72, rig)).toBe(barOf(k, 72));
    rig.all.len = 90;
    rig.own.set(72, { len: 110, mid: 80 });
    for (const n of all('xylo')) {
      const b = buildBar(k, n, rig),
        was = barOf(k, n);
      expect(b.L / was.L).toBeCloseTo(n === 72 ? 1.1 : 0.9, 9);
      expect(b.h[0] / was.h[0]).toBeCloseTo(n === 72 ? 0.8 : 1, 9);
    }
  });
});

describe('裏での作り直し', () => {
  it('途中で何度頼まれても、終わってからもう 1 回だけやり直す', async () => {
    let runs = 0;
    const notes: boolean[] = [];
    let end: () => void = () => {};
    const done = new Promise<void>((r) => {
      end = r;
    });
    const re = new Rebuild(
      function* () {
        runs++;
        if (runs === 1) for (let i = 0; i < 3; i++) re.request();
        yield;
      },
      (on) => {
        notes.push(on);
        if (!on) end();
      },
    );
    re.request();
    await done;
    expect(runs).toBe(2);
    expect(notes).toEqual([true, true, false]);
  });
});

describe('音', () => {
  const t60 = (id: (typeof KIND_IDS)[number], n: number): number =>
    hitOf(barOf(KINDS[id], n), MALLETS.yarn, 0.1, KINDS[id].tube).ps[0].t60;
  it('木の余韻は金属より短く、共鳴管を付けると音は大きく余韻は短くなる', () => {
    expect(t60('marimba', 72)).toBeLessThan(t60('vibes', 72) / 5);
    const b = barOf(KINDS.marimba, 60),
      on = hitOf(b, MALLETS.yarn, 0.1, true).ps[0],
      off = hitOf(b, MALLETS.yarn, 0.1, false).ps[0];
    expect(Math.abs(on.a)).toBeGreaterThan(Math.abs(off.a) * 2);
    expect(on.t60).toBeLessThan(off.t60);
  });
  it('硬いばちほど、高い振動が強くなる', () => {
    const b = barOf(KINDS.marimba, 60),
      ratio = (['yarn', 'rubber', 'plastic', 'brass'] as const).map((m) => {
        const { ps } = hitOf(b, MALLETS[m], 0.4, true);
        return Math.abs(ps[2].a / ps[0].a);
      });
    for (let i = 1; i < ratio.length; i++) expect(ratio[i]).toBeGreaterThan(ratio[i - 1]);
  });
  it('どの楽器の両端の板でも、波形は有限で、終わりは 0 になる', () => {
    for (const id of KIND_IDS)
      for (const n of [KINDS[id].lo, KINDS[id].hi]) {
        const { ps, tc } = hitOf(barOf(KINDS[id], n), MALLETS.plastic, 0.1, KINDS[id].tube),
          d = render(ps, 48000, tc, 0.2);
        expect(d.every(Number.isFinite)).toBe(true);
        expect(Math.max(...d.subarray(0, 4800))).toBeGreaterThan(0);
        expect(Math.abs(d[d.length - 1])).toBeLessThan(1e-4);
      }
  });
});

describe('曲', () => {
  it('すべての曲のすべての音が、選べる楽器の音域に入る', () => {
    for (const id of KIND_IDS) {
      const k = KINDS[id],
        list = songsFor(k);
      expect(list.length, k.name).toBeGreaterThanOrEqual(2);
      for (const s of list) {
        const { notes, oct } = songFor(s.id, k);
        expect(notes).toHaveLength(s.notes().length);
        expect(Number.isInteger(oct), s.name).toBe(true);
        for (const { n } of notes) {
          expect(n, `${k.name}・${s.name}`).toBeGreaterThanOrEqual(k.lo);
          expect(n, `${k.name}・${s.name}`).toBeLessThanOrEqual(k.hi);
        }
      }
    }
  });
  it('薦める楽器では決めた高さのまま弾き、その楽器の一覧の先頭に並ぶ', () => {
    for (const s of SOURCES) {
      const k = KINDS[s.kind];
      expect(shiftOf(s, k), s.name).toBe(s.up);
      expect(songFor(s.id, k).oct).toBe(0);
    }
    for (const id of KIND_IDS) {
      const own = SOURCES.filter((s) => s.kind === id);
      expect(songsFor(KINDS[id]).slice(0, own.length)).toEqual(own);
    }
  });
  it('マリンバの曲は、最も低い板まで使う', () => {
    for (const id of ['cello', 'prelude'] as const)
      expect(Math.min(...songFor(id, KINDS.marimba).notes.map((x) => x.n))).toBe(KINDS.marimba.lo);
  });
  it('音域に収まらない曲は、一覧に出さず、弾こうとすると例外にする', () => {
    const prelude = SOURCES.filter((s) => s.id === 'prelude');
    expect(songsFor(KINDS.glock)).not.toContain(prelude[0]);
    expect(() => songFor('prelude', KINDS.glock)).toThrow();
  });
  it('音は始まりの順に並び、終わりは小節に収まる', () => {
    for (const s of SOURCES) {
      const { notes, line: l } = songFor(s.id, KINDS[s.kind]);
      for (let i = 1; i < notes.length; i++) expect(notes[i].t).toBeGreaterThanOrEqual(notes[i - 1].t);
      expect(l.end).toBeLessThanOrEqual(l.start(l.bars) + s.bar);
      for (const { v } of notes) expect(v > 0 && v <= 1).toBe(true);
    }
  });
  it('手で写した旋律の前打音は拍の直前に置き、拍を進めない', () => {
    const [g, a, b] = line('(g#5) f#5:1 e5');
    expect(g).toMatchObject({ n: 80, t: -0.12 });
    expect(a).toMatchObject({ n: 78, t: 0, d: 1 });
    expect(b).toMatchObject({ n: 76, t: 1, d: 1 });
    expect(() => line('h5')).toThrow();
  });
});

describe('弱起と演奏', () => {
  it('古いフランスの歌は半拍の弱起で始まり、低音のある小節の頭を強く弾く', () => {
    const { line, notes } = songFor('french', KINDS.vibes);
    expect(line.bars).toBe(32);
    expect([line.start(1), line.start(2), line.start(3)]).toEqual([0, 2.5, 4.5]);
    const at = (b: number): number => Math.max(...notes.filter((n) => n.t === b).map((n) => n.v));
    expect(at(0.5)).toBe(1);
    expect(at(0)).toBeLessThan(at(0.5));
  });
  it('テンポを何度替えても、演奏の位置は戻らず、音を飛ばさない', () => {
    vi.useFakeTimers();
    vi.stubGlobal('document', { hidden: false });
    let now = 10;
    const hits: number[] = [],
      song = songFor('galop', KINDS.xylo),
      p = new Player({ now: () => now, strike: (n) => hits.push(n.t), ended: () => undefined });
    p.start(song, 0, 1);
    /* 最初の間にいる間も、弾き始めた拍より前を指さない */
    expect(p.pos).toBe(0);
    now += 3;
    p.pump();
    const was = p.pos;
    hits.length = 0;
    for (let k = 1; k <= 20; k++) p.retime(1 + k / 100);
    expect(p.pos).toBeCloseTo(was, 9);
    expect(hits[0]).toBe(song.notes.find((n) => n.t >= was)?.t);
    p.stop();
  });
});

describe('音の出口', () => {
  it('鳴らさなくなって 30 秒たつと AudioContext を休ませ、suspend のあとは時間を数えない', async () => {
    vi.useFakeTimers();
    const fakes = stubAudio();
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const s = new Sound(-12);
    expect(await s.ready()).not.toBeNull();
    const [ac] = fakes.acs;
    vi.advanceTimersByTime(30000);
    expect(ac.suspend).toHaveBeenCalledTimes(1);
    await s.ready();
    s.suspend();
    expect(vi.getTimerCount()).toBe(0);
  });
});
