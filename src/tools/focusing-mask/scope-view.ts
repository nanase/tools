/** 光の通り道の図の canvas。大きさか条件が変わったときに描き直す。黒地なので配色では変わらない */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { pass, tubeOf } from './light-path';
import { isWhole, keepLast } from './mask-plate';
import type { ScopeKind } from './params';
import { onRatioChange } from './ratio';
import type { FigIn, G } from './scope-paint';
import { drawPlan, PLAN } from './scope-plan';

export type RayIn = Pick<FigIn, 'sc' | 'm' | 'beams' | 'tops' | 'upper' | 'z'> & { form: ScopeKind };

/** ピントで変わらない部分の画像のキャッシュ。キーと canvas の大きさが同じ間は使い回す */
function stills(): FigIn['still'] {
  const kept = { tube: keepLast<HTMLCanvasElement | null>(), front: keepLast<HTMLCanvasElement | null>() };
  return (id, key, g, draw) => {
    const { width, height } = g.canvas,
      cv = kept[id](`${width} ${height} ${key}`, () => {
        const c = document.createElement('canvas');
        c.width = width;
        c.height = height;
        const q = c.getContext('2d');
        if (!q) return null;
        q.setTransform(g.getTransform());
        draw(q);
        return c;
      });
    if (!cv) return;
    g.save();
    g.resetTransform();
    g.drawImage(cv, 0, 0);
    g.restore();
  };
}

export function rayView(cv: HTMLCanvasElement): (v: RayIn) => void {
  const still = stills();
  let last: RayIn | null = null;
  const paint = () => {
    const w = cv.clientWidth;
    if (!last || !w) return;
    const d = pixelRatio(2),
      css = w / PLAN.w,
      g: G | null = fitContext(cv, w, (w * PLAN.h) / PLAN.w, d);
    if (!g) return;
    g.scale(css, css);
    const { form, ...v } = last,
      whole = isWhole(v.m),
      /* 鏡筒の口を使わないマスクは中央遮蔽も使わない。副鏡は光を折るのに要る大きさで描く */
      t = tubeOf(form, whole || v.m.kind === 'jwst' ? 0 : v.sc.obs);
    drawPlan(g, { ...v, t, beams: whole ? v.beams : pass(t, v.beams), css, still });
  };
  new ResizeObserver(paint).observe(cv);
  onRatioChange(paint);
  return (v) => {
    last = v;
    paint();
  };
}
