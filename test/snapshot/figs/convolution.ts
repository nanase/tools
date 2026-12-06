import { at, conv, flip, type Sig, shape, slide, sumOf } from '../../../src/tools/convolution/conv';
import { type Fig, inputSide, mini, nice, output, overlay, spec } from '../../../src/tools/convolution/fig';
import { GRID, type Kind, type Mode } from '../../../src/tools/convolution/params';
import { dumpEl, type FakeEl, type Scenes, str } from '../support';

const svg = (): FakeEl => document.createElementNS('http://www.w3.org/2000/svg', 'svg') as unknown as FakeEl;
const asSvg = (e: FakeEl) => e as unknown as SVGSVGElement;

/** client.ts の make・compute と同じ手順で、入力 x・核 h・出力 y と縦横の幅を組む */
function build(mode: Mode, xk: Kind, hk: Kind, xw: number, hw: number, flipOn: boolean, t: number, dice = 4): Fig {
  const make = (which: 'x' | 'h', kind: Kind, w: number): Sig => {
    const g = GRID[mode][which];
    if (kind === 'dice') {
      const die = shape('dice', 0, g[0], g[2], 1);
      if (which === 'h') return die;
      const s = sumOf(shape('dice', 0, 0, 7, 1), dice - 1),
        v = new Float64Array(g[2]);
      for (let i = 0; i < g[2]; i++) v[i] = at(s, g[0] + i);
      return { t0: g[0], dt: 1, v };
    }
    const norm = which === 'h' && kind !== 'step' && kind !== 'noise' && kind !== 'burst';
    return shape(kind === 'hand' ? 'rect' : kind, w, g[0], g[2], g[1], norm);
  };
  const x = make('x', xk, xw),
    h = make('h', hk, hw),
    hh = flipOn ? h : flip(h),
    y = conv(x, hh);
  const mx = (s: Sig) => {
    let m = 0;
    for (const v of s.v) if (Math.abs(v) < 8) m = Math.max(m, Math.abs(v));
    return m || 1;
  };
  let ay = 1e-9;
  for (const v of y.v) ay = Math.max(ay, Math.abs(v));
  const view: [number, number] = [GRID[mode].view[0], GRID[mode].view[1]],
    tr: [number, number] = [GRID[mode].tr[0], GRID[mode].tr[1]];
  let ap = 0;
  for (let u = tr[0]; u <= tr[1]; u += mode === 'c' ? 0.1 : 1)
    for (const v of slide(x, hh, u).p) if (Math.abs(v) < 8) ap = Math.max(ap, Math.abs(v));
  return {
    mode,
    t,
    flip: flipOn,
    w: 800,
    view,
    tr,
    x,
    h,
    hh,
    y,
    ax: nice(Math.max(mx(x), mx(h))),
    ay: nice(ay),
    ap: nice(ap || 1),
  };
}

/** 出力の側・入力の側・出力 y(t)・小さい図・振幅スペクトルを、形の組ごとに描く */
function scene(F: Fig) {
  const ov = svg(),
    inn = svg(),
    out = svg(),
    mnX = svg(),
    mnH = svg(),
    fx = svg(),
    fh = svg(),
    fy = svg(),
    area = overlay(asSvg(ov), F, 250);
  inputSide(asSvg(inn), F, 330);
  output(asSvg(out), F, area, 170);
  mini(asSvg(mnX), F, 'x', GRID[F.mode].x);
  mini(asSvg(mnH), F, 'h', GRID[F.mode].h);
  spec(asSvg(fx), F, 'x', 80, false);
  spec(asSvg(fh), F, 'h', 80, false);
  spec(asSvg(fy), F, 'y', 100, true);
  return { area, svgs: [ov, inn, out, mnX, mnH, fx, fh, fy].map((e) => str(dumpEl(e))) };
}

export default (): Scenes => ({
  'c-rect-exp': () => scene(build('c', 'rect', 'exp', 2, 0.7, true, 2.5)),
  'c-gauss-echo-corr': () => scene(build('c', 'gauss', 'echo', 1, 1.5, false, 3)),
  'c-delta-comb': () => scene(build('c', 'delta', 'comb', 1, 1, true, 2)),
  'c-step-burst': () => scene(build('c', 'step', 'burst', 1, 1, true, 1.2)),
  'c-tri-noise': () => scene(build('c', 'tri', 'noise', 2, 1, true, 1.6)),
  'd-rect-tri': () => scene(build('d', 'rect', 'tri', 4, 3, true, 4)),
  'd-dice': () => scene(build('d', 'dice', 'dice', 0, 0, true, 10, 4)),
});
