import { describe, expect, it } from 'vitest';
import { StartGate } from '../../src/lib/music/start-gate';

/** 終わらせる・失敗させる操作を持つ Promise */
function deferred<T>() {
  let ok: (v: T) => void = () => {},
    ng: (e: unknown) => void = () => {};
  const p = new Promise<T>((a, b) => {
    ok = a;
    ng = b;
  });
  return { p, ok, ng };
}
const tick = () => new Promise<void>((ok) => setTimeout(ok, 0));

describe('StartGate', () => {
  it('load が終わったら、結果を返して待ちを終える', async () => {
    const g = new StartGate(),
      d = deferred<number>(),
      r = g.start(() => d.p);
    expect(g.waiting).toBe(true);
    d.ok(7);
    expect(await r).toBe(7);
    expect(g.waiting).toBe(false);
  });

  it('待つ間にもう一度押したら、中止するだけで、始めない', async () => {
    const g = new StartGate(),
      d = deferred<number>(),
      r = g.start(() => d.p);
    expect(await g.start(async () => 1)).toBeUndefined();
    expect(g.waiting).toBe(false);
    d.ok(7);
    expect(await r).toBeUndefined();
  });

  it('取りやめたあとに押すと、また始める', async () => {
    const g = new StartGate(),
      d = deferred<number>(),
      r = g.start(() => d.p);
    g.cancel();
    expect(g.waiting).toBe(false);
    d.ok(7);
    expect(await r).toBeUndefined();
    expect(await g.start(async () => 2)).toBe(2);
  });

  it('取りやめた load には、live が false になる', async () => {
    const g = new StartGate(),
      d = deferred<void>();
    let live = () => true;
    const r = g.start((l) => {
      live = l;
      return d.p;
    });
    expect(live()).toBe(true);
    g.cancel();
    expect(live()).toBe(false);
    d.ok();
    await r;
  });

  it('取りやめたあとに始めた弾き始めは、古い load が終わっても取りやめない', async () => {
    const g = new StartGate(),
      a = deferred<string>(),
      b = deferred<string>(),
      ra = g.start(() => a.p);
    g.cancel();
    const rb = g.start(() => b.p);
    a.ok('a');
    await tick();
    expect(g.waiting).toBe(true);
    b.ok('b');
    expect(await ra).toBeUndefined();
    expect(await rb).toBe('b');
  });

  it('load が例外になったら、待ちを終えて投げ直す', async () => {
    const g = new StartGate(),
      d = deferred<number>(),
      r = g.start(() => d.p);
    d.ng(new Error('x'));
    await expect(r).rejects.toThrow('x');
    expect(g.waiting).toBe(false);
    expect(await g.start(async () => 3)).toBe(3);
  });

  it('取りやめたあとの例外は、あとから始めた弾き始めの待ちを終えない', async () => {
    const g = new StartGate(),
      a = deferred<number>(),
      b = deferred<number>(),
      ra = g.start(() => a.p);
    g.cancel();
    const rb = g.start(() => b.p);
    a.ng(new Error('x'));
    await expect(ra).rejects.toThrow('x');
    expect(g.waiting).toBe(true);
    b.ok(1);
    expect(await rb).toBe(1);
  });
});
