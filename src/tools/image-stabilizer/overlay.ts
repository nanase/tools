/** 立体図に重ねる、光の経路・信号・動かした向き・部品の名前 */
import { type M4, projectPoint, type V3 } from './matrix';
import { Z } from './model';
import type { Axis2 } from './shake';

/** 図の中の点。モデルの動かない部分・補正レンズ・センサーのどれに付くか */
type Place = 'body' | 'lens' | 'chip';
export interface Look {
  g: CanvasRenderingContext2D;
  w: number;
  h: number;
  view: M4;
  /** モデルの点を世界の点にする */
  at(p: V3, on: Place): V3;
  lens: boolean;
  on: boolean;
  /** 補正の部品が可動範囲の端にあるか */
  stuck: boolean;
  /** 補正レンズまでの光が向かう所と、センサーに届く所 [mm] */
  aim: Axis2;
  hit: Axis2;
  /** 動かした量 [mm] */
  move: Axis2;
  /** 信号の点線を流す時刻 [s] */
  time: number;
  sans: string;
  small: boolean;
  /** 名前を置ける右の端 [px] */
  right: number;
}
const INK = '#e8eef4',
  SIGNAL = '#ffb648',
  MOVE = '#5fd2ea',
  STUCK = '#ff7a6b',
  /** 線の下に敷く、背景に近い色 */
  UNDER = 'rgb(7 9 12/.8)';
const D2R = Math.PI / 180;
/** 描く光が先頭のレンズを通る所の半径 [mm] */
const BEAM = 14;

const pixel = ({ view, w, h }: Look, p: V3): Axis2 => {
  const [x, y] = projectPoint(view, p);
  return [(x * 0.5 + 0.5) * w, (0.5 - y * 0.5) * h];
};
function stroke(g: CanvasRenderingContext2D, ps: readonly Axis2[], color: string, lw: number): void {
  g.strokeStyle = color;
  g.lineWidth = lw;
  g.beginPath();
  for (const p of ps) g.lineTo(...p);
  g.stroke();
}

