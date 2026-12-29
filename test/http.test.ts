import { describe, expect, it } from 'vitest';
import { aboutHeader, type Exchange, HOUR, moves, type OpenOption, type Page, World } from '../src/tools/http/core';
import { STEPS } from '../src/tools/http/how';
import { LINES, lineOf, PARAMS } from '../src/tools/http/params';
import { type Cache, type Cond, Load, pageOf, type Ver } from '../src/tools/http/sim';
import { explain, STAGES, Talk } from '../src/tools/http/talk';

const visit = (w: World, path: string, o?: OpenOption): { list: Exchange[]; page: Page } => {
  const g = w.open(path, o),
    list: Exchange[] = [];
  let r = g.next();
  for (; !r.done; r = g.next()) list.push(r.value);
  return { list, page: r.value };
};
const codes = (l: Exchange[]): (number | string)[] => l.map((e) => (e.cached ? `c${e.status}` : e.status));
const req = (e: Exchange, n: string): string | undefined => e.req.find((h) => h[0] === n)?.[1];
const res = (e: Exchange, n: string): string | undefined => e.res.find((h) => h[0] === n)?.[1];

describe('水族館のサーバとブラウザ', () => {
  it('2 回目は HTML が 304、画像は有効期間の間は送信しない', () => {
    const w = new World(),
      a = visit(w, '/');
    expect(codes(a.list)).toEqual([200, 200]);
    const b = visit(w, '/');
    expect(codes(b.list)).toEqual([304, 'c200']);
    expect(req(b.list[0], 'If-None-Match')).toBe(res(a.list[0], 'ETag'));
    expect(b.list[0].size).toBe(0);
  });
  it('有効期間を過ぎた画像は確認して 304 になり、また 1 時間使える', () => {
    const w = new World();
    visit(w, '/');
    w.now += HOUR;
    expect(codes(visit(w, '/').list)).toEqual([304, 304]);
    w.now += HOUR - 1;
    expect(codes(visit(w, '/').list)).toEqual([304, 'c200']);
  });
  it('お知らせが更新されると ETag が変わり、本文を受信し直す', () => {
    const w = new World();
    visit(w, '/');
    w.news++;
    const e = visit(w, '/').list[0];
    expect(e.status).toBe(200);
    expect(req(e, 'If-None-Match')).toBeDefined();
    expect(req(e, 'If-None-Match')).not.toBe(res(e, 'ETag'));
    expect(w.seenNews).toBe(1);
  });
  it('言語ごとに別のデータとして保存する', () => {
    const w = new World();
    visit(w, '/animals');
    w.lang = 'en';
    const { list } = visit(w, '/animals');
    expect(list[0].status).toBe(200);
    expect(req(list[0], 'If-None-Match')).toBeUndefined();
    expect(res(list[0], 'Content-Language')).toBe('en');
    expect(list.slice(1).every((e) => e.cached)).toBe(true);
    w.lang = 'ja';
    expect(visit(w, '/animals').list[0].status).toBe(304);
  });
  it('301 はキャッシュし、再読み込みではもう一度サーバに聞く', () => {
    const w = new World(),
      a = visit(w, '/events');
    expect(a.list.map((e) => [e.status, e.path])).toEqual([
      [301, '/events'],
      [200, '/shows'],
      [200, '/img/dolphin.png'],
    ]);
    expect(codes(visit(w, '/events').list)).toEqual(['c301', 304, 'c200']);
    expect(codes(visit(w, '/events', { reload: true }).list)[0]).toBe(301);
  });
  it('301 のキャッシュは言語を替えても使える', () => {
    const w = new World();
    visit(w, '/events');
    w.lang = 'en';
    expect(codes(visit(w, '/events').list)).toEqual(['c301', 200, 'c200']);
  });
  it('会員のページはログインするまで 302、ログインすると 303 と Cookie', () => {
    const w = new World();
    expect(visit(w, '/member')).toMatchObject({ page: 'login', list: [{ status: 302 }, { status: 200 }] });
    const { list, page } = visit(w, '/login', { post: true });
    expect(page).toBe('member');
    expect(list.map((e) => `${e.method} ${e.path} ${e.status}`)).toEqual([
      'POST /login 303',
      'GET /member 200',
      'GET /img/card.png 200',
    ]);
    expect(res(list[0], 'Set-Cookie')).toContain(req(list[1], 'Cookie'));
    expect(codes(visit(w, '/member').list)[0]).toBe(200);
  });
  it('混雑は 503、故障は 500、ないページは 404', () => {
    const w = new World();
    expect(visit(w, '/fish')).toMatchObject({ page: '404', list: [{ status: 404 }] });
    w.mode = 'busy';
    expect(visit(w, '/')).toMatchObject({ page: '503', list: [{ status: 503 }] });
    w.mode = 'broken';
    expect(visit(w, '/login', { post: true })).toMatchObject({ page: '500', list: [{ status: 500, method: 'POST' }] });
    expect(w.cookie).toBe(false);
  });
  it('表示するヘッダにはすべて説明がある', () => {
    const w = new World();
    const all = ['/', '/', '/events', '/member', '/fish'].flatMap((p) => visit(w, p).list);
    all.push(...visit(w, '/login', { post: true }).list);
    w.mode = 'busy';
    all.push(...visit(w, '/').list);
    for (const [n, v] of all.flatMap((e) => [...e.req, ...e.res])) expect(aboutHeader(n, v), n).not.toBe('');
  });
});

