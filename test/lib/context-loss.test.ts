import { describe, expect, it } from 'vitest';
import { GL_LOST, onContextLoss, showGLLost, showGLNotice } from '../../src/lib/gfx/context-loss';

/** addEventListener で登録した処理を fire で呼ぶ偽のキャンバス */
function lossCanvas() {
  const on = new Map<string, (e: { preventDefault: () => void }) => void>();
  const canvas = { addEventListener: (t: string, f: never) => on.set(t, f) } as unknown as HTMLCanvasElement;
  return {
    canvas,
    types: () => [...on.keys()],
    /** イベントを起こし、preventDefault が呼ばれたかを返す */
    fire: (type: string) => {
      let prevented = false;
      on.get(type)?.({ preventDefault: () => (prevented = true) });
      return prevented;
    },
  };
}

/** hidden と textContent と classList だけを持つ偽の要素 */
function els() {
  const classes = new Set<string>();
  return {
    msg: { hidden: true, textContent: '' } as unknown as HTMLElement,
    busy: { hidden: false } as unknown as HTMLElement,
    view: { classList: { add: (c: string) => classes.add(c) } } as unknown as HTMLElement,
    nogl: () => classes.has('nogl'),
  };
}

describe('onContextLoss', () => {
  it('失ったときに preventDefault して lost を呼ぶ', () => {
    const c = lossCanvas();
    let lost = 0;
    onContextLoss(c.canvas, { lost: () => lost++ });
    expect(c.fire('webglcontextlost')).toBe(true);
    expect(lost).toBe(1);
  });

  it('restored を渡さなければ、戻ったときの listener を付けない', () => {
    const c = lossCanvas();
    onContextLoss(c.canvas, { lost: () => {} });
    expect(c.types()).toEqual(['webglcontextlost']);
  });

  it('restored を渡せば、戻ったときに呼ぶ', () => {
    const c = lossCanvas();
    let restored = 0;
    onContextLoss(c.canvas, { lost: () => {}, restored: () => restored++ });
    c.fire('webglcontextrestored');
    expect(restored).toBe(1);
  });
});

describe('showGLNotice', () => {
  it('知らせを出して待ちの表示を消し、既定ではキャンバスを隠す', () => {
    const e = els();
    showGLNotice(e, 'text');
    expect(e.msg.hidden).toBe(false);
    expect(e.msg.textContent).toBe('text');
    expect(e.busy.hidden).toBe(true);
    expect(e.nogl()).toBe(true);
  });

  it('hideCanvas が偽ならキャンバスを隠さない', () => {
    const e = els();
    showGLNotice(e, 'text', false);
    expect(e.msg.textContent).toBe('text');
    expect(e.nogl()).toBe(false);
  });
});

describe('showGLLost', () => {
  it('映像を出していたら、絵を残して読み込み直しを頼む', () => {
    const e = els();
    showGLLost(e, true);
    expect(e.msg.textContent).toBe(GL_LOST);
    expect(e.busy.hidden).toBe(true);
    expect(e.nogl()).toBe(false);
  });

  it('映像を 1 度も出していなければ、キャンバスを隠す', () => {
    const e = els();
    showGLLost(e, false);
    expect(e.msg.textContent).toBe(GL_LOST);
    expect(e.nogl()).toBe(true);
  });
});
