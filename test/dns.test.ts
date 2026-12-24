/** DNS のページ: 階層をたどる問い合わせ、キャッシュと有効期間、もしもの場面、動きの並び、説明、図 */
import { describe, expect, it } from 'vitest';
import { mapSvg, NARROW, WIDE } from '../src/tools/dns/art';
import {
  ADDR,
  type Ask,
  enter,
  HOMES,
  type Home,
  MOVED,
  MOVER,
  NAMES,
  NO_TTL,
  NS_TTL,
  SCENES,
  type Scene,
  SRVS,
  TIMEOUT,
  World,
} from '../src/tools/dns/core';
import { crosses, packets, pills } from '../src/tools/dns/figure';
import { STEPS } from '../src/tools/dns/how';
import { cached, cacheState } from '../src/tools/dns/panels';
import { ending, foundAt, left, outcome, plan, Todos, TRY } from '../src/tools/dns/story';

/** 開いて、答えをキャッシュに書く */
const go = (w: World, h: Home, name: string): Ask => {
  const a = w.ask(h, name);
  w.learn(a);
  return a;
};
const path = (a: Ask): string[] => a.steps.map((s) => s.to);
const scene = (v: Scene, ttl = 3600): World => {
  const w = new World();
  w.ttl = ttl;
  enter(w, v);
  return w;
};

describe('階層をたどる問い合わせ', () => {
  it('初めはルート・TLD・権威の順に聞き、アドレスが分かる', () => {
    const a = go(new World(), 0, MOVER);
    expect(path(a)).toEqual(['.', 'com', 'example.com']);
    expect([a.by, a.rec?.val, a.ms]).toEqual(['srv', ADDR[MOVER], 72]);
  });
  it('2 回目は家のキャッシュで済み、同じキャッシュサーバの家は問い合わせを省く', () => {
    const w = new World();
    go(w, 0, MOVER);
    expect(go(w, 0, MOVER)).toMatchObject({ by: 'home', steps: [], ms: 0 });
    expect(go(w, 1, MOVER)).toMatchObject({ by: 'ks', steps: [], ms: 10 });
    expect(path(go(w, 2, MOVER))).toHaveLength(3);
  });
  it('案内がキャッシュにあれば、途中の段から始める', () => {
    const w = new World();
    go(w, 0, MOVER);
    expect(path(w.ask(0, 'blog.example.com'))).toEqual(['example.com']);
    w.ks.k0.delete('example.com');
    expect(path(w.ask(0, 'blog.example.com'))).toEqual(['com', 'example.com']);
    expect(path(w.ask(0, 'www.example.org'))).toEqual(['.', 'org', 'example.org']);
  });
  it('存在しない名前は、ないという答えを 1 時間を上限にキャッシュする', () => {
    const w = new World();
    w.ttl = 86400;
    const a = go(w, 0, 'wwww.example.com');
    expect([a.rec?.kind, a.rec?.ttl]).toEqual(['no', NO_TTL]);
    expect(w.ask(0, 'wwww.example.com').by).toBe('home');
    w.now += NO_TTL;
    expect(path(w.ask(0, 'wwww.example.com'))).toEqual(['example.com']);
  });
  it('開く前に出す問い合わせの数は、実際の数と合う', () => {
    for (const { v } of SCENES) {
      const w = scene(v);
      for (const h of HOMES)
        for (const { name } of NAMES) {
          const n = w.need(h, name),
            a = go(w, h, name);
          expect(n, `${v} ${h} ${name}`).toBe(a.ksLost ? undefined : a.steps.length);
        }
    }
    expect(cacheState(scene('ks'), 0, 'blog.example.com')).toContain('キャッシュサーバが停止中');
    expect(cacheState(scene('root'), 0, 'www.example.org')).toContain('開くと 1 か所');
  });
});

describe('有効期間', () => {
  it('アドレスは有効期間が過ぎると聞き直し、案内は 48 時間残る', () => {
    const w = new World();
    go(w, 0, MOVER);
    w.now = 3599;
    expect(w.ask(0, MOVER).by).toBe('home');
    w.now = 3600;
    expect(path(w.ask(0, MOVER))).toEqual(['example.com']);
    w.now = NS_TTL;
    expect(path(w.ask(0, MOVER))).toHaveLength(3);
  });
  it('キャッシュサーバから受け取った答えは、残り時間も受け継ぐ', () => {
    const w = new World();
    go(w, 0, MOVER);
    w.now = 3000;
    expect(go(w, 1, MOVER).rec?.exp).toBe(3600);
  });
  it('残り時間は、1 分までは秒、その後は分に切り上げる', () => {
    expect([1, 59.2, 60, 61, 3000, 3600, 5400, NS_TTL].map(left)).toEqual([
      'あと 1 秒',
      'あと 60 秒',
      'あと 60 秒',
      'あと 2 分',
      'あと 50 分',
      'あと 1 時間',
      'あと 1 時間 30 分',
      'あと 48 時間',
    ]);
  });
});

