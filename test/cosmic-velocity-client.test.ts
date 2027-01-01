/**
 * 宇宙速度の「全方向」の図の動き。エントリポイント（client.ts）と「全方向」の図（fan.ts）をそのまま読み込み、
 * 画面の部品と WebGL の背景だけを偽物にする
 */
import { afterEach, expect, it, vi } from 'vitest';
import { climb } from '../src/tools/cosmic-velocity/climb';

const { page } = await vi.hoisted(async () => {
  const { fakeElement: fake } = await import('./helpers/fake-element');
  const { fakeDom } = await import('./helpers/fake-page');
  return { page: { fake, dom: fakeDom(), modes: null as null | { value: string; pick: () => void } } };
});

vi.mock('../src/lib/ui/dom', () => page.dom);
vi.mock('../src/lib/page/tool-page', () => ({ initToolPage: () => undefined, addTip: () => undefined }));
vi.mock('../src/lib/gfx/context-loss', () => ({ watchGLLoss: () => page.fake() }));
vi.mock('../src/tools/cosmic-velocity/how', () => ({ mountHow: () => undefined }));
vi.mock('../src/tools/cosmic-velocity/sky', () => ({ Sky: { open: () => new Promise(() => {}) } }));
vi.mock('../src/lib/ui/pick-menu', () => ({
  PickMenu: class {
    set() {}
  },
}));
vi.mock('../src/lib/ui/choice', () => ({
  Choice: class {
    value = 'with';
    constructor(root: unknown, pick: () => void) {
      if (root !== page.dom.$('#uv-mode')) return;
      this.value = 'one';
      page.modes = Object.assign(this, { pick });
    }
  },
}));

afterEach(() => vi.unstubAllGlobals());

it('「全方向」に切り替えた時刻より前のフレームが届いても、図が動き続ける', async () => {
  const { $ } = page.dom;
  const frames: FrameRequestCallback[] = [];
  const idle = class {
    observe() {}
  };
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => frames.push(f));
  vi.stubGlobal('ResizeObserver', idle);
  vi.stubGlobal('IntersectionObserver', idle);
  vi.stubGlobal('Image', class {});
  vi.stubGlobal('devicePixelRatio', 1);
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => undefined }));
  vi.stubGlobal('document', Object.assign(page.fake(), { hidden: false }));
  $('#uv-hill').dataset.climb = JSON.stringify({ with: climb('with'), against: climb('against') });
  /* 「1 発」の図は描かない */
  $('#uv-stage').clientWidth = 0;
  /** そのフレームで描いた弾の位置 */
  let balls: string[] = [];
  for (const id of ['earth', 'sun', 'galaxy']) {
    const cv = $(`#uv-c-${id}`),
      g = page.fake();
    g.arc = (x: number, y: number, r: number) => {
      if (r === 1.7) balls.push(`${x},${y}`);
    };
    Object.assign(cv, { clientWidth: 300, clientHeight: 300, getContext: () => g });
  }
  await import('../src/tools/cosmic-velocity/client');

  /* 「1 発」の図が描き終わって、次のフレームを頼まなくなるまで進める */
  frames.splice(0)[0](performance.now() + 10_000);
  expect(frames).toHaveLength(0);

  const { modes } = page;
  if (!modes) throw new Error('「全方向」の切り替えがない');
  modes.value = 'all';
  modes.pick();
  expect(frames).toHaveLength(1);
  const now = performance.now();
  const seen = new Set<string>();
  for (const t of [now - 7, now + 9, now + 25]) {
    balls = [];
    const [step] = frames.splice(0);
    step(t);
    /* 初めの速さでは、地球の図の 37 方向だけに飛ぶ */
    expect(balls).toHaveLength(37);
    expect(frames).toHaveLength(1);
    seen.add(balls.join(' '));
  }
  expect(seen.size).toBe(3);
});
