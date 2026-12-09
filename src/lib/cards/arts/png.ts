import { mod, P, r1 } from '../draw';

/* ---------- PNG: 山・塔・地面の絵。1 = 山と地面、2 = 塔、0 = 空 ---------- */
const PNG_W = 16;

const PNG_H = 10;

const PNG_PIC: readonly (readonly number[])[] = Array.from({ length: PNG_H }, (_, r) =>
  Array.from({ length: PNG_W }, (_, c) => {
    const u = (c + 0.5) / PNG_W,
      v = (r + 0.5) / PNG_H;
    if (v >= 0.86) return 1;
    if (u >= 0.64 && u < 0.84 && v >= 0.3) return 2;
    return v >= 0.1 + Math.abs(u - 0.3) * 1.9 ? 1 : 0;
  }),
);

/** 行ごとに左との差と上との差を取り、0 でない数が少ないほうを残す。raw は差を取る前の 0 でない数 */
const PNG_ROWS = PNG_PIC.map((row, r) => {
  const sub = row.map((x, c) => (c ? row[c - 1] : 0) !== x),
    up = row.map((x, c) => (r ? PNG_PIC[r - 1][c] : 0) !== x),
    count = (a: boolean[]): number => a.filter(Boolean).length;
  return {
    dif: count(up) < count(sub) ? up : sub,
    raw: row.filter(Boolean).length,
  };
});

export const loop = 3.4;

/*
 * PNG: 絵を上から 1 行ずつフィルタにかける。済んだ行は差の 0 でない所だけが黄で残り、
 * 右の横線（行ごとの 0 でない値の数）が青の長い線から黄の短い線に変わる
 */
export function art(t: number): string {
  const done = t ? Math.min(PNG_H, Math.floor(mod(t, 3.4) / 0.26)) : 5,
    cell = (r: number, c: number): string => `M${4 + c * 4} ${4 + r * 4}h4v4h-4Z`,
    crisp = ' shape-rendering="crispEdges"';
  let hill = '',
    tower = '',
    dif = '',
    rawBar = '',
    difBar = '';
  PNG_PIC.forEach((row, r) => {
    const { dif: marks, raw } = PNG_ROWS[r],
      isDone = r < done,
      n = isDone ? marks.filter(Boolean).length : raw,
      bar = n ? `M74 ${6 + r * 4}H${r1(74 + n * 2.6)}` : '';
    if (isDone) difBar += bar;
    else rawBar += bar;
    row.forEach((x, c) => {
      if (isDone) {
        if (marks[c]) dif += cell(r, c);
      } else if (x === 1) hill += cell(r, c);
      else if (x === 2) tower += cell(r, c);
    });
  });
  return (
    (hill ? P('fb', hill, crisp) : '') +
    (tower ? P('fc', tower, crisp) : '') +
    (dif ? P('fa', dif, crisp) : '') +
    P('c t', 'M4 4H68V44H4ZM72 4V44') +
    (rawBar ? P('b', rawBar) : '') +
    (difBar ? P('a', difBar) : '') +
    (done < PNG_H ? P('c t', `M2 ${4 + done * 4}H116`) : '')
  );
}