describe('もしもの場面', () => {
  it('引っ越しの後は、キャッシュの残る家だけが前のアドレスへ着く', () => {
    const w = scene('move'),
      val = (h: Home): string | undefined => go(w, h, MOVER).rec?.val;
    expect([val(0), val(1), val(2)]).toEqual([ADDR[MOVER], ADDR[MOVER], MOVED]);
    w.now += 3600;
    expect([val(0), val(1)]).toEqual([MOVED, MOVED]);
  });
  it('家のキャッシュだけを削除しても、キャッシュサーバの古い答えが返る', () => {
    const w = scene('move');
    w.homes[0].delete(MOVER);
    const a = go(w, 0, MOVER);
    expect([a.by, a.rec?.val]).toEqual(['ks', ADDR[MOVER]]);
    expect(outcome(w, a)).toEqual(['引っ越し前のサイト', 'old']);
  });
  it.each<[Scene, Home, string, boolean]>([
    ['auth', 0, MOVER, true],
    ['auth', 2, MOVER, false],
    ['tld', 0, 'blog.example.com', true],
    ['tld', 2, MOVER, false],
    ['root', 0, 'blog.example.com', true],
    ['root', 0, 'www.example.org', false],
    ['ks', 0, MOVER, true],
    ['ks', 0, 'blog.example.com', false],
    ['ks', 1, MOVER, false],
    ['ks', 2, MOVER, true],
  ])('%s で家 %i から %s を開けるか', (v, h, name, ok) => {
    const a = scene(v).ask(h, name);
    expect(!!a.rec).toBe(ok);
    if (!ok && !a.ksLost) expect([a.steps.at(-1)?.rec, a.steps.at(-1)?.ms]).toEqual([undefined, TIMEOUT]);
  });
  it.each(SCENES.map((s) => s.v).flatMap((v) => [300, 3600, 86400].map((t): [Scene, number] => [v, t])))(
    '%s・有効期間 %i 秒で、試すことを順に行うと最後の文に着く',
    (v, ttl) => {
      const w = scene(v, ttl),
        todos = new Todos(v);
      todos.did(go(w, 0, MOVER));
      for (const x of TRY[v].todo) {
        expect(todos.text(ttl).next).toBe(
          x.text.replace('{T}', { 300: '5 分', 3600: '1 時間', 86400: '1 日' }[ttl] ?? ''),
        );
        if (x.text.includes('削除')) w.homes[x.h].delete(x.n);
        if (x.text.includes('{T}')) w.now += ttl;
        todos.did(go(w, x.h, x.n));
      }
      expect(todos.text(ttl)).toEqual({ end: TRY[v].end });
    },
  );
});

describe('試すことの進み具合', () => {
  it('止まっているサーバを再開して開けたときは、開けない前提の項目を済ませない', () => {
    const w = scene('root'),
      todos = new Todos('root');
    todos.did(go(w, 0, 'blog.example.com'));
    w.down.clear();
    todos.did(go(w, 0, 'www.example.org'));
    expect(todos.text(w.ttl).end).toBeUndefined();
  });
});

/** 場面 × 家 × 名前のすべて */
const ALL = SCENES.flatMap(({ v }) =>
  HOMES.flatMap((h) => NAMES.map(({ name }): [Scene, Home, string] => [v, h, name])),
);

