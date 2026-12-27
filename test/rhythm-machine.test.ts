import { describe, expect, it } from 'vitest';
import { History } from '../src/tools/rhythm-machine/history';
import { CLOSED_HAT, CRASH, KEYS, OPEN_HAT } from '../src/tools/rhythm-machine/kit';
import {
  cleanName,
  defaultName,
  dropMine,
  MAX_MINE,
  NAME_MAX,
  openMine,
  putMine,
  readMine,
} from '../src/tools/rhythm-machine/mine';
import { GROUPS, meterOf, PRESETS } from '../src/tools/rhythm-machine/presets';
import { type Note, Sequencer, type Voice } from '../src/tools/rhythm-machine/sequencer';
import {
  applyEdit,
  byId,
  first,
  type Hit,
  hitsAt,
  initial,
  LETTERS,
  type Level,
  load,
  newPat,
  next,
  removePat,
  resolve,
  type Song,
  save,
  setHit,
  stepSec,
  strokeLevel,
  toggleFill,
} from '../src/tools/rhythm-machine/song';
import { renderPlan, voiceWave } from '../src/tools/rhythm-machine/synth';

/** 8 小節の打点の予定 [時刻, 打点] と、フィルが鳴った小節（1 から） */
function plan(s: Song, bars = 8) {
  const out: [number, Hit[]][] = [],
    fills: number[] = [];
  let p = first();
  for (let j = 0; j < bars * s.n; j++) {
    if (!p.i && resolve(s, p.bar, p.abs).pat.fill) fills.push(p.abs + 1);
    out.push([j * stepSec(s), hitsAt(s, p)]);
    p = next(s, p);
  }
  return { out, fills };
}

