/** 図の下のグラフ: 元の音とテープの音の波形。回転むらは音の高さ、転写は音の大きさを出す */
import { type Cause, PASS } from './causes';
import { type Frame, isLong } from './look';
import { INK, levels, ORIG_TEXT, pitch, TAPE, text, waves } from './paint';

/** env は、位置 [サンプル] の音の大きさ */
export function drawWave(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  f: Frame,
  c: Cause,
  env: (s: number) => number,
): void {
  g.fillStyle = '#0f1417';
  g.fillRect(0, 0, w, h);
  const top = 30,
    a = (h - top) / 2 - 6,
    y0 = top + a,
    name = c.id === 'wow' ? 'の高さ' : c.id === 'print' ? 'の大きさ' : '';
  if (c.id === 'print') levels(g, f, w, y0 + a, a * 2, c.span, env);
  else if (c.id === 'wow') pitch(g, f, w, y0, a, c.span);
  else waves(g, f, w, y0, a / 1.25);
  /* 拡大図のヘッドと同じ、今読んでいる所 */
  g.strokeStyle = 'rgba(255,255,255,.75)';
  g.lineWidth = 1.2;
  g.setLineDash([4, 4]);
  g.beginPath();
  g.moveTo(w / 2, 24);
  g.lineTo(w / 2, y0 + a);
  g.stroke();
  g.setLineDash([]);
  const wide = w > 560;
  if (wide || !name) text(g, '今読む位置', w / 2, 14, { size: 12, align: 'center' });
  text(g, `元の音${name}`, 14, 14, { color: ORIG_TEXT });
  text(g, `テープの音${name}`, 14 + (name ? 124 : 60), 14, { color: TAPE });
  if (!isLong(c.id))
    text(g, `${wide ? '実際の ' : ''}1/${Math.round(PASS / c.span / 10) * 10} の速さ`, w - 14, 14, {
      size: 12,
      align: 'right',
      color: INK,
    });
}
