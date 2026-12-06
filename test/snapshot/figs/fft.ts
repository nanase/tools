import { type BfFig, buildBf, drawBf, fxHtml, inputSvg, type Run, record, zoomSvg } from '../../../src/tools/fft/fig';
import { dft, flow, type Kind } from '../../../src/tools/fft/radix2';
import { type Sig, signal } from '../../../src/tools/fft/signals';
import { dumpEl, FakeEl, roundNums, type Scenes, str } from '../support';

const asSvg = (e: FakeEl) => e as unknown as SVGSVGElement;

/**
 * buildBf は innerHTML に骨組みを書き、節点・線・出力の棒を querySelectorAll で引き直す。偽の DOM は引き直せないので、
 * 返ってきた幾何（g）と記録から、引き直しで得られるはずの要素を同じ順で偽の要素として作り、drawBf に渡す
 */
function elements(B: BfFig, R: Run) {
  const N = R.N,
    nd: FakeEl[] = [],
    ln: FakeEl[] = [],
    ob: FakeEl[] = [];
  for (let c = 0; c < B.g.cols; c++)
    for (let r = 0; r < N; r++) {
      const g = new FakeEl('g');
      g.dataset.c = String(c);
      g.dataset.r = String(r);
      Object.assign(g, { lastChild: new FakeEl('line') });
      nd.push(g);
    }
  R.ops.forEach((o, i) => {
    for (const s of o.t === 'rev' ? Array(N).fill('') : ['a', 'a', 'b', 'b']) {
      const p = new FakeEl('path');
      p.dataset.op = String(i);
      if (s) p.dataset.s = s;
      ln.push(p);
    }
  });
  if (!B.g.narrow) for (let r = 0; r < N; r++) ob.push(new FakeEl('rect'));
  const dots = new FakeEl('g');
  return { fig: { g: B.g, nd, ln, ob, dots } as unknown as BfFig, nd, ln, ob, dots };
}

/** 点の数・間引き・信号・幅ごとに、骨組み・途中の進み具合と選んだ節点・拡大・式・入力の棒を描く */
function scene(N: number, kind: Kind, sg: Sig, W0: number, part: 're' | 'im') {
  return () => {
    const [re, im] = signal(sg, N, 3),
      R = record(flow(re, im, kind), dft(re, im)),
      svg = new FakeEl('svg'),
      B = buildBf(asSvg(svg), R, W0),
      E = elements(B, R),
      n = R.ops.length,
      views = [
        { pos: 0, sel: null },
        { pos: 1.4, sel: null },
        { pos: Math.floor(n / 2) + 0.7, sel: null },
        { pos: Math.floor(n / 2), sel: { c: 2, r: 1 } },
        { pos: n / 3, sel: { c: 0, r: N - 1 } },
        { pos: n, sel: null },
      ];
    const frames = views.map((V) => {
      drawBf(E.fig, R, V);
      const [z, zt] = zoomSvg(R, V);
      return {
        nodes: str(E.nd.map((e) => dumpEl(e) + dumpEl((e as unknown as { lastChild: FakeEl }).lastChild)).join('')),
        lines: str(E.ln.map((e) => dumpEl(e)).join('')),
        bars: str(E.ob.map((e) => dumpEl(e)).join('')),
        dots: str(roundNums(E.dots.innerHTML)),
        zoom: str(roundNums(z)),
        zt,
        fx: str(roundNums(fxHtml(R, V))),
      };
    });
    return {
      ops: n,
      geo: { W: B.g.W, H: B.g.H, narrow: B.g.narrow },
      skeleton: str(roundNums(svg.innerHTML)),
      view: [...svg.attrs.entries()],
      frames,
      input: str(roundNums(inputSvg(re, im, part))),
    };
  };
}

export default (): Scenes => ({
  'n4-dit-imp': scene(4, 'dit', 'imp', 900, 're'),
  'n8-dit-rand': scene(8, 'dit', 'rand', 900, 're'),
  'n8-dif-cos': scene(8, 'dif', 'cos', 900, 'im'),
  'n8-dif-narrow': scene(8, 'dif', 'mix', 400, 're'),
  'n16-dit-rand': scene(16, 'dit', 'rand', 900, 'im'),
  'n16-dif-shift-narrow': scene(16, 'dif', 'shift', 420, 're'),
});