describe('プリセット', () => {
  it('試作の 6 つを先頭にこの順で置き、24 にする。鍵と名前は重ならない', () => {
    expect(PRESETS.slice(0, 6).map((p) => p.key)).toEqual(['eight', 'sixteen', 'four', 'shuffle', 'bossa', 'waltz']);
    expect(PRESETS).toHaveLength(24);
    expect(new Set(PRESETS.map((p) => p.key)).size).toBe(PRESETS.length);
    expect(new Set(PRESETS.map((p) => p.name)).size).toBe(PRESETS.length);
  });

  it('メニューの見出しの順に並び、どの見出しにも 1 つ以上ある。試作の 6 つは「定番」', () => {
    const order = GROUPS.map((g) => g.key);
    const at = PRESETS.map((p) => order.indexOf(p.group));
    expect(at.every((x) => x >= 0)).toBe(true);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(new Set(at).size).toBe(GROUPS.length);
    expect(PRESETS.slice(0, 6).every((p) => p.group === 'basic')).toBe(true);
  });

  it('拍子と刻みは 1 種類に偏らない（拍は 2〜5、刻みは 2・3・4）', () => {
    expect(new Set(PRESETS.map((p) => p.beats))).toEqual(new Set([2, 3, 4, 5]));
    expect(new Set(PRESETS.map((p) => p.sub))).toEqual(new Set([2, 3, 4]));
    for (const p of PRESETS) expect(meterOf(p), p.key).toMatch(/^\d+\/(4|8)$/);
  });

  it.each([
    /* 6/8 は付点 4 分音符の 2 拍を 8 分音符 3 つずつ。52 BPM（付点 4 分音符）で 1 小節は 60 / 52 × 2 秒 */
    ['ballad68', '6/8', 2, 3, (60 / 52) * 2],
    /* 5/4 は 4 分音符の 5 拍を 8 分音符 2 つずつ */
    ['five', '5/4', 5, 2, (60 / 150) * 5],
    /* シャッフルは 4 拍を 3 連符に分ける */
    ['shuffle', '4/4', 4, 3, (60 / 106) * 4],
  ] as const)('%s は %s: 拍 %d・1 拍の刻み %d・1 小節 %f 秒', (key, meter, beats, sub, bar) => {
    const i = PRESETS.findIndex((p) => p.key === key),
      s = initial(i);
    expect(meterOf(PRESETS[i])).toBe(meter);
    expect([s.beats, s.sub, s.n]).toEqual([beats, sub, beats * sub]);
    expect(stepSec(s) * s.n).toBeCloseTo(bar, 9);
  });

  it('打点の文字は 1 小節の刻みの数と同じ長さ（空の行も可）で、楽器の名前は楽器の並びにある', () => {
    for (const p of PRESETS)
      for (const rows of [...p.pats, ...p.fills])
        for (const [k, r] of Object.entries(rows)) {
          expect(KEYS, `${p.key} ${k}`).toContain(k);
          expect(r, `${p.key} ${k}`).toMatch(new RegExp(`^([.123]{${p.beats * p.sub}})?$`));
        }
  });

  it('ふだんのパターンは 3〜4 つ、フィルは短いものと長いものの 2 つ。並びは 8 小節で、どのパターンも 1 回は使う', () => {
    for (let i = 0; i < PRESETS.length; i++) {
      const p = PRESETS[i],
        s = initial(i),
        k = p.pats.length;
      expect(k, p.key).toBeGreaterThanOrEqual(3);
      expect(k, p.key).toBeLessThanOrEqual(4);
      expect(s.pats.map((x) => x.fill)).toEqual([...p.pats.map(() => false), true, true]);
      expect(s.pats.map((x) => x.name).join('')).toBe('ABCDEF'.slice(0, k + 2));
      expect(s.song, p.key).toHaveLength(8);
      expect(new Set(s.song), p.key).toEqual(new Set(s.pats.map((x) => x.id)));
      /* 使うフィルは短いフィル。どのパターンも中身がある */
      expect(byId(s, s.fillId)?.name).toBe(LETTERS[k]);
      for (const x of s.pats)
        expect(
          x.grid.flat().some((v) => v),
          `${p.key} ${x.name}`,
        ).toBe(true);
      /* 短いフィルは 1 つ目のパターンと前半が同じで、終わりの方だけが違う。長いフィルはそれより多く違う */
      const half = s.n / 2;
      s.pats[0].grid.forEach((r, x) => {
        expect(s.pats[k].grid[x].slice(0, half), `${p.key} ${KEYS[x]}`).toEqual(r.slice(0, half));
      });
      const diff = (g: number[][]) => g.flat().filter((v, j) => v !== s.pats[0].grid.flat()[j]).length;
      expect(diff(s.pats[k].grid), p.key).toBeGreaterThan(0);
      expect(diff(s.pats[k + 1].grid), p.key).toBeGreaterThan(diff(s.pats[k].grid) / 2);
    }
  });

  it('ハイハットの開と閉を同じ刻みに置かない', () => {
    for (let i = 0; i < PRESETS.length; i++)
      for (const pat of initial(i).pats)
        pat.grid[OPEN_HAT].forEach((v, j) => {
          expect(v && pat.grid[CLOSED_HAT][j], `${PRESETS[i].key} ${pat.name} ${j}`).toBeFalsy();
        });
  });

  it('どのプリセットの 8 小節も: フィルは 4・8 小節目、強のクラッシュは 5 小節目の頭の 1 回、振幅は 1 未満（試作の ?verify）', () => {
    for (let i = 0; i < PRESETS.length; i++) {
      const s = initial(i),
        { out, fills } = plan(s),
        crash = out.filter(([, h]) => h.some(([k, v]) => k === CRASH && v === 3)).length,
        sec = 8 * s.n * stepSec(s),
        wav = renderPlan(out, sec, 22050);
      let peak = 0;
      for (const x of wav) peak = Math.max(peak, Math.abs(x));
      expect(fills, PRESETS[i].key).toEqual([4, 8]);
      /* 強のクラッシュはフィル明けの 1 回だけ（8 小節目のあとは曲の外）。パターンに置いたクラッシュは弱か中（マーチの C） */
      expect(crash, PRESETS[i].key).toBe(1);
      expect(peak, PRESETS[i].key).toBeLessThan(1);
      expect(peak, PRESETS[i].key).toBeGreaterThan(0.2);
    }
  });
});