/** いろいろな操作。どれも 1 つ以上のページを開く */
const PLAYS: Record<string, (k: Talk) => (() => void)[]> = {
  同じページを2回: (k) => [() => k.open('/animals'), () => k.open('/animals')],
  お知らせの更新: (k) => [() => k.open('/'), () => k.world.news++, () => k.open('/')],
  転送: (k) => [() => k.open('/events'), () => k.open('/events'), () => k.open('/events', { reload: true })],
  ログイン: (k) => [() => k.open('/member'), () => k.open('/login', { post: true }), () => k.open('/member')],
  言語: (k) => [
    () => k.open('/'),
    () => {
      k.world.lang = 'en';
    },
    () => k.open('/'),
  ],
  有効期間の後: (k) => [
    () => k.open('/animals'),
    () => {
      k.world.now += HOUR;
    },
    () => k.open('/animals'),
  ],
  混雑と故障: (k) => [
    () => {
      k.world.mode = 'busy';
    },
    () => k.open('/'),
    () => {
      k.world.mode = 'broken';
    },
    () => k.open('/login', { post: true }),
  ],
  ないページ: (k) => [() => k.open('/fish'), () => k.back(), () => k.open('/animals/jellyfish'), () => k.back()],
};

/** 段と説明が同じことを言っている。サーバの処理の文が出るのは、その段だけ */
function agree(k: Talk): void {
  const [label, text] = explain(k),
    e = k.now,
    at = `${e.method} ${e.path} ${e.status} t=${k.t}`;
  expect(text, at).not.toBe('');
  if (typeof k.stage === 'number') expect(label, at).toBe(STAGES[k.stage]);
  if (k.stage === 'cache') expect(label, at).toBe('キャッシュの使用');
  if (k.stage === 1) expect(text, at).toBe(e.note);
  /* 301 は「移転済み」の文をレスポンスの説明にも使う */ else if (
    e.note &&
    k.stage !== 'done' &&
    !(k.stage === 2 && k.arrived)
  )
    expect(text, at).not.toContain(e.note);
  if (k.stage === 2 && !k.arrived) expect(text, at).toBe('サーバからのレスポンスを受信中');
  /* 届くまで結果を見せない */
  if (!k.arrived && !e.cached) expect(text, at).not.toMatch(new RegExp(`${e.status}:`));
  expect(k.waits(k.i), at).toBe(!k.arrived);
}

