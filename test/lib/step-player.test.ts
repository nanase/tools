import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setPerfSource } from '../../src/lib/num/clock';
import { bindStepTransport, StepClock } from '../../src/lib/ui/step-player';

/** requestAnimationFrame を手で回す */
let frames: FrameRequestCallback[] = [];
const runFrame = (now: number): void => {
  const fs = frames;
  frames = [];
  for (const f of fs) f(now);
};

beforeEach(() => {
  frames = [];
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => frames.push(f));
  setPerfSource(() => 0);
});
afterEach(() => {
  vi.unstubAllGlobals();
  setPerfSource(null);
});

/** 毎秒 rate 手で total 手まで進み、終わりで止まる再生（データ構造のページと同じ形） */
function player(total: number, rate = 10) {
  const s = { step: 0, draws: 0, frames: [] as number[] };
  const clock = new StepClock({
    frame: (dt) => {
      s.frames.push(dt);
      const k = clock.take(rate, dt);
      if (k <= 0) return;
      s.step = Math.min(total, s.step + k);
      clock.dirty = true;
      if (s.step >= total) clock.set(false);
    },
    draw: () => {
      s.draws++;
    },
  });
  return { s, clock };
}

describe('StepClock', () => {
  it('再生すると経過時間に合わせて手が進み、端数は次へ持ち越す', () => {
    const { s, clock } = player(100);
    clock.set(true);
    expect(frames).toHaveLength(1);
    runFrame(50);
    expect(s.step).toBe(0);
    runFrame(100);
    expect(s.step).toBe(1);
    runFrame(180);
    expect(s.step).toBe(1);
    runFrame(250);
    expect(s.step).toBe(2);
    expect(clock.acc).toBeCloseTo(0.5);
    expect(s.draws).toBe(2);
  });

  it('一時停止すると次のフレームを頼まず、手も進まない', () => {
    const { s, clock } = player(100);
    clock.set(true);
    runFrame(100);
    clock.set(false);
    runFrame(200);
    expect(s.step).toBe(1);
    expect(frames).toHaveLength(0);
  });

  it('終わりまで進むと自分で止まる', () => {
    const { s, clock } = player(3);
    clock.set(true);
    for (let t = 100; frames.length; t += 100) runFrame(t);
    expect(s.step).toBe(3);
    expect(clock.playing).toBe(false);
  });

  it('dt は maxDt で頭を打つ（既定 0.1 秒）', () => {
    const { s, clock } = player(100);
    clock.set(true);
    runFrame(5000);
    expect(s.frames).toEqual([0.1]);
    const b = new StepClock({ frame: (dt) => s.frames.push(dt), draw: () => {}, maxDt: 0.05 });
    b.set(true);
    runFrame(5000);
    expect(s.frames.at(-1)).toBe(0.05);
  });

  it('止まっていても paint で 1 回だけ描き、moving の間は描き続ける', () => {
    let draws = 0,
      left = 2;
    const clock = new StepClock({
      frame: () => {},
      draw: () => {
        draws++;
        clock.moving = --left > 0;
      },
    });
    clock.paint();
    clock.paint();
    expect(frames).toHaveLength(1);
    runFrame(16);
    runFrame(32);
    runFrame(48);
    expect(draws).toBe(2);
    expect(frames).toHaveLength(0);
  });

  it('入り切りで onStart・watch・onChange を呼ぶ', () => {
    const log: string[] = [];
    const clock = new StepClock({
      frame: () => {},
      draw: () => {},
      onStart: () => log.push('start'),
      onChange: () => log.push('change'),
    });
    clock.watch((on) => log.push(`watch ${on}`));
    clock.set(true);
    clock.set(false);
    expect(log).toEqual(['watch true', 'start', 'change', 'watch false', 'change']);
  });
});

/** バーの要素の代わり（id ごとに 1 つ） */
class FakeEl extends EventTarget {
  title = '';
  textContent = '';
  style: Record<string, string> = {};
  cls = new Set<string>();
  attrs: Record<string, string> = {};
  captured = new Set<number>();
  classList = {
    toggle: (c: string, on: boolean) => (on ? this.cls.add(c) : this.cls.delete(c)),
  };
  setAttribute(k: string, v: string): void {
    this.attrs[k] = v;
  }
  getBoundingClientRect() {
    return { left: 0, width: 200 };
  }
  setPointerCapture(id: number): void {
    this.captured.add(id);
  }
  hasPointerCapture(id: number): boolean {
    return this.captured.has(id);
  }
}
const IDS = ['tp-pp', 'tp-home', 'tp-step', 'tp-back', 'tp-trk', 'tp-fill', 'tp-th', 'tp-a', 'tp-b', 'tp-u', 'tp-t'];
function fakeBar(ids = IDS) {
  const el = Object.fromEntries(ids.map((id) => [id, new FakeEl()]));
  const root = { querySelector: (s: string) => el[s.slice(1)] ?? null } as unknown as ParentNode;
  return { el, root };
}
const ev = (type: string, o: Record<string, unknown> = {}) => Object.assign(new Event(type, { cancelable: true }), o);