describe('楽器の音', () => {
  it('どの楽器も音があり、同じ引数なら同じ波形', () => {
    for (const k of KEYS) {
      const a = voiceWave(k, 22050),
        b = voiceWave(k, 22050);
      let peak = 0;
      for (const x of a) peak = Math.max(peak, Math.abs(x));
      expect(peak, k).toBeGreaterThan(0.05);
      expect(peak, k).toBeLessThan(1.5);
      expect(a, k).toEqual(b);
      /* 終わりは丸めてある */
      expect(Math.abs(a[a.length - 1]), k).toBeLessThan(0.01);
    }
  });

  it('閉じたハイハットで、前の開いたハイハットを止める', () => {
    const rate = 22050,
      o = OPEN_HAT,
      c = CLOSED_HAT,
      open = renderPlan([[0, [[o, 3]]]], 0.5, rate),
      cut = renderPlan(
        [
          [0, [[o, 3]]],
          [0.1, [[c, 1]]],
        ],
        0.5,
        rate,
      );
    const tailEnergy = (w: Float32Array) => w.slice(Math.round(0.2 * rate)).reduce((a, x) => a + x * x, 0);
    expect(tailEnergy(open)).toBeGreaterThan(0);
    expect(tailEnergy(cut)).toBe(0);
  });
});

describe('鳴らすパターンの決め方', () => {
  it('自動のフィルは演奏の通算の小節で数える（並びの長さが間隔で割り切れなくてもずれない）', () => {
    const s = initial(0);
    s.song = [1, 1, 2];
    s.every = 4;
    const got = Array.from({ length: 12 }, (_, abs) => resolve(s, abs % 3, abs).pat.fill);
    expect(got.map((f, i) => (f ? i + 1 : 0)).filter(Boolean)).toEqual([4, 8, 12]);
  });

  it('フィルの次の小節の頭はクラッシュ。切ればクラッシュしない', () => {
    const s = initial(0),
      pos = { bar: 4, abs: 4, i: 0 };
    expect(hitsAt(s, pos).some(([k, v]) => k === CRASH && v === 3)).toBe(true);
    s.crash = false;
    expect(hitsAt(s, pos).some(([k]) => k === CRASH)).toBe(false);
  });

  it('消音した楽器は鳴らさない', () => {
    const s = initial(0);
    s.mutes[CLOSED_HAT] = true;
    expect(hitsAt(s, first()).some(([k]) => k === CLOSED_HAT)).toBe(false);
  });

  it('フィルの指定を外すと、使うフィルはほかのフィルへ移る', () => {
    /* 8 ビートの棚は A B C と、短いフィル D・長いフィル E。使うフィルは D */
    const s = initial(0);
    toggleFill(s, s.pats[3]);
    expect(s.fillId).toBe(5);
    toggleFill(s, s.pats[4]);
    expect(s.fillId).toBe(null);
  });

  it('棚から外すと並びからも外し、空なら残りのパターンを置く', () => {
    const s = initial(0);
    s.song = [4];
    removePat(s, 4);
    expect(s.song).toEqual([1]);
    expect(s.fillId).toBe(5);
    removePat(s, 5);
    expect(s.fillId).toBe(null);
  });
});