describe('やり取りの段と説明', () => {
  for (const [name, plays] of Object.entries(PLAYS)) {
    for (const dt of [1 / 240, 1 / 60, 1 / 13, 0.5]) {
      it(`${name}: ${Math.round(dt * 1000)} ms ずつ進めても一致する`, () => {
        const k = new Talk();
        for (const f of plays(k)) {
          f();
          if (!k.log.length) continue;
          const seen = new Set<string>();
          agree(k);
          for (let n = 0; k.move(dt) && n < 1e5; n++) {
            agree(k);
            seen.add(`${k.i}:${k.stage}`);
          }
          agree(k);
          expect(k.full).toBe(true);
          expect(k.seen).toBe(k.log.length);
        }
      });
    }
    it(`${name}: 前後に送っても一致し、同じ位置を逆に通る`, () => {
      const k = new Talk();
      for (const f of plays(k)) {
        f();
        if (!k.log.length) continue;
        k.start();
        const go = (d: 1 | -1): string[] => {
          const o: string[] = [];
          for (let n = 0; k.find(d) && n < 200; n++) {
            if (d > 0) k.next();
            else k.prev();
            agree(k);
            while (k.move(1 / 50)) agree(k);
            agree(k);
            o.push(`${k.i}:${k.t}`);
          }
          return o;
        };
        const on = go(1),
          stops = k.stops().map(([i, t]) => `${i}:${t}`);
        expect(on).toEqual(stops.slice(1));
        expect(go(-1)).toEqual(stops.slice(0, -1).reverse());
      }
    });
  }
  it('サーバの処理の段を飛ばさない', () => {
    for (const dt of [1 / 60, 0.5, 2]) {
      const k = new Talk(),
        got = new Set<unknown>();
      k.open('/');
      while (k.move(dt)) if (k.i === 0) got.add(k.stage);
      expect(got.has(1), `dt=${dt}`).toBe(true);
    }
  });
  it('記録の前のやり取りは終わった状態で見せる', () => {
    const k = new Talk();
    k.open('/');
    while (k.move(0.05));
    k.open('/events');
    while (k.move(0.05));
    k.view(0);
    expect(k.past).toBe(true);
    expect(k.stage).toBe('done');
    expect(k.drawn).toBe(1);
    agree(k);
    k.next();
    expect(k.i).toBe(1);
  });
  it('転送のやり取りは描画の段を持たない', () => {
    const k = new Talk();
    k.open('/events');
    let bad = false;
    while (k.move(1 / 60)) bad ||= moves(k.now) && k.stage === 3;
    expect(bad).toBe(false);
    expect(k.visit).toMatchObject({ page: 'shows', url: '/shows' });
  });
  it('前のページに戻る', () => {
    const k = new Talk();
    k.open('/');
    k.finish();
    k.open('/animals');
    k.finish();
    k.back();
    expect(k.visit.url).toBe('/');
    expect(k.history).toEqual(['/']);
    k.back();
    expect(k.history).toEqual(['/']);
  });
});

