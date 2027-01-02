import { describe, expect, it } from 'vitest';
import { GL_LOST, onContextLoss, showGLLost, showGLNotice, watchGL, watchGLLoss } from '../../src/lib/gfx/context-loss';
import { glLines } from '../../src/lib/gfx/gl-art';
import { ContextLostError } from '../../src/lib/gfx/gl-program';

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
    msg: {
      hidden: true,
      textContent: '',
      style: { getPropertyValue: () => 'url(x.webp)' },
      classList: { toggle: (c: string, on: boolean) => (on ? classes.add(c) : classes.delete(c)) },
    } as unknown as HTMLElement,
    busy: { hidden: false } as unknown as HTMLElement,
    view: { classList: { add: (c: string) => classes.add(c) } } as unknown as HTMLElement,
    nogl: () => classes.has('nogl'),
    /** 図の代わりに、線画の上へ出す形か */
    note: () => classes.has('gl-note'),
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
  it('メッセージを出して待ちの表示を消し、既定ではキャンバスを隠す', () => {
    const e = els();
    showGLNotice(e, 'text');
    expect(e.msg.hidden).toBe(false);
    expect(e.msg.textContent).toBe('text');
    expect(e.busy.hidden).toBe(true);
    expect(e.nogl()).toBe(true);
    expect(e.note()).toBe(true);
  });

  it('hideCanvas が偽ならキャンバスを隠さない', () => {
    const e = els();
    showGLNotice(e, 'text', false);
    expect(e.msg.textContent).toBe('text');
    expect(e.nogl()).toBe(false);
    expect(e.note()).toBe(false);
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
    expect(e.msg.textContent).toBe(glLines(GL_LOST));
    expect(e.nogl()).toBe(true);
  });
});

describe('watchGLLoss', () => {
  /** 失う前に聞かれる kept と、止める stop の呼ばれた順を記録する */
  function watch(kept: boolean) {
    const c = lossCanvas();
    const e = els();
    const order: string[] = [];
    const w = watchGLLoss(c.canvas, e, {
      kept: () => {
        order.push('kept');
        return kept;
      },
      stop: () => order.push('stop'),
    });
    return { c, e, w, order };
  }

  it('失ったら、preventDefault して、描くのをやめて、メッセージを出す。kept は stop より先に聞く', () => {
    const { c, e, w, order } = watch(true);
    expect(w.lost).toBe(false);
    expect(c.fire('webglcontextlost')).toBe(true);
    expect(w.lost).toBe(true);
    expect(order).toEqual(['kept', 'stop']);
    expect(e.msg.hidden).toBe(false);
    expect(e.msg.textContent).toBe(GL_LOST);
    expect(e.busy.hidden).toBe(true);
    expect(e.nogl()).toBe(false);
  });

  it('止まった絵が残らなければ、キャンバスを隠す', () => {
    const { c, e } = watch(false);
    c.fire('webglcontextlost');
    expect(e.nogl()).toBe(true);
  });

  it('戻ったときの作り直しはしない（戻ったことを受けない）', () => {
    const { c } = watch(true);
    expect(c.types()).toEqual(['webglcontextlost']);
  });

  it('準備の失敗は、渡した文言で知らせる', () => {
    const { e, w } = watch(true);
    w.fail(new Error('webgl2'), 'WebGL2 が使えません');
    expect(e.msg.textContent).toBe('WebGL2 が使えません');
    expect(e.busy.hidden).toBe(true);
    expect(e.nogl()).toBe(true);
    expect(w.lost).toBe(false);
  });

  it('準備の失敗として文脈の喪失が届いたら、失ったことを受けたときと同じく止めて、文脈の喪失のメッセージにする', () => {
    const { e, w, order } = watch(false);
    w.fail(new ContextLostError(), 'WebGL2 が使えません');
    expect(order).toEqual(['kept', 'stop']);
    expect(e.msg.textContent).toBe(glLines(GL_LOST));
    expect(e.nogl()).toBe(true);
    expect(w.lost).toBe(true);
    /* 続けて届く別の失敗で、メッセージを書き換えない */
    w.fail(new Error('link log'), 'WebGL2 が使えません');
    expect(e.msg.textContent).toBe(glLines(GL_LOST));
  });

  it('準備の失敗として文脈の喪失が届いたあとに、失ったことを受けても、止めて知らせるのは 1 回だけ', () => {
    const { c, w, order } = watch(true);
    w.fail(new ContextLostError(), 'WebGL2 が使えません');
    expect(c.fire('webglcontextlost')).toBe(true);
    expect(order).toEqual(['kept', 'stop']);
  });

  it('失ったあとに届いた別の失敗で、読み込み直しの頼みを書き換えない', () => {
    const { c, e, w } = watch(true);
    c.fire('webglcontextlost');
    w.fail(new Error('link log'), 'WebGL2 が使えません');
    w.fail(new ContextLostError(), 'WebGL2 が使えません');
    expect(e.msg.textContent).toBe(GL_LOST);
  });
});

describe('watchGL', () => {
  /** メッセージを、出した順に記録する出力先 */
  function say() {
    const out: string[] = [];
    return {
      out,
      say: { lost: (kept: boolean) => out.push(`lost:${kept}`), text: (t: string) => out.push(`text:${t}`) },
    };
  }

  it('失ったら、描くのをやめて、文脈の喪失のメッセージを出力先へ出す（映像の上の欄に限らない）', () => {
    const c = lossCanvas();
    const s = say();
    const stops: string[] = [];
    const w = watchGL(c.canvas, s.say, { kept: () => true, stop: () => stops.push('stop') });
    expect(c.fire('webglcontextlost')).toBe(true);
    expect(w.lost).toBe(true);
    expect(stops).toEqual(['stop']);
    expect(s.out).toEqual(['lost:true']);
  });

  it('準備の失敗は、渡した文言を出力先へ出す。文脈の喪失は専用のメッセージにし、そのあとの別の失敗は出さない', () => {
    const c = lossCanvas();
    const s = say();
    const w = watchGL(c.canvas, s.say, { kept: () => false, stop: () => {} });
    w.fail(new Error('webgl2'), '使えません');
    w.fail(new ContextLostError(), '使えません');
    w.fail(new Error('link'), '使えません');
    expect(s.out).toEqual(['text:使えません', 'lost:false']);
  });
});