describe('保存', () => {
  it('保存した形から同じ曲に戻る', () => {
    const s = initial(3);
    s.bpm = 90;
    s.every = 4;
    s.mutes[2] = true;
    newPat(s, false, s.pats[0]);
    s.song.push(4);
    const t = load(JSON.parse(JSON.stringify(save(s))));
    expect(t).not.toBe(null);
    expect(save(t as Song)).toEqual(save(s));
    expect((t as Song).pats[3].grid).toEqual(s.pats[3].grid);
  });

  it('読めない保存は使わない（楽器の行が文字でない・id が正の小さな整数でない）', () => {
    const rows = save(initial(0));
    rows.pats[0].rows = { kick: [{ toString: null }] as unknown as string };
    expect(load(rows)).toBe(null);
    for (const id of [0, -1, 1.5, 1e20, 2 ** 31]) {
      const bad = save(initial(0));
      bad.pats[0].id = id;
      expect(load(bad), String(id)).toBe(null);
    }
    expect(load(null)).toBe(null);
    expect(load({ v: 1, preset: 'nope', pats: [], song: [], mutes: [] })).toBe(null);
    const bad = save(initial(0));
    bad.pats = [];
    expect(load(bad)).toBe(null);
  });

  it('棚にないパターンを指す小節は、曲全体を捨てずにその小節だけ外す', () => {
    const bad = save(initial(0));
    bad.song = [1, 99, 4, 'x' as unknown as number, 2];
    bad.fillId = 1;
    const t = load(bad) as Song;
    expect(t.song).toEqual([1, 4, 2]);
    /* 使うフィルはフィルに指定したパターンに限る */
    expect(t.fillId).toBe(4);
    bad.song = [98, 99];
    expect((load(bad) as Song).song).toEqual([1]);
  });

  it('次のパターンの id は、保存した値ではなく棚の id から決める', () => {
    const big = save(initial(0));
    big.nextId = 1e20;
    const t = load(big) as Song;
    expect(t.nextId).toBe(6);
    const a = newPat(t, false),
      b = newPat(t, false);
    expect([a.id, b.id]).toEqual([6, 7]);
    expect(load(JSON.parse(JSON.stringify(save(t))))).not.toBe(null);
  });

  it('読むときに、ハイハットの開と閉が同じ刻みにあれば閉を残す（前の版の保存）', () => {
    const old = save(initial(0));
    old.pats[0].rows = { openHat: '2.2.', closedHat: '3..1', kick: '3...' };
    const g = (load(old) as Song).pats[0].grid;
    expect(g[OPEN_HAT].slice(0, 4)).toEqual([0, 0, 2, 0]);
    expect(g[CLOSED_HAT].slice(0, 4)).toEqual([3, 0, 0, 1]);
  });

  it('保存する前にも、棚にないパターンを指す小節を外す（開いている曲は変えない）', () => {
    const s = initial(0);
    s.song.splice(1, 0, 42);
    expect(save(s).song).toEqual([1, 1, 2, 4, 1, 1, 3, 5]);
    expect(s.song).toHaveLength(9);
  });
});

describe('ハイハット', () => {
  it('開と閉を同じ刻みに置くと、もう片方を消す', () => {
    const p = initial(0).pats[0];
    p.grid[CLOSED_HAT][0] = 3;
    expect(setHit(p, OPEN_HAT, 0, 2)).toBe(CLOSED_HAT);
    expect([p.grid[OPEN_HAT][0], p.grid[CLOSED_HAT][0]]).toEqual([2, 0]);
    expect(setHit(p, CLOSED_HAT, 0, 1)).toBe(OPEN_HAT);
    expect([p.grid[OPEN_HAT][0], p.grid[CLOSED_HAT][0]]).toEqual([0, 1]);
    /* 消すときと、ほかの楽器は触らない */
    expect(setHit(p, CLOSED_HAT, 0, 0)).toBe(-1);
    p.grid[OPEN_HAT][2] = 2;
    expect(setHit(p, 0, 2, 3)).toBe(-1);
    expect(p.grid[OPEN_HAT][2]).toBe(2);
  });
});