describe('読み込みの途中の操作', () => {
  const run = (k: Talk, sec: number): void => {
    for (let t = 0; t < sec && k.move(1 / 60); t += 1 / 60);
  };
  const opened = (...paths: string[]): Talk => {
    const k = new Talk();
    for (const p of paths) {
      k.open(p);
      k.finish();
    }
    return k;
  };
  it('別のページを開くと、届いていないやり取りは記録にもキャッシュにも残らない', () => {
    const k = opened('/');
    k.open('/animals');
    run(k, 0.3);
    k.open('/shows');
    k.finish();
    expect(k.log.map((e) => e.path)).toEqual(['/', '/img/top.png', '/shows', '/img/dolphin.png']);
    expect(k.history).toEqual(['/', '/shows']);
    k.open('/animals');
    expect(codes(k.log.slice(4))).toEqual([200, 200, 200, 200, 200, 200]);
  });
  it('途中まで届いた分は残る', () => {
    const k = opened('/');
    k.open('/animals');
    while (k.i < 4) k.move(1 / 60);
    k.open('/');
    k.finish();
    expect(k.log.slice(2, 4).map((e) => e.path)).toEqual(['/animals', '/img/jellyfish.png']);
    expect(k.history).toEqual(['/', '/animals', '/']);
    k.open('/animals');
    expect(codes(k.log.slice(6))).toEqual([304, 'c200', 200, 200, 200, 200]);
  });
  it('ログインの途中でやめると Cookie は残らず、届いた後なら残る', () => {
    const k = opened('/login');
    k.open('/login', { post: true });
    run(k, 0.3);
    k.open('/');
    expect(k.world.cookie).toBe(false);
    k.finish();
    k.open('/login', { post: true });
    while (k.i === 3) k.move(1 / 60);
    k.open('/');
    expect(k.world.cookie).toBe(true);
  });
  it('お知らせは、HTML が届く前にやめると古いまま', () => {
    const k = opened('/');
    k.world.news++;
    k.open('/');
    run(k, 0.3);
    k.open('/animals');
    expect(k.world.seenNews).toBe(0);
  });
  it('途中で戻ると、残していた前のページを開く', () => {
    const k = opened('/', '/animals');
    k.open('/shows');
    run(k, 0.3);
    k.back();
    expect(k.visit.url).toBe('/animals');
    expect(k.history).toEqual(['/', '/animals']);
  });
  it('記録を選んでも、届いていない結果は見せない', () => {
    const k = opened('/');
    k.open('/animals');
    run(k, 0.3);
    k.view(k.i);
    expect(k.moving).toBe(false);
    expect(k.arrived).toBe(false);
    expect(k.drawn).toBe(0);
    expect(k.log.slice(0, k.seen)).toHaveLength(3);
    agree(k);
    k.play();
    while (k.i < 5) k.move(1 / 60);
    k.view(2);
    expect(k.arrived).toBe(true);
    expect(k.stage).toBe(3);
    agree(k);
  });
  it('前のページの記録を選ぶと、読み込みを終わらせてから見せる', () => {
    const k = opened('/');
    k.open('/animals');
    run(k, 0.3);
    k.view(0);
    expect(k.past).toBe(true);
    expect(k.loading).toBe(false);
    expect(k.seen).toBe(k.log.length);
  });
  it('完了の説明は、受信した画像とキャッシュの画像を分ける', () => {
    const k = opened('/');
    expect(explain(k)[1]).toBe('HTML と画像 1 枚を受信');
    k.world.news++;
    k.open('/');
    k.finish();
    expect(explain(k)[1]).toBe('HTML を受信。画像 1 枚はキャッシュを使用');
  });
});

const RES = pageOf(24, 14);
const load = (ver: Ver, o: Partial<Cond> = {}): Load =>
  new Load(RES, { ver, rtt: 0.06, mbps: 20, loss: 0, seed: 1, cache: 'none', ...o }).run();
const VERS: readonly Ver[] = ['1.1', '2', '3'];
/** 30 回の計算の中央の値 [ms] */
const mid = (ver: Ver, o: Partial<Cond>): number =>
  Array.from({ length: 30 }, (_, i) => load(ver, { ...o, seed: i + 1 }).end * 1000).sort((a, b) => a - b)[15];