describe('bindStepTransport', () => {
  function setup(total = 10, opts = {}) {
    const { s, clock } = player(total);
    const seeks: [number, boolean | undefined][] = [];
    const { el, root } = fakeBar();
    const bar = bindStepTransport(
      clock,
      {
        total: () => total,
        pos: () => s.step,
        rate: () => 10,
        seek: (to, sound) => {
          seeks.push([to, sound]);
          s.step = Math.max(0, Math.min(total, Math.round(to)));
        },
        ...opts,
      },
      root,
    );
    return { s, clock, el, bar, seeks };
  }

  it('再生ボタンで再生と一時停止を切り替え、表示も変える', () => {
    const { clock, el } = setup();
    el['tp-pp'].dispatchEvent(ev('click'));
    expect(clock.playing).toBe(true);
    expect(el['tp-pp'].cls.has('on')).toBe(true);
    expect(el['tp-pp'].title).toBe('一時停止');
    el['tp-pp'].dispatchEvent(ev('click'));
    expect(clock.playing).toBe(false);
    expect(el['tp-pp'].attrs['aria-label']).toBe('再生');
  });

  it('終わりにいるときの再生は最初へ戻してから', () => {
    const { s, clock, el, seeks } = setup();
    s.step = 10;
    el['tp-pp'].dispatchEvent(ev('click'));
    expect(seeks).toEqual([[0, undefined]]);
    expect(clock.playing).toBe(true);
  });

  it('前後の手順は止めてから 1 手動かし、音を鳴らす', () => {
    const { s, clock, el, seeks } = setup();
    clock.set(true);
    el['tp-step'].dispatchEvent(ev('click'));
    el['tp-step'].dispatchEvent(ev('click'));
    el['tp-back'].dispatchEvent(ev('click'));
    expect(clock.playing).toBe(false);
    expect(seeks).toEqual([
      [1, true],
      [2, true],
      [1, true],
    ]);
    expect(s.step).toBe(1);
  });

  it('最初へ・次へ・再生の前は差し替えられる', () => {
    const log: string[] = [];
    const { s, el } = setup(10, {
      home: () => log.push('home'),
      next: () => log.push('next'),
      beforePlay: () => log.push('before'),
    });
    s.step = 10;
    el['tp-home'].dispatchEvent(ev('click'));
    el['tp-step'].dispatchEvent(ev('click'));
    el['tp-pp'].dispatchEvent(ev('click'));
    expect(log).toEqual(['home', 'next', 'before']);
  });

  it('つまみを押した位置とドラッグで移る', () => {
    const { clock, el, seeks } = setup();
    clock.set(true);
    el['tp-trk'].dispatchEvent(ev('pointerdown', { pointerId: 1, clientX: 50 }));
    el['tp-trk'].dispatchEvent(ev('pointermove', { pointerId: 1, clientX: 300 }));
    el['tp-trk'].dispatchEvent(ev('pointermove', { pointerId: 2, clientX: 100 }));
    expect(clock.playing).toBe(false);
    expect(seeks).toEqual([
      [2.5, undefined],
      [10, undefined],
    ]);
  });

  it('キー操作: 矢印で 1 手、PageUp で全体の 1/20、Home・End で端', () => {
    const { s, el, seeks } = setup(100);
    s.step = 50;
    for (const key of ['ArrowRight', 'ArrowDown', 'PageUp', 'End', 'Home', 'a'])
      el['tp-trk'].dispatchEvent(ev('keydown', { key }));
    expect(seeks.map(([to]) => to)).toEqual([51, 50, 55, 100, 0]);
  });

  it('sync はバーの幅・手数・経過時間・読み上げを今の手に合わせる', () => {
    const { s, el, bar } = setup(1200, { unit: () => '回の比較' });
    s.step = 300;
    bar.sync();
    expect(el['tp-fill'].style.width).toBe('25.00%');
    expect(el['tp-th'].style.left).toBe('25.00%');
    expect([el['tp-a'].textContent, el['tp-b'].textContent, el['tp-u'].textContent]).toEqual([
      '300',
      '1,200',
      '回の比較',
    ]);
    expect(el['tp-t'].textContent).toBe('0:30 / 2:00');
    expect(el['tp-trk'].attrs['aria-valuetext']).toBe('300 / 1,200 回の比較');
  });

  it('全体が minTime 秒に満たなければ経過時間を出さない', () => {
    const { el, bar } = setup(5, { minTime: 1 });
    bar.sync();
    expect(el['tp-t'].textContent).toBe('');
  });
});
