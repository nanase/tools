import { vi } from 'vitest';
import { errSvg, gaussSvg, phaseSvg, step125 } from '../../../src/tools/kalman/fig';
import { steady } from '../../../src/tools/kalman/kf';
import { FILT, SCENES, TRUE } from '../../../src/tools/kalman/params';
import { type Phase, type Setup, SPAN, Tracker } from '../../../src/tools/kalman/sim';
import { Track } from '../../../src/tools/kalman/track';
import { dumpEl, type FakeEl, roundNums, type Scenes, str } from '../support';

const defaults = Object.fromEntries([...TRUE, ...FILT].map((d) => [d.k, d.v])) as Record<string, number>;

/** 線路の図。景色の文字列は毎回同じなので、動く要素の属性だけを固定する */
function track(tr: Tracker, cam: number): string {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => undefined }));
  const svg = document.createElementNS('', 'svg') as unknown as FakeEl,
    est = tr.phase === 'upd' ? tr.f : tr.f.pri;
  new Track(svg as unknown as SVGSVGElement).draw({
    cam,
    tru: tr.w.p,
    est: est.x[0],
    sd: Math.sqrt(est.P[0]),
    zs: tr.zs,
    pred: tr.phase !== 'upd',
  });
  return dumpEl(svg);
}

/** client.ts の win・camTarget・draw と同じ手順で、1 つの段（予測・観測・更新）の 4 つの図を作る */
function frame(tr: Tracker, win: { hx: number; hv: number; pk: number }) {
  const f = tr.f,
    w = tr.w,
    ph: Phase = tr.phase,
    m = ph === 'upd' ? f.x : f.pri.x,
    cam = {
      p: m[0],
      v: m[1],
      hx: Math.max(win.hx, Math.abs(w.p - m[0]) * 1.25),
      hv: Math.max(win.hv, Math.abs(w.v - m[1]) * 1.25),
    },
    post = ph === 'upd' ? { x: f.x, P: f.P } : null,
    R = tr.R(),
    showObs = ph !== 'pred' && Number.isFinite(tr.z);
  return {
    phase: ph,
    track: str(track(tr, cam.p)),
    phaseSvg: str(
      roundNums(
        phaseSvg({
          cx: cam.p,
          cv: cam.v,
          hx: cam.hx,
          hv: cam.hv,
          pri: f.pri,
          post,
          z: showObs ? tr.z : null,
          R,
          tru: [w.p, w.v],
          trail: tr.trail,
        }),
      ),
    ),
    gauss: str(
      roundNums(
        gaussSvg({
          pri: { m: f.pri.x[0], s: Math.sqrt(f.pri.P[0]) },
          obs: showObs ? { m: tr.z, s: Math.sqrt(R) } : null,
          est: post ? { m: post.x[0], s: Math.sqrt(post.P[0]) } : null,
          tru: w.p,
          lo: cam.p - cam.hx,
          hi: cam.p + cam.hx,
          K: post && w.k ? f.K[0] : null,
          pk: win.pk,
        }),
      ),
    ),
    err: str(roundNums(errSvg(tr.hist, w.t, SPAN, step125(Math.max(tr.u.sz, 0.01))))),
  };
}

function run(vals: Record<string, number>, T: number, warm: number) {
  const v = { ...defaults, ...vals },
    u: Setup = { T, sa: v.sa, sz: v.sz, v0: v.v0, fq: v.fq, fr: v.fr, sp0: v.sp0, sv0: v.sv0 },
    tr = new Tracker(u),
    sT = steady(u.T, u.sa * u.sa, u.sz * u.sz, u.sp0, u.sv0),
    ssF = steady(u.T, tr.q(), tr.R(), u.sp0, u.sv0),
    win = {
      hx: Math.max(0.3, 4 * Math.sqrt(sT.pri[0]), 4 * Math.sqrt(ssF.pri[0]), 3 * u.sz),
      hv: Math.max(0.3, 4 * Math.sqrt(sT.pri[2]), 4 * Math.sqrt(ssF.pri[2])),
      pk: tr.q() > 0 ? 1 / Math.sqrt(2 * Math.PI * Math.max(ssF.post[0], 1e-12)) : 0,
    };
  tr.warm(warm);
  /* 更新で終わった直後から、予測・観測・更新を 1 段ずつ */
  const frames = [frame(tr, win)];
  for (let i = 0; i < 3; i++) {
    tr.step();
    frames.push(frame(tr, win));
  }
  return { stats: tr.stats(), frames };
}

/** 場面（止まった台車・走る台車・見積りの外れ）ごとに、初め・予測・観測・更新の図を描く。観測の間隔 T も変えて */
export default (): Scenes => {
  const out: Scenes = { 'initial-run': () => run({}, 0.1, 0) };
  for (const s of SCENES) out[s.v] = () => run(s.vals, 0.1, Math.min(s.warm, 40));
  out['run-T1'] = () => run({}, 1, 12);
  out['run-T005'] = () => run({}, 0.05, 30);
  return out;
};