describe('バージョンの比較', () => {
  it('どの回線の例でも、すべてのファイルがそろう', () => {
    for (const { v, p } of LINES)
      for (const ver of VERS)
        for (const cache of ['none', 'check', 'fresh'] as Cache[]) {
          const l = load(ver, { rtt: p[0] / 1000, mbps: p[1], loss: p[2] / 100, cache });
          expect(l.over, `${v} ${ver} ${cache}`).toBe(true);
          expect(l.tr.every((t) => t.done >= 0 && t.done <= l.end)).toBe(true);
          expect(l.paint).toBeGreaterThan(0);
          expect(l.paint).toBeLessThanOrEqual(l.end);
        }
  });
  it('最初のリクエストまでの準備は 2 往復・2 往復・1 往復', () => {
    expect(VERS.map((v) => Math.round((load(v).reqs[0].t0 / 0.06) * 100) / 100)).toEqual([2, 2, 1]);
  });
  it('接続は HTTP/1.1 が 6 本、ほかは 1 本', () => {
    expect(VERS.map((v) => load(v).flows.length)).toEqual([6, 1, 1]);
  });
  it('損失がなければ、解説のとおりの順に速い', () => {
    for (const { p } of LINES.filter((l) => !l.p[2])) {
      const [a, b, c] = VERS.map((v) => load(v, { rtt: p[0] / 1000, mbps: p[1] }).end);
      expect(a).toBeGreaterThan(b);
      expect(b).toBeGreaterThan(c);
    }
  });
  it('有効期間内のキャッシュでは HTTP/1.1 と HTTP/2 の差がなくなる', () => {
    const [a, b, c] = VERS.map((v) => load(v, { cache: 'fresh' }).end);
    expect(a).toBeCloseTo(b, 6);
    expect(b - c).toBeCloseTo(0.06, 6);
    expect(load('1.1', { cache: 'fresh' }).reqs).toHaveLength(1);
  });
  it('変更の確認では、HTTP/1.1 だけがあまり速くならない', () => {
    const cut = VERS.map((v) => load(v, { cache: 'check' }).end / load(v).end);
    expect(cut[0]).toBeGreaterThan(0.8);
    expect(cut[1]).toBeLessThan(0.65);
    expect(cut[2]).toBeLessThan(0.65);
  });
  it('損失 2 % では、この計算の HTTP/1.1 が最も速い', () => {
    const [a, b, c] = VERS.map((v) => mid(v, { loss: 0.02 }));
    expect(a).toBeLessThan(c);
    expect(c).toBeLessThanOrEqual(b);
  });
  it('損失に気づくのは、同じ接続で後から送ったパケットが 3 個届いた後', () => {
    for (const ver of VERS) {
      const l = load(ver, { loss: 0.03, seed: 5 }),
        lost = l.pkts.filter((p) => p.lost && p.known);
      expect(lost.length).toBeGreaterThan(0);
      for (const p of lost) {
        const again = l.pkts.find((q) => q.conn === p.conn && q.seq === p.seq && q.re === p.re + 1);
        if (!again) continue;
        const after = l.pkts.filter(
          (q) => q.conn === p.conn && q.id > p.id && q.got && q.got + 0.03 <= again.sent + 1e-9,
        );
        const late = again.sent >= p.at + 1.5 * 0.06 - 1e-9;
        expect(after.length >= 3 || late, `${ver} ${p.id}`).toBe(true);
      }
    }
  });
  it('同じシードなら同じ結果になる', () => {
    expect(load('2', { loss: 0.02 }).end).toBe(load('2', { loss: 0.02 }).end);
  });
});

describe('条件としくみ', () => {
  it('値の組から回線の例を引く', () => {
    expect(lineOf({ rtt: 60, mbps: 20, loss: 0 })).toBe('mobile');
    expect(lineOf({ rtt: 61, mbps: 20, loss: 0 })).toBe('');
    expect(lineOf({ rtt: PARAMS[0].v, mbps: PARAMS[1].v, loss: PARAMS[2].v })).toBe('mobile');
  });
  it('回線の例は範囲の中にある', () => {
    for (const { p } of LINES)
      PARAMS.forEach((d, i) => {
        expect(p[i]).toBeGreaterThanOrEqual(d.min);
        expect(p[i]).toBeLessThanOrEqual(d.max);
      });
  });
  it('しくみの図には名前があり、数の書き間違いがない', () => {
    for (const s of STEPS) {
      expect(s.fig).toMatch(/role="img" aria-label="[^"]+"/);
      expect(s.fig).not.toMatch(/NaN|undefined/);
    }
  });
});
