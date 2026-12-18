import { fx, gbDot, mod, P, TAU } from '../draw';

export const loop = 6;

/* 長周期型の 118 欄。第 2 周期の 15 族（窒素）だけ青で描く */
function table(): string {
  let cells = '';
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 18; col++) {
      if (row === 0 && col !== 0 && col !== 17) continue;
      if ((row === 1 || row === 2) && col >= 2 && col < 12) continue;
      if (row >= 7 && (col < 2 || col >= 16)) continue;
      if (row === 1 && col === 14) continue;
      cells += `M${3 + col * 4} ${5 + row * 4 + (row >= 7 ? 3 : 0)}h3v3h-3Z`;
    }
  }
  return P('fc', cells) + P('fb', 'M58.5 8.5h4v4h-4Z');
}

const base = table();

/* 窒素の欄を拡大。温度のつまみは液体から高温側へ動き始める */
export function art(t: number): string {
  const u = (TAU * mod(t, loop)) / loop,
    heat = Math.sin(u);
  let pattern = '';

  if (heat < -0.5) {
    /* 固体。4×4 の格子のうち、中央の文字に重なる 4 粒は省く */
    for (let i = 0; i < 16; i++) {
      const x = i % 4,
        y = Math.floor(i / 4);
      if (x > 0 && x < 3 && y > 0 && y < 3) continue;
      pattern += gbDot('fb', 86 + 8 * x + 0.6 * Math.sin(15 * u + i), 12 + 8 * y + 0.6 * Math.cos(17 * u + 3 * i), 1.6);
    }
  } else if (heat > 0.5) {
    /* 気体。N の上下に 2 粒ずつ、左右に 1 粒ずつ飛ばす */
    const bounce = (v: number) => Math.abs(mod(v, 2) - 1);
    for (let i = 0; i < 6; i++) {
      const side = i >= 4,
        x = 84 + (i % 2) * (side ? 24 : 16),
        y = side ? 17 : i < 2 ? 10 : 35;
      pattern += gbDot(
        'fb',
        x + (side ? 4 : 12) * bounce(((11 + i) * u) / Math.PI + i * 0.7),
        y + (side ? 14 : 3) * bounce(((14 - i) * u) / Math.PI + i * 1.3),
        1.7,
      );
    }
  } else {
    /* 液体。位相の異なる 4 本の波 */
    for (let i = 0; i < 4; i++)
      pattern += P(
        'b',
        fx((x) => 12 + 8 * i + 1.8 * Math.sin((x - 83) * 0.32 - 4 * u + i), 83, 113, 20),
      );
  }

  return (
    base +
    P('c t', 'M16 11H45') +
    gbDot('ka', 30.5 + 13 * heat, 11, 2.5) +
    P('b', 'M80 6H116V42H80Z') +
    pattern +
    P('hd', 'M90 15H106V33H90Z') +
    P('c', 'M93 30V18L103 30V18')
  );
}
