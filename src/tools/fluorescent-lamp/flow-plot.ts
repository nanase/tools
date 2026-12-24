/** 点灯中のエネルギーの行き先の図。幅がエネルギーの割合を表す */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { cssVars } from '@lib/ui/theme';
import type { Shares } from './light';
import { type G, text } from './pen';

const POWER = '#e0b43a',
  VIOLET = '#9a6cf0',
  LIGHT = '#f3cf4a',
  WARM = '#c9704a';
type Side = readonly [x: number, y: number, color: string];

function ribbon(g: G, [x0, y0, c0]: Side, [x1, y1, c1]: Side, t: number): void {
  const m = (x0 + x1) / 2,
    q = g.createLinearGradient(x0, 0, x1, 0);
  q.addColorStop(0, c0);
  q.addColorStop(1, c1);
  g.fillStyle = q;
  g.beginPath();
  g.moveTo(x0, y0);
  g.bezierCurveTo(m, y0, m, y1, x1, y1);
  g.lineTo(x1, y1 + t);
  g.bezierCurveTo(m, y1 + t, m, y0 + t, x0, y0 + t);
  g.fill();
}
/** 点灯しない管では null を渡す */
export function drawFlow(cv: HTMLCanvasElement, share: Shares | null): void {
  const w = cv.clientWidth,
    h = cv.clientHeight,
    g = w && h ? fitContext(cv, w, h, pixelRatio(2)) : null;
  if (!g) return;
  g.clearRect(0, 0, w, h);
  const v = cssVars(cv),
    ink = { color: v('--ink') };
  if (!share) {
    text(g, '電流が流れない', w / 2, h / 2, { ...ink, align: 'center' });
    return;
  }
  const { uv, direct, warm, glow } = share,
    big = { ...ink, font: `700 17px ${v('--mono')}` },
    top = 26,
    tall = h - top - 8,
    /* 1 % の太さ。紫外線の上下と、光と熱の間を空ける */
    k = (tall - 14) / 100,
    [a, b, c] = [14, w * 0.42, w * 0.72],
    d = direct * k,
    seen = (glow + direct) * k,
    lost = (uv - glow) * k;
  ribbon(g, [a, top, POWER], [b, top, LIGHT], d);
  ribbon(g, [b, top, LIGHT], [c, top, LIGHT], d);
  ribbon(g, [a, top + d, POWER], [b, top + d + 5, VIOLET], uv * k);
  ribbon(g, [a, top + d + uv * k, POWER], [b, top + d + uv * k + 14, WARM], warm * k);
  if (glow) ribbon(g, [b, top + d + 5, VIOLET], [c, top + d, LIGHT], glow * k);
  ribbon(g, [b, top + d + 5 + glow * k, VIOLET], [c, top + seen + 12, WARM], lost);
  ribbon(g, [b, top + d + uv * k + 14, WARM], [c, top + seen + 12 + lost, WARM], warm * k);
  const y = Math.max(top + 62, top + seen + 12 + (tall - seen - 12) * 0.45),
    light = Math.round(glow + direct);
  text(g, '電気 100%', a, 12, ink);
  text(g, `紫外線 ${Math.round(uv)}%`, b, 12, { ...ink, align: 'center' });
  text(g, '目に見える光', c + 10, top + 7, ink);
  text(g, `${light}%`, c + 10, top + 27, big);
  text(g, '熱', c + 10, y, ink);
  text(g, `${100 - light}%`, c + 10, y + 20, big);
}