describe('取り消し', () => {
  it('テンポと自動のフィルの間隔は戻さない。プリセットを戻すときだけ戻す', () => {
    const h = new History(),
      s = initial(0);
    h.push(s, 1);
    s.pats = s.pats.map((p) => ({ ...p, grid: p.grid.map((r) => r.map(() => 0 as const)) }));
    s.bpm = 200;
    s.every = 8;
    const r = h.undo(s);
    expect(r?.rebuilt).toBe(false);
    expect(r?.song.pats[0].grid).toEqual(initial(0).pats[0].grid);
    expect(r?.song.bpm).toBe(200);
    expect(r?.song.every).toBe(8);

    const u = initial(0);
    u.crash = false;
    u.bpm = 99;
    h.push(u, 1, true);
    const w = initial(5);
    const back = h.undo(w);
    expect(back?.rebuilt).toBe(true);
    expect(back?.song.preset).toBe(0);
    expect(back?.song.crash).toBe(false);
    expect(back?.song.bpm).toBe(99);
  });

  it('並びを変えた操作を戻すと、演奏の位置を戻した並びに合わせる（差し込み・外す・動かす）', () => {
    /* 8 ビートの並び A A B D A A C E の 5 小節目（A）を演奏中に編集して戻す。
       want は戻したあとの演奏の位置。鳴っていた小節を外したときは、外したあと前の小節にいたことになるので 4 小節目 */
    const edits = [
      [{ op: 'ins', at: 0, pid: 2 }, 4],
      [{ op: 'rm', at: 0 }, 4],
      [{ op: 'rm', at: 4 }, 3],
      [{ op: 'move', from: 4, at: 0 }, 4],
      [{ op: 'move', from: 0, at: 8 }, 4],
    ] as const;
    for (const [e, want] of edits) {
      const s = initial(0),
        r = rig(s),
        bar = s.n * stepSec(s),
        h = new History();
      r.seq.start();
      r.run(0.022 + 4.5 * bar);
      expect(r.seq.pos.bar).toBe(4);
      h.push(s, 1);
      const order = applyEdit(s, e);
      h.setOrder(order);
      r.seq.reorder(order);
      const u = h.undo(s) as NonNullable<ReturnType<History['undo']>>;
      expect(u.order, e.op).not.toBe(null);
      r.seq.reorder(u.order as number[]);
      r.seq.rebook();
      expect(s.song, e.op).toEqual([1, 1, 2, 4, 1, 1, 3, 5]);
      expect(r.seq.pos.bar, JSON.stringify(e)).toBe(want);
      r.run(0.022 + 5.5 * bar);
      expect(r.seq.pos.bar, JSON.stringify(e)).toBe(want + 1);
    }
  });

  it('並びを変えない操作を戻しても order は返さない', () => {
    const h = new History(),
      s = initial(0);
    h.push(s, 1);
    s.pats[0].grid[0][0] = 3;
    expect(h.undo(s)?.order).toBe(null);
  });

  it('使うフィルの切り替えも戻す', () => {
    const h = new History(),
      s = initial(0),
      d = newPat(s, true, s.pats[3]);
    h.push(s, 3);
    s.fillId = d.id;
    expect(h.undo(s)?.song.fillId).toBe(4);
  });
});

/* ---------- 演奏の時刻（偽の時計と音） ---------- */

interface Ev {
  t: number;
  abs: number;
  i: number;
  hits: readonly Hit[];
  live: boolean;
}

function rig(s: Song) {
  let now = 0;
  const evs: Ev[] = [];
  /* 予約する刻みの位置は、予約の直前の cursor（次に予約する刻み）から読む */
  const cursor = () => (seq as unknown as { cursor: { abs: number; i: number } }).cursor;
  const voice: Voice = {
    emit(hits, t): Note {
      const e: Ev = { t, abs: cursor().abs, i: cursor().i, hits, live: true };
      evs.push(e);
      return {
        hat: null,
        cancel: () => {
          if (e.t > now) e.live = false;
        },
      };
    },
  };
  const song = { s };
  const seq = new Sequencer({ song: () => song.s, now: () => now, voice: () => voice, ahead: () => 0.12 });
  /** 時計を進め、24 ms ごとにタイマを回す */
  const run = (to: number) => {
    while (now + 0.024 <= to) {
      now += 0.024;
      seq.schedule();
    }
    now = to;
    seq.schedule();
  };
  const live = () => evs.filter((e) => e.live);
  return { seq, run, live, setNow: (t: number) => (now = t), now: () => now, song };
}

