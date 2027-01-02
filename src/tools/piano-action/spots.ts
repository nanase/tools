/** 名前を添える点と、部品が占める所の目安 */
import type { P3 } from '@lib/gfx/solid';
import { PARTS, type PartDef, RG } from './build';
import { type Pose, pose } from './model';
import { STRIDE } from './shape';
import { hammer, jack, rep, whippen } from './solid-action';
import { DL, damperHead, damperLever } from './solid-damper';
import { fixed, SROD } from './solid-frame';
import { key } from './solid-key';
import { actZ, DAMPERS, damp, forDamper, isBlack } from './world';

export interface PartSpot {
  id: string;
  p: P3;
  /** その鍵にはない部品 */
  none: boolean;
}
type At = { d: PartDef; at: P3 };

/** 部品が占める所の目安（本体の座標）。名前が部品を隠さないように使う */
let bulk: At[] | null = null;
function bulkOf(): At[] {
  if (bulk) return bulk;
  const box = new Map<number, [number[], number[]]>();
  for (const b of [key(0), whippen(), jack(), rep(), hammer(), damperLever(), damperHead(), fixed(true)]) {
    const d = b.s.d;
    for (let i = 0; i < d.length; i += STRIDE) {
      const no = d[i + 6],
        e = box.get(no) ?? [d.slice(i, i + 3), d.slice(i, i + 3)];
      box.set(no, e);
      for (let k = 0; k < 3; k++) {
        e[0][k] = Math.min(e[0][k], d[i + k]);
        e[1][k] = Math.max(e[1][k], d[i + k]);
      }
    }
  }
  bulk = [];
  for (const [no, [u, v]] of box) {
    const w = v[0] - u[0],
      h = v[1] - u[1];
    if (Math.max(w, h) < 12) continue;
    const [nx, ny] = w > h ? [6, 2] : [2, 6];
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < ny; j++)
        bulk.push({
          d: PARTS[no],
          at: [u[0] + (w * (i + 0.5)) / nx, u[1] + (h * (j + 0.5)) / ny, (u[2] + v[2]) / 2],
        });
  }
  return bulk;
}

/** 名前を添える点。フロントキーピンは、黒鍵では奥の列に立つ */
function marks(n: number): At[] {
  const front = isBlack(n) ? 172 : 217.2,
    dx: Record<string, number> = { fpin: 0, fpunch: 9 };
  return PARTS.flatMap((d) => {
    if (!d.at) return [];
    return [{ d, at: d.id in dx ? ([front + dx[d.id], d.at[1], d.at[2]] as const) : d.at }];
  });
}
/** 本体の軸の位置と角度 [mm・rad] */
function axisOf(body: string, P: Pose, D: { a: number; up: number }): readonly [number, number, number] {
  if (body === 'dlever') return [DL.x, DL.y, D.a];
  if (body === 'dhead') return [0, D.up, 0];
  if (body === 'string') return [0, RG.str, 0];
  if (body === 'fixed' || body === 'rail') return [0, 0, 0];
  const b = body as keyof Pose['o'];
  return [P.o[b][0] * 1000, P.o[b][1] * 1000, P.a[b]];
}
/**
 * 鍵 n の部品の点を図の座標で返す。q は姿勢、boom は分解の度合い、lift はペダルで上げたダンパーの量 [mm]。
 * whole なら、名前を添える点ではなく、部品が占める所の目安
 */
export function spotsOf(n: number, q: ArrayLike<number>, boom: number, lift = 0, whole = false): PartSpot[] {
  const P = pose(q),
    D = damp(P, lift),
    z = actZ(n);
  return (whole ? bulkOf() : marks(n)).map(({ d, at }) => {
    const [ox, oy, t] = axisOf(d.body, P, D),
      c = Math.cos(t),
      s = Math.sin(t),
      /* 全体に通る部品の点は、見ている鍵の少し手前に置く */
      through = d.body === 'rail' || d.body === 'string',
      [x, y] = d.id === 'srod' ? [SROD.x, SROD.y + 1] : [ox + c * at[0] - s * at[1], oy + s * at[0] + c * at[1]];
    return {
      id: d.id,
      none: n >= DAMPERS && forDamper(d.id, d.body),
      p: [x + d.ex[0] * boom, y + d.ex[1] * boom, (through ? z + 7 : at[2] + z) + d.ex[2] * boom],
    };
  });
}
