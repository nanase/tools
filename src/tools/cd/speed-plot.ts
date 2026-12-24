/** 再生位置と回転数のグラフ */
import { cssVars } from '@lib/ui/theme';
import { disc, label, line, open } from './draw';
import { MINUTES, R_IN, radiusAt, rpmAt } from './travel';

const RPM_MAX = 500;
/** 線速度を一定にしない回し方の回転数 [回/分]。曲の始まりで線速度が規格どおりになる速さ */
export const FIXED_RPM = rpmAt(R_IN);

/** minute は再生位置 [分]、steady は線速度を一定にしているか */
export function drawSpeed(cv: HTMLCanvasElement, minute: number, steady: boolean): void {
  const o = open(cv);
  if (!o) return;
  const { g, w, h } = o,
    c = cssVars(),
    ink = c('--screen-ink'),
    left = 40,
    right = w - 22,
    top = 24,
    bottom = h - 38,
    X = (m: number): number => left + (m / MINUTES) * (right - left),
    Y = (v: number): number => bottom - (v / RPM_MAX) * (bottom - top);
  g.lineWidth = 1;
  g.strokeStyle = c('--grid');
  for (let v = 0; v <= RPM_MAX; v += 100) {
    line(g, [left, Y(v)], [right, Y(v)]);
    if (v % 200 === 0) label(g, String(v), left - 7, Y(v) + 4, { size: 12, color: ink, align: 'right' });
  }
  for (const m of [0, 15, 30, 45, 60, MINUTES])
    label(g, String(m), X(m), bottom + 16, { size: 12, color: ink, align: 'center' });
  label(g, '回転数（回/分）', 8, 14, { size: 12, color: ink });
  label(g, '再生位置（分）', (left + right) / 2, h - 5, { size: 12, color: ink, align: 'center' });
  const curves = [
    { name: '回転数一定', on: !steady, at: () => FIXED_RPM },
    { name: '線速度一定', on: steady, at: (m: number) => rpmAt(radiusAt(m * 60)) },
  ];
  for (const { name, on, at } of curves) {
    g.strokeStyle = on ? c('--ink') : c('--grid-2');
    g.lineWidth = on ? 2.4 : 1.5;
    g.beginPath();
    for (let m = 0; m <= MINUTES; m++) g.lineTo(X(m), Y(at(m)));
    g.stroke();
    label(g, name, right, Y(at(MINUTES)) - 9, {
      size: 12,
      weight: on ? 700 : 500,
      align: 'right',
      color: on ? c('--ink') : ink,
      halo: c('--screen'),
    });
  }
  const now = curves[steady ? 1 : 0].at(minute);
  g.fillStyle = c('--cd-beam');
  disc(g, X(minute), Y(now), 6);
  g.fill();
  g.lineWidth = 2;
  g.strokeStyle = c('--screen');
  g.stroke();
}