describe('演奏の時刻', () => {
  it('一時停止からの再開で、鳴らした刻みを 2 度予約しない', () => {
    const s = initial(0);
    s.bpm = 240;
    const r = rig(s),
      dt = stepSec(s);
    r.seq.start();
    /* 2 拍目の先頭（刻み 4）の発音の時刻ちょうどで止める */
    r.run(0.022 + 4 * dt);
    r.seq.stop();
    r.run(r.now() + 0.5);
    r.seq.start();
    r.run(r.now() + 1);
    const keys = r.live().map((e) => `${e.abs}:${e.i}`);
    expect(new Set(keys).size).toBe(keys.length);
    /* 抜けもない */
    const last = r.live().at(-1) as Ev;
    expect(keys.length).toBe(last.abs * s.n + last.i + 1);
  });

  it('止めた刻みの残りの時間を保って再開する', () => {
    const s = initial(0),
      r = rig(s),
      dt = stepSec(s);
    r.seq.start();
    r.run(0.022 + 2.5 * dt);
    r.seq.stop();
    expect(r.seq.pausedPart).toBeCloseTo(0.5, 2);
    r.setNow(10);
    r.seq.start();
    r.run(10.5);
    const after = r.live().filter((e) => e.t >= 10);
    expect(after[0].i).toBe(3);
    expect(after[0].t - 10).toBeCloseTo(0.022 + 0.5 * dt, 6);
  });

  it('テンポを変えた直後の刻みから新しい間隔にする', () => {
    const s = initial(0);
    s.bpm = 40;
    const r = rig(s);
    r.seq.start();
    r.run(0.022 + stepSec(s) * 0.5);
    const t0 = r.now();
    r.seq.tempo(240);
    r.run(r.now() + 1);
    const ts = r.live().map((e) => e.t),
      gaps = ts.slice(2).map((t, j) => t - ts[j + 1]);
    /* 鳴っている刻みの残り半分を新しいテンポで数え直す（0.0625 s の半分）。そのあとは 0.0625 s */
    expect(ts[1] - t0).toBeCloseTo(0.0625 / 2, 6);
    for (const g of gaps) expect(g).toBeCloseTo(0.0625, 6);
  });

  it('弾き始める前に曲の頭へ差し込んだ小節から弾く', () => {
    const s = initial(0),
      r = rig(s),
      c = newPat(s, false);
    r.seq.reorder(applyEdit(s, { op: 'ins', at: 0, pid: c.id }));
    expect(r.seq.pos.bar).toBe(0);
    r.seq.start();
    r.run(0.1);
    expect(r.live()[0].hits).toEqual([]);
  });

  it('演奏中に次の小節の前へ差し込んだ小節を飛ばさない', () => {
    const s = initial(0),
      r = rig(s),
      dt = stepSec(s),
      c = newPat(s, false);
    c.grid[0][0] = 3;
    r.seq.start();
    /* 1 小節目の終わり。次の小節の先頭はもう予約してある */
    r.run(0.022 + (s.n - 0.5) * dt);
    r.seq.reorder(applyEdit(s, { op: 'ins', at: 1, pid: c.id }));
    r.seq.rebook();
    r.run(r.now() + 2 * dt);
    const head = r.live().find((e) => e.abs === 1 && e.i === 0) as Ev;
    expect(head.hits).toEqual([[0, 3]]);
    expect(r.seq.pos.bar).toBe(1);
  });

  it('押して入れたフィルを続けて押しても、鳴っているフィルとクラッシュは途切れない', () => {
    const s = initial(0);
    s.song = [1, 1, 1, 1];
    const r = rig(s),
      dt = stepSec(s),
      bar = s.n * dt,
      fill = s.pats[3].grid;
    r.seq.start();
    r.run(0.022 + 0.5 * bar);
    r.seq.cue();
    expect(r.seq.cued).toBe(true);
    /* 2 小節目（フィル）の途中でもう一度押す */
    r.run(0.022 + 1.5 * bar);
    r.seq.cue();
    r.run(0.022 + 3.5 * bar);
    const bar2 = r.live().filter((e) => e.abs === 1),
      bar3 = r.live().filter((e) => e.abs === 2),
      bar4 = r.live().find((e) => e.abs === 3 && e.i === 0) as Ev;
    const want = (i: number) =>
      fill.map((row, k) => [k, row[i]] as const).filter(([, v]) => v) as unknown as readonly Hit[];
    expect(bar2.map((e) => e.hits)).toEqual(bar2.map((e) => want(e.i)));
    /* フィルの後のフィルも、先頭でクラッシュを鳴らす */
    expect(bar3.map((e) => e.hits.filter(([k]) => k !== CRASH))).toEqual(bar3.map((e) => want(e.i)));
    expect(bar4.hits.some(([k, v]) => k === CRASH && v === 3)).toBe(true);
  });

  it('小節の番号でフィルの次の小節へ移ると、聞いていないフィルのあとのクラッシュは鳴らさない', () => {
    const s = initial(0),
      r = rig(s);
    /* 4 小節目は D（短いフィル） */
    expect(hitsAt(s, { bar: 4, abs: 4, i: 0 }).some(([k]) => k === CRASH)).toBe(true);
    expect(hitsAt(s, { bar: 4, abs: 4, i: 0 }, 4).some(([k]) => k === CRASH)).toBe(false);
    r.seq.seek(4);
    r.seq.start();
    r.run(0.1);
    expect(r.live()[0].hits.some(([k]) => k === CRASH)).toBe(false);
    /* 移った先から続けて弾いたフィルのあとは鳴らす（8 小節目の E の後、曲の先頭） */
    r.run(0.022 + 4.5 * s.n * stepSec(s));
    expect(
      r
        .live()
        .find((e) => e.abs === 8 && e.i === 0)
        ?.hits.some(([k]) => k === CRASH),
    ).toBe(true);
  });

  it('演奏中に打点を変えると、まだ鳴っていない刻みから変わる', () => {
    const s = initial(0),
      r = rig(s),
      dt = stepSec(s);
    r.seq.start();
    r.run(0.022 + 0.5 * dt);
    s.pats[0].grid[0][2] = 3;
    r.seq.rebook();
    r.run(0.022 + 3 * dt);
    const e = r.live().find((x) => x.abs === 0 && x.i === 2) as Ev;
    expect(e.hits.some(([k]) => k === 0)).toBe(true);
  });
});

