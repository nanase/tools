/** 立体の図に重ねる部品の名前 */
import { type LabelState, SIDE } from './dots';
import type { V3 } from './matrix';
import { open, SANS } from './plots';

interface Tag {
  name: string;
  /** 指す点 [mm] */
  at: V3;
  /** 指す点から名前までのずれ [px] */
  dx: number;
  dy: number;
  /** 部品の出る段（words.ts の STAGES の番号）。押すとその段を選ぶ */
  stage: number;
  /** その段を選んだときだけ出す */
  sub?: boolean;
  /** 狭い画面では出さない */
  pc?: boolean;
  /** 狭い画面でのずれ */
  sm?: readonly [number, number];
}
const TAGS: Readonly<Record<string, Tag>> = {
  plug: { name: 'プラグ', at: [-66, 0, 10], dx: -6, dy: 46, stage: 0 },
  fuse: { name: 'ヒューズ', at: [-44, 4.4, -14], dx: -52, dy: -48, stage: 0 },
  di: { name: '整流ダイオード', at: [-27, 4, -14], dx: -52, dy: -88, stage: 1 },
  cin: { name: '平滑コンデンサ', at: [-9.2, 19, -5], dx: -38, dy: -34, stage: 2 },
  fet: { name: 'スイッチ（トランジスタ）', at: [6, 14.4, 0], dx: 24, dy: -92, stage: 3 },
  ic: { name: '制御 IC', at: [-10, 4.2, 13], dx: -58, dy: 92, stage: 3, sm: [-58, 62] },
  rs: { name: '電流を測る抵抗', at: [2.5, 2.7, 12.5], dx: -26, dy: 88, stage: 3, sub: true, sm: [34, 62] },
  c2: { name: 'IC 用のコンデンサ', at: [-7.95, 6.2, 4.8], dx: -172, dy: 104, stage: 3, sub: true, pc: true },
  tr: { name: 'トランス', at: [25, 18.5, 0], dx: 48, dy: -80, stage: 4, sm: [34, -40] },
  pc: { name: 'フォトカプラ（光で信号を伝達）', at: [25, 4.2, 20], dx: 12, dy: 58, stage: 5 },
  d2: { name: '出力ダイオード', at: [45, 5, -6], dx: -8, dy: -84, stage: 5, sm: [-26, -66] },
  cout: { name: '出力コンデンサ', at: [57, 12, 0], dx: 26, dy: -62, stage: 5 },
  zd: { name: '定電圧ダイオード', at: [41.5, 2.6, 20.3], dx: 104, dy: 48, stage: 5, sub: true, sm: [30, 62] },
  usb: { name: 'USB 端子', at: [76, 6.5, 0], dx: 18, dy: -44, stage: 5 },
};
/** この幅 [px] より狭ければ、選んだ段の名前だけを短く出す */
const NARROW = 640;
/** 押した所からこの距離 [px] までの部品を選ぶ */
const REACH = 60;
/** 点 [mm] の、図の座標 [px] */
export type Project = (p: V3) => readonly [number, number];

/** 図の (x, y) に最も近い部品の段。近くになければ null */
export function stageAt(x: number, y: number, project: Project): number | null {
  let best = REACH,
    hit: number | null = null;
  for (const t of Object.values(TAGS)) {
    const [px, py] = project(t.at),
      d = Math.min(Math.hypot(x - px, y - py), Math.hypot(x - px - t.dx, y - py - t.dy));
    if (d < best) {
      best = d;
      hit = t.stage;
    }
  }
  return hit;
}
/** トランスを境に、両側の電圧を書く */
function drawSides(g: CanvasRenderingContext2D, vac: number, small: boolean, project: Project): void {
  const [x, foot] = project([25, 0, -18]),
    y = small ? 18 : 24;
  g.font = `700 ${small ? 11.5 : 13}px ${SANS}`;
  g.shadowColor = '#000';
  g.shadowBlur = 5;
  g.textAlign = 'right';
  g.fillStyle = SIDE.hot;
  g.fillText(`${vac} V 側`, x - 12, y);
  g.textAlign = 'left';
  g.fillStyle = SIDE.cold;
  g.fillText('5 V 側', x + 12, y);
  g.shadowBlur = 0;
  g.strokeStyle = 'rgb(255 255 255/.5)';
  g.setLineDash([4, 4]);
  g.beginPath();
  g.moveTo(x, y - 8);
  g.lineTo(x, foot);
  g.stroke();
  g.setLineDash([]);
}
export function drawLabels(cv: HTMLCanvasElement, s: LabelState, project: Project): void {
  const o = open(cv);
  if (!o) return;
  const { g, w, h } = o,
    small = w < NARROW;
  g.textBaseline = 'middle';
  drawSides(g, s.vac, small, project);
  g.textAlign = 'center';
  g.lineWidth = 1;
  for (const [id, t] of Object.entries(TAGS)) {
    const chosen = t.stage === s.stage;
    if (((small || t.sub) && !chosen) || (small && t.pc) || (id === 'cin' && !s.cap)) continue;
    const name = small ? t.name.replace(/（.*/, '') : t.name,
      [x, y] = project(t.at),
      [dx, dy] = small ? (t.sm ?? [t.dx * 0.62, t.dy * 0.62]) : [t.dx, t.dy];
    g.globalAlpha = chosen ? 1 : 0.62;
    g.font = `${chosen ? 700 : 500} ${small ? 12 : 13}px ${SANS}`;
    g.strokeStyle = 'rgb(255 255 255/.6)';
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + dx, y + dy);
    g.stroke();
    g.fillStyle = '#eef2f5';
    g.beginPath();
    g.arc(x, y, 2.3, 0, 7);
    g.fill();
    /* 名前は図からはみ出させない */
    const half = g.measureText(name).width / 2,
      ty = Math.min(h - 14, Math.max(14, y + dy + (dy < 0 ? -10 : 10))),
      tx = Math.min(w - half - 8, Math.max(half + 8, x + dx));
    g.fillStyle = 'rgb(10 14 19/.72)';
    g.beginPath();
    g.roundRect(tx - half - 6, ty - 10, half * 2 + 12, 20, 4);
    g.fill();
    g.fillStyle = chosen ? '#fff' : '#d3dce4';
    g.fillText(name, tx, ty + 0.5);
  }
  g.globalAlpha = 1;
}
