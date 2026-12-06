/**
 * antialias の計算の固定。data（手法の表・工程・費用）と methods（SSAA・MSAA・FXAA・SMAA・TAA の画像と補助の値）。
 * 場面は円と細い線だけの小さな景色を場面の中で作る。scenes.ts は Canvas を使うので、view.ts・client.ts・fig と同じく対象外
 */
import {
  COST_NOTE,
  cost,
  HISTORY,
  LONGEST,
  label,
  MAX_STEPS,
  METHODS,
  NAME,
  steps,
  usesN,
} from '../../../src/tools/antialias/data';
import {
  fxaa,
  halton,
  luma,
  pat,
  type RGB,
  renderSS,
  type Scene,
  SH,
  SW,
  scale,
  smaa,
  taaMaker,
  toRGBA,
} from '../../../src/tools/antialias/methods';
import type { Scenes } from '../support';

interface St {
  x: number;
}

/** 円（0）・斜めの細い線（1）・背景（2）の景色。動くと円が横へずれる */
const scene: Scene<St> = {
  key: 'test',
  init: () => undefined,
  state: (t, moving) => ({ x: moving ? 80 + 20 * Math.sin(t) : 80 }),
  top: (sx, sy, st) => {
    if ((sx - st.x - 70) ** 2 + (sy - 90) ** 2 < 50 * 50) return 0;
    if (Math.abs(sx - sy * 1.5 - 120) < 1.2) return 1;
    return 2;
  },
  shade: (id, sx, sy) => {
    const c: RGB = id === 0 ? [0.9, 0.3, 0.2] : id === 1 ? [1, 1, 1] : [0.1 + sx / 1000, 0.2 + sy / 1000, 0.5];
    return c;
  },
  prev: (_id, sx, sy, st, ps) => [sx - (st.x - ps.x), sy],
};

const W = 32,
  H = 18;

const scenes: Scenes = {};

/* data */
scenes['data/表の内容'] = () => ({
  METHODS,
  NAME,
  HISTORY,
  COST_NOTE,
  MAX_STEPS,
  LONGEST,
});
scenes['data/label・usesN'] = () => METHODS.map((m) => [m, usesN(m), label(m, 4), label(m, 1)]);
scenes['data/steps'] = () => Object.fromEntries(METHODS.map((m) => [m, steps(m, 8)]));
scenes['data/cost'] = () => ({
  ssaa: cost('ssaa', 4),
  msaa: cost('msaa', 4, 1.375),
  msaa省略: cost('msaa', 2),
  smaa: cost('smaa', 1),
  taa: cost('taa', 1),
  fxaa: cost('fxaa', 1),
  none: cost('none', 1),
});

/* methods */
scenes['methods/pat・halton'] = () => ({
  pat: [1, 2, 4, 8, 3, 0].map((n) => pat(n)),
  halton2: Array.from({ length: 10 }, (_, i) => halton(i, 2)),
  halton3: Array.from({ length: 10 }, (_, i) => halton(i, 3)),
  scale: scale(W, H),
  size: [SW, SH],
});
scenes['methods/renderSS なし'] = () => {
  const r = renderSS(scene, W, H, scene.state(0, false), 1);
  return { shades: r.shades, img: r.img };
};
scenes['methods/renderSS SSAA'] = () => {
  const out: Record<string, unknown> = {};
  for (const n of [2, 4, 8]) {
    const r = renderSS(scene, W, H, scene.state(0, false), n);
    out[`n${n}`] = { shades: r.shades, img: r.img };
  }
  return out;
};
scenes['methods/renderSS MSAA'] = () => {
  const out: Record<string, unknown> = {};
  for (const n of [2, 4, 8]) {
    const r = renderSS(scene, W, H, scene.state(0, false), n, true);
    out[`n${n}`] = { shades: r.shades, img: r.img };
  }
  return out;
};
scenes['methods/renderSS ずらし'] = () => renderSS(scene, W, H, scene.state(0, false), 1, false, [0.25, -0.25]);
scenes['methods/luma'] = () => luma(renderSS(scene, W, H, scene.state(0, false), 1).img, W, H);
scenes['methods/fxaa'] = () => {
  const r = fxaa(renderSS(scene, W, H, scene.state(0, false), 1).img, W, H);
  return { img: r.img, edge: r.edge };
};
scenes['methods/fxaa 一様な画像'] = () => {
  const r = fxaa(new Float32Array(4 * 4 * 3).fill(0.5), 4, 4);
  return { img: r.img, edge: r.edge };
};
scenes['methods/smaa'] = () => {
  const r = smaa(renderSS(scene, W, H, scene.state(0, false), 1).img, W, H);
  return { img: r.img, eh: r.eh, ev: r.ev, wgt: r.wgt };
};
scenes['methods/smaa 一様な画像'] = () => {
  const r = smaa(new Float32Array(4 * 4 * 3).fill(0.5), 4, 4);
  return { eh: r.eh, ev: r.ev, wgt: r.wgt };
};
scenes['methods/taa 静止と移動'] = () => {
  const taa = taaMaker();
  const out: unknown[] = [];
  for (let f = 0; f < 6; f++) {
    const st = scene.state(f * 0.5, f >= 2);
    const r = taa(scene, W, H, st);
    out.push({ f, img: r.img, raw: r.raw, jits: r.jits });
  }
  return out;
};
scenes['methods/taa 大きさを変える'] = () => {
  const taa = taaMaker();
  taa(scene, W, H, scene.state(0, false));
  const r = taa(scene, 24, 12, scene.state(0, false));
  return { img: r.img, jits: r.jits };
};
scenes['methods/toRGBA'] = () => {
  const px = new Uint8ClampedArray(W * H * 4);
  toRGBA(renderSS(scene, W, H, scene.state(0, false), 4).img, px);
  return px;
};

export default scenes;