describe('打点の置き方', () => {
  it('押すと空きは中、打点は中 → 強 → 弱 → 中 の順に替わる', () => {
    const seq: Level[] = [0];
    for (let j = 0; j < 4; j++) seq.push(strokeLevel(seq[j], 'cycle') as Level);
    expect(seq).toEqual([0, 2, 3, 1, 2]);
  });

  it('左でなぞると空きだけを中にし、今ある打点は変えない', () => {
    expect(strokeLevel(0, 'add')).toBe(2);
    for (const v of [1, 2, 3] as const) expect(strokeLevel(v, 'add')).toBe(null);
  });

  it('右クリック・長押し・Delete は消す。空きは変わらない', () => {
    for (const v of [1, 2, 3] as const) expect(strokeLevel(v, 'erase')).toBe(0);
    expect(strokeLevel(0, 'erase')).toBe(null);
  });
});

describe('自分のリズム', () => {
  it('名前を整え、空なら使っていない「リズム N」にする', () => {
    expect(cleanName('  夏の  ビート ')).toBe('夏の ビート');
    expect(cleanName('あ'.repeat(30))).toHaveLength(NAME_MAX);
    const s = initial(0);
    const one = putMine([], defaultName([]), s)?.list ?? [];
    expect(one.map((m) => m.name)).toEqual(['リズム 1']);
    expect(defaultName(one)).toBe('リズム 2');
  });

  it('同じ名前なら上書きし、新しい名前は末尾に足す。数の上限を超える新しい名前は保存しない', () => {
    const s = initial(0);
    let list = putMine([], 'a', s)?.list ?? [];
    s.bpm = 90;
    const r = putMine(list, 'a', s);
    expect(r?.replaced).toBe(true);
    expect(r?.list).toHaveLength(1);
    expect(r?.list[0].song.bpm).toBe(90);
    for (let j = 1; j < MAX_MINE; j++) list = putMine(list, `n${j}`, s)?.list ?? list;
    list = putMine(list, 'a', s)?.list ?? [];
    expect(list).toHaveLength(MAX_MINE);
    expect(putMine(list, 'over', s)).toBe(null);
    /* いっぱいでも上書きはできる */
    expect(putMine(list, 'n3', s)?.replaced).toBe(true);
    expect(dropMine(list, 'n3')).toHaveLength(MAX_MINE - 1);
  });

  it('保存した曲を呼び出すと、パターン・並び・テンポ・使うフィル・間隔・クラッシュ・消音と名前が戻る', () => {
    const s = initial(12);
    s.bpm = 77;
    s.every = 4;
    s.crash = false;
    s.mutes[CLOSED_HAT] = true;
    s.song = [2, 2, 1, s.pats.at(-1)?.id as number];
    s.fillId = s.pats.at(-1)?.id as number;
    s.pats[0].grid[0][0] = 3;
    const [m] = readMine(JSON.parse(JSON.stringify(putMine([], 'x', s)?.list)));
    const t = openMine(m) as Song;
    expect(t.title).toBe('x');
    expect(t.preset).toBe(12);
    expect({ bpm: t.bpm, every: t.every, crash: t.crash, song: t.song, fillId: t.fillId }).toEqual({
      bpm: 77,
      every: 4,
      crash: false,
      song: s.song,
      fillId: s.fillId,
    });
    expect(t.mutes[CLOSED_HAT]).toBe(true);
    expect(t.pats[0].grid).toEqual(s.pats[0].grid);
  });

  it('読むときは、壊れた曲・名前の空や重複を飛ばし、棚にないパターンを指す小節だけを外す', () => {
    const ok = save(initial(0)),
      broken = { ...save(initial(1)), song: [1, 77, 2] };
    const list = readMine([
      { name: 'a', song: ok },
      { name: '  ', song: ok },
      { name: 'a', song: ok },
      { name: 'b', song: { v: 1, preset: 'nope' } },
      { name: 'c', song: broken },
      null,
      'x',
    ]);
    expect(list.map((m) => m.name)).toEqual(['a', 'c']);
    expect(list[1].song.song).toEqual([1, 2]);
    /* 1 曲が思いがけない形（読むと例外になるもの）でも、その曲だけを飛ばす */
    const odd = { name: 'odd', song: ok } as { name: string; song: unknown };
    Object.defineProperty(odd, 'song', {
      get() {
        throw new Error('壊れた曲');
      },
    });
    const kick = { name: 'kick', song: { ...ok, pats: [{ ...ok.pats[0], rows: { kick: [{ toString: null }] } }] } };
    expect(readMine([{ name: 'x', song: ok }, odd, kick, { name: 'y', song: ok }]).map((m) => m.name)).toEqual([
      'x',
      'y',
    ]);
    expect(readMine('x')).toEqual([]);
    expect(readMine(Array.from({ length: 30 }, (_, j) => ({ name: `n${j}`, song: ok })))).toHaveLength(MAX_MINE);
  });

  it('曲の切り替えを戻すと、テンポ・間隔・クラッシュ・消音・名前も戻る（同じプリセットどうしでも）', () => {
    const h = new History(),
      s = initial(0);
    s.title = 'mine';
    s.mutes[CLOSED_HAT] = true;
    s.bpm = 70;
    h.push(s, 1, true);
    const t = initial(0);
    const back = h.undo(t);
    expect(back?.rebuilt).toBe(true);
    expect(back?.song.title).toBe('mine');
    expect(back?.song.bpm).toBe(70);
    expect(back?.song.mutes[CLOSED_HAT]).toBe(true);
  });

  it('作業中の曲の保存にも名前を書き、読むと戻る。名前のない曲には書かない', () => {
    const s = initial(0);
    expect('title' in save(s)).toBe(false);
    s.title = 'abc';
    expect((load(JSON.parse(JSON.stringify(save(s)))) as Song).title).toBe('abc');
  });
});