/** 遠くの 1 点から平行に届いた光が、センサーの 1 点に集まる */
function light(o: Look): void {
  const { g, aim, hit } = o;
  g.globalCompositeOperation = 'lighter';
  for (const a of [35, 125, 215, 305]) {
    const [x, y] = [BEAM * Math.cos(a * D2R), BEAM * Math.sin(a * D2R)],
      r = 1 - Z.is / Z.front,
      enter = o.at([x, y, Z.front + 7], 'body'),
      ps = [
        /* 景色から来る光の向きは、カメラが揺れても変わらない */
        [enter[0] - 190, enter[1], enter[2]] as const,
        enter,
        o.at([x + (aim[0] - x) * r, y + (aim[1] - y) * r, Z.is], 'body'),
        o.at([hit[0], hit[1], 0], 'body'),
      ].map((p) => pixel(o, p));
    stroke(g, ps, 'rgb(255 190 80/.16)', 5);
    stroke(g, ps, 'rgb(255 214 130/.85)', 1.5);
  }
  const [x, y] = pixel(o, o.at([hit[0], hit[1], 0], 'body')),
    glow = g.createRadialGradient(x, y, 0, x, y, 13);
  glow.addColorStop(0, '#fff3d0');
  glow.addColorStop(0.25, 'rgb(255 200 90/.8)');
  glow.addColorStop(1, 'rgb(255 160 40/0)');
  g.fillStyle = glow;
  g.beginPath();
  g.arc(x, y, 13, 0, 7);
  g.fill();
  g.globalCompositeOperation = 'source-over';
}
/** 測った揺れが、ジャイロセンサーからコイルへ伝わる */
function signal(o: Look): void {
  const { g } = o,
    ps = (
      o.lens
        ? [o.at([1, -23, 77], 'body'), o.at([9, -21, 70], 'body'), o.at([20, -8, 60.5], 'lens')]
        : [o.at([20, -40, 3], 'body'), o.at([25, -30, -2], 'body'), o.at([25, -11, -6.6], 'chip')]
    ).map((p) => pixel(o, p));
  g.lineCap = 'round';
  stroke(g, ps, UNDER, 6);
  g.setLineDash([5, 5]);
  g.lineDashOffset = -o.time * 26;
  stroke(g, ps, SIGNAL, 2.6);
  g.setLineDash([]);
}
/** 部品を動かした向きの矢印 */
function arrow(o: Look): void {
  const { g, move } = o,
    n = Math.hypot(...move);
  if (n < 0.6) return;
  const place = o.lens ? 'lens' : 'chip',
    z = o.lens ? Z.is + 5 : 1,
    k = (n + 9) / n,
    [ax, ay] = pixel(o, o.at([0, 0, z], place)),
    [bx, by] = pixel(o, o.at([move[0] * k, move[1] * k, z], place)),
    dir = Math.atan2(by - ay, bx - ax),
    from = (d: number, turn = 0): Axis2 => [bx + d * Math.cos(dir + turn), by + d * Math.sin(dir + turn)];
  for (const [lw, color] of [
    [8, UNDER],
    [3.5, '#7fe6fa'],
  ] as const) {
    stroke(g, [[ax, ay], from(-7)], color, lw);
    const head = [[bx, by] as const, from(13, 2.55), from(13, -2.55), [bx, by] as const];
    stroke(g, head, color, lw - 2.5);
    g.fillStyle = color;
    g.fill();
  }
}
/** 部品の名前。点 p から (dx, dy) 離して置く */
function name(o: Look, text: string, p: V3, dx: number, dy: number, color = INK): void {
  const { g, small } = o,
    [x, y] = pixel(o, p),
    k = small ? 0.62 : 1;
  g.font = `600 ${small ? 11.5 : 13}px ${o.sans}`;
  const wide = g.measureText(text).width,
    left = Math.max(6, Math.min(o.right - wide - 6, x + dx * k - (dx < 0 ? wide : 0))),
    top = Math.max(12, Math.min(o.h - (small ? 56 : 10), y + dy * k));
  g.globalAlpha = 0.75;
  stroke(
    g,
    [
      [x, y],
      [dx < 0 ? left + wide + 4 : left - 4, top],
    ],
    color,
    1,
  );
  g.globalAlpha = 1;
  g.fillStyle = color;
  g.beginPath();
  g.arc(x, y, 2.4, 0, 7);
  g.fill();
  g.textBaseline = 'middle';
  g.lineWidth = 4;
  g.strokeStyle = 'rgb(7 9 12/.85)';
  g.strokeText(text, left, top);
  g.fillText(text, left, top);
}
function names(o: Look): void {
  const edge = o.on && o.stuck ? '：可動範囲の端' : '',
    live = o.on ? (o.stuck ? STUCK : MOVE) : INK,
    gyro = o.on ? SIGNAL : INK;
  if (o.lens) {
    name(o, `補正レンズ${edge}`, o.at([0, 13, Z.is + 2], 'lens'), -46, -104, live);
    name(o, 'コイル：レンズを動かす', o.at([24, 6, 60.5], 'lens'), 30, 100);
    /* 狭い幅では、右のイメージセンサーの名前より上へ逃がす */
    name(o, '磁石', o.at([3, 28, 51], 'body'), 40, o.small ? -94 : -66);
    name(o, 'ジャイロセンサー：揺れを測る', o.at([-4, -23, 78], 'body'), -46, 134, gyro);
    name(o, 'イメージセンサー', o.at([8, 12, -1], 'body'), 62, -84);
  } else {
    /* 狭い幅では、左上のメニューに隠れない高さまで下げる */
    name(o, `イメージセンサー${edge}`, o.at([8, 12, -1], 'chip'), 40, o.small ? -108 : -150, live);
    name(o, 'コイル：センサーを動かす', o.at([25, -6, -6.6], 'chip'), 40, 74);
    name(o, '磁石', o.at([28, 4, -10.6], 'body'), 66, -14);
    name(o, 'ジャイロセンサー：揺れを測る', o.at([20, -40, 3], 'body'), -60, 62, gyro);
    name(o, '固定のレンズ', o.at([0, 13, Z.is + 2], 'body'), -46, -104);
  }
}
export function drawOverlay(o: Look): void {
  o.g.clearRect(0, 0, o.w, o.h);
  o.g.lineJoin = 'round';
  light(o);
  if (o.on) {
    signal(o);
    arrow(o);
  }
  names(o);
}
