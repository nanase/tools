import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllGlobals();
});

/** 動きを減らす設定の代わり。reduce を書き換えると、次に読んだ matches から変わる */
function setting() {
  const s = { reduce: false, add: vi.fn() },
    mm = vi.fn(() => ({
      get matches() {
        return s.reduce;
      },
      addEventListener: s.add,
    }));
  vi.stubGlobal('matchMedia', mm);
  return { s, mm };
}

async function load() {
  vi.resetModules();
  return import('../../src/lib/ui/motion');
}

describe('動きを減らす設定（RM）', () => {
  it('matchMedia の無い Node でも import できる', async () => {
    await expect(load()).resolves.toHaveProperty('RM');
  });

  it('import しただけでは matchMedia を呼ばない', async () => {
    const { mm } = setting();
    await load();
    expect(mm).not.toHaveBeenCalled();
  });

  it('matches は読むたびにその時点の設定を返し、問い合わせは 1 度だけ作る', async () => {
    const { s, mm } = setting();
    const { RM } = await load();
    expect(RM.matches).toBe(false);
    s.reduce = true;
    expect(RM.matches).toBe(true);
    expect(mm).toHaveBeenCalledTimes(1);
    expect(mm).toHaveBeenCalledWith('(prefers-reduced-motion: reduce)');
  });

  it('matches を読む前でも change を登録できる', async () => {
    const { s, mm } = setting();
    const { RM } = await load();
    const fn = () => {};
    RM.addEventListener('change', fn);
    expect(mm).toHaveBeenCalledTimes(1);
    expect(s.add).toHaveBeenCalledWith('change', fn);
  });

  it('動きを減らす設定では、動かさずにすぐ終える', async () => {
    const { s } = setting();
    s.reduce = true;
    const { fx, FADE_IN } = await load();
    const el = { animate: vi.fn() },
      done = vi.fn();
    fx(el as unknown as HTMLElement, FADE_IN, 180, done);
    expect(el.animate).not.toHaveBeenCalled();
    expect(done).toHaveBeenCalledOnce();
  });
});
