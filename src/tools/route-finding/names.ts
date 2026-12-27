/** 地図の名前。駅・川・公園・通りの順に、重ならない所だけに書く。座標は px */
import type { Colors, G2 } from './paint';
import type { Ground } from './places';

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** 名前の数の上限と文字の大きさ。[狭い図, 広い図] */
const LIMIT = { station: [6, 15], park: [4, 7], street: [6, 12] } as const;
const SIZE = { station: [10.5, 12], river: [11, 13], park: [10, 11.5], street: [10, 11] } as const;
/** 狭い図とみなす幅 [px] */
const NARROW = 560;
const MAX_STREET_NAME = 9;

/** keep は名前を書かない範囲（重ねた部品と 2 つのピンの下） */
export function drawNames(
  g: G2,
  q: Ground,
  C: Colors,
  o: { W: number; H: number; k: number; font: string; keep: Box[] },
): void {
  const { W, H, k: scale } = o,
    used: Box[] = [...o.keep],
    wide = W < NARROW ? 0 : 1;
  const free = (b: Box): boolean =>
    b.x0 > 3 &&
    b.y0 > 3 &&
    b.x1 < W - 3 &&
    b.y1 < H - 3 &&
    !used.some((u) => b.x0 < u.x1 && b.x1 > u.x0 && b.y0 < u.y1 && b.y1 > u.y0);
  const around = (x: number, y: number, w: number, h: number): Box => ({ x0: x - w, x1: x + w, y0: y - h, y1: y + h });
  const pad = (b: Box, d: number): Box => ({ x0: b.x0 - d, x1: b.x1 + d, y0: b.y0 - d, y1: b.y1 + d });
  const pen = (color: string, size: number, weight = 600): void => {
    g.font = `${weight} ${size}px ${o.font}`;
    g.fillStyle = color;
    g.strokeStyle = C['halo-map'];
    g.lineWidth = 3;
  };
  const put = (t: string, x: number, y: number): void => {
    g.strokeText(t, x, y);
    g.fillText(t, x, y);
  };
  const vertical = (t: string, x: number, y: number, step: number): void => {
    const chars = [...t];
    chars.forEach((c, i) => {
      put(c === 'ー' ? '｜' : c, x, y + (i - (chars.length - 1) / 2) * step);
    });
  };
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';

  let left: number = LIMIT.station[wide];
  for (const l of q.labels) {
    if (l.kind !== 1 || !left) continue;
    const x = l.x * scale,
      y = l.y * scale,
      size = SIZE.station[wide],
      name = l.name.endsWith('駅') ? l.name : `${l.name}駅`;
    pen(C.text, size, 700);
    const w = g.measureText(name).width / 2 + 3,
      b = { x0: x - w, x1: x + w, y0: y - 5, y1: y + size + 9 };
    if (!free(b)) continue;
    used.push(pad(b, 6));
    left--;
    g.fillStyle = C['halo-map'];
    g.strokeStyle = C.text;
    g.lineWidth = 1.6;
    g.beginPath();
    g.rect(x - 3.5, y - 3.5, 7, 7);
    g.fill();
    g.stroke();
    pen(C.text, size, 700);
    put(name, x, y + 6 + size / 2);
  }

  const written = new Set<string>();
  for (const l of q.labels) {
    if (l.kind !== 3 || written.has(l.name)) continue;
    const size = SIZE.river[wide],
      x = l.x * scale,
      y = l.y * scale,
      b = around(x, y, size, ([...l.name].length * (size + 2)) / 2 + 4);
    if (!free(b)) continue;
    written.add(l.name);
    used.push(b);
    pen(C['water-t'], size);
    vertical(l.name, x, y, size + 2);
  }

  left = LIMIT.park[wide];
  for (const l of q.labels) {
    if (l.kind !== 2 || !left) continue;
    const x = l.x * scale,
      y = l.y * scale,
      size = SIZE.park[wide];
    pen(C['park-t'], size);
    const b = around(x, y, g.measureText(l.name).width / 2 + 4, size);
    if (!free(b)) continue;
    used.push(b);
    left--;
    put(l.name, x, y);
  }

  left = LIMIT.street[wide];
  for (const s of q.streets) {
    if (!left) break;
    const size = SIZE.street[wide],
      length = [...s.name].length * (size + 1);
    if ([...s.name].length > MAX_STREET_NAME) continue;
    const at = spot(s.lines, scale, length, size, free);
    if (!at) continue;
    used.push(pad(at.box, 10));
    left--;
    pen(C['road-t'], size, 500);
    if (at.up) vertical(s.name, at.x, at.y, size + 1);
    else {
      g.save();
      g.translate(at.x, at.y);
      g.rotate(at.angle);
      put(s.name, 0, 0);
      g.restore();
    }
  }
}

interface Spot {
  x: number;
  y: number;
  up: boolean;
  angle: number;
  box: Box;
}
/** 通りの名前を書ける所。まっすぐな部分が名前の長さの 8 割より長く、ほかの名前と重ならない所を、長い線から探す */
function spot(
  lines: number[][],
  scale: number,
  length: number,
  size: number,
  free: (b: Box) => boolean,
): Spot | undefined {
  for (const p of [...lines].sort((a, b) => b.length - a.length))
    for (let i = 2; i < p.length; i += 2) {
      const x0 = p[i - 2] * scale,
        y0 = p[i - 1] * scale,
        dx = p[i] * scale - x0,
        dy = p[i + 1] * scale - y0;
      if (Math.hypot(dx, dy) < length * 0.8) continue;
      const up = Math.abs(dy) > Math.abs(dx),
        [w, h] = up ? [size, length / 2] : [length / 2, size];
      for (const f of [0.5, 0.25, 0.75]) {
        const x = x0 + dx * f,
          y = y0 + dy * f,
          box = { x0: x - w, x1: x + w, y0: y - h, y1: y + h };
        /* 右から左へ引いた道でも、文字は左から右へ読めるようにする */
        if (free(box)) return { x, y, up, box, angle: Math.atan(dy / dx) };
      }
    }
  return undefined;
}