describe('動きと説明', () => {
  it.each(ALL)('%s・家 %i・%s の動きはすき間なく続き、終わると learn と同じキャッシュになる', (v, h, name) => {
    const w = scene(v),
      a = w.ask(h, name),
      { moves, end } = plan(w, a);
    moves.forEach((m, i) => {
      expect(m.t0).toBeCloseTo(i ? moves[i - 1].t1 : 0.15, 9);
      expect(m.t1).toBeGreaterThan(m.t0);
      expect(m.say).toMatch(/。$/);
      expect(m.say + m.label).not.toMatch(/undefined|NaN/);
    });
    expect(end).toBeGreaterThan(moves.at(-1)?.t1 ?? 0);
    for (const { put } of moves)
      if (put) (typeof put.at === 'string' ? w.ks[put.at] : w.homes[put.at]).set(put.rec.key, put.rec);
    const w2 = scene(v);
    w2.learn(w2.ask(h, name));
    expect([w.homes, w.ks]).toEqual([w2.homes, w2.ks]);
    expect(ending(w, a)).toMatch(/。$/);
    expect(ending(w, a) + foundAt(a) + outcome(w, a)[0]).not.toMatch(/undefined|NaN/);
  });
  it('最後の動きは、答えのアドレスのサイトへ向かう', () => {
    const to = (v: Scene, h: Home, name: string): string | undefined => {
      const w = scene(v);
      return plan(w, w.ask(h, name)).moves.at(-1)?.to;
    };
    expect(to('normal', 0, MOVER)).toBe('www');
    expect(to('move', 0, MOVER)).toBe('www');
    expect(to('move', 2, MOVER)).toBe('neo');
    expect(to('normal', 0, 'blog.example.com')).toBe('blog');
    expect(to('auth', 2, MOVER)).toBe('home');
  });
});

describe('図の下の一覧', () => {
  it('期限の切れたものを除き、案内を先に並べる', () => {
    const w = new World();
    go(w, 0, MOVER);
    expect(cached(w, w.ks.k0).map((r) => r.key)).toEqual(['com', 'example.com', MOVER]);
    w.now = 3600;
    expect(cached(w, w.ks.k0).map((r) => r.key)).toEqual(['com', 'example.com']);
  });
  it('サイトの欄に、キャッシュのある所と残り時間を出す', () => {
    const w = scene('move');
    expect(cacheState(w, 0, MOVER)).toMatch(/家 1.*キャッシュサーバ 1.*古い・あと 50 分/);
    expect(cacheState(w, 1, MOVER)).not.toContain('家 2');
    expect(cacheState(w, 2, MOVER)).toContain('3 か所に問い合わせ');
  });
  it('残り時間が家とキャッシュサーバで違えば、別々に出す', () => {
    const w = new World();
    go(w, 0, MOVER);
    w.ks.k0.delete(MOVER);
    w.now = 600;
    w.learn(w.ask(1, MOVER));
    expect(cacheState(w, 0, MOVER)).toMatch(/家 1.*あと 50 分.*キャッシュサーバ 1.*あと 1 時間/);
  });
});

describe('図', () => {
  it.each([
    ['広い形', WIDE],
    ['狭い形', NARROW],
  ])('%s に、止められるサーバ 9 つと家 3 軒とサイトがある', (_, L) => {
    const svg = mapSvg(L, '#x');
    for (const s of [...SRVS, 'k0', 'k1']) expect(svg).toContain(`data-s="${s}"`);
    expect(svg.match(/data-h="/g)).toHaveLength(HOMES.length);
    for (const v of [...Object.values(ADDR), MOVED]) expect(svg).toContain(v);
    expect(svg).not.toMatch(/NaN|undefined/);
  });
  it.each(ALL)('%s・家 %i・%s のどの時刻でも、封筒が図の中にある', (v, h, name) => {
    for (const L of [WIDE, NARROW]) {
      const w = scene(v),
        a = w.ask(h, name),
        { moves, end } = plan(w, a);
      for (let t = 0; t < end; t += 0.07) {
        const m = moves.find((x) => t >= x.t0 && t < x.t1),
          svg = packets(L, a, m, t, a.steps.length);
        expect(svg).not.toMatch(/NaN|undefined/);
        for (const [, x, y] of svg.matchAll(/translate\((-?[\d.]+) (-?[\d.]+)\)"><(?:ellipse|circle)/g)) {
          expect(Number(x)).toBeGreaterThan(0);
          expect(Number(x)).toBeLessThan(L.W);
          expect(Number(y)).toBeGreaterThan(0);
          expect(Number(y)).toBeLessThan(L.H);
        }
      }
      expect(pills(L, w, name) + crosses(L, w)).not.toMatch(/NaN|undefined/);
    }
  });
});

describe('しくみ', () => {
  it('7 段で、どれも図と文がある', () => {
    expect(STEPS).toHaveLength(7);
    for (const s of STEPS) {
      expect(s.fig).not.toMatch(/NaN|undefined/);
      expect(s.p).toMatch(/。$/);
    }
  });
});
