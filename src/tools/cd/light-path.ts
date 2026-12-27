/** 読み取り部の中を横から見た図と、受光部に当たる光の形 */
import { fixed } from '@lib/num/format';
import { area, beam, FILM, type G, label, line, open, type XY } from './draw';

/** 図の中の位置 [px]。x は光の道の中心、half はディスクのそばの光の幅の半分 */
const LENS = { x: 132, y: 122, half: 20 },
  /** レンズから光の集まる所までの高さ */
  FOCAL = 51,
  /** ディスクの記録面の高さ。反りがないとき */
  DISC_Y = 66,
  /** 反り 1 mm あたりの動き */
  PER_MM = 26,
  /** 光を分ける部品の高さと、その右の円柱レンズの位置 */
  SPLIT_Y = 222,
  SIDE_X = 228,
  /** 正面から見た受光部の、右の端からの位置と大きさの半分 */
  EYE = 52,
  EYE_R = 34,
  /** 部品を並べる幅の上限。広い画面では中央に置く */
  WIDE = 360;
/** これより大きいピントのずれは警告の色にする [µm]。規格のピットの高さでも読み誤りが出始める */
const BLUR_OK = 2;
/** ガラスの部品と金属の部品の色 */
const GLASS = '#8fc4dc',
  METAL = '#b9c0c6';

export interface LightPath {
  /** ディスクが上下に動いた量 [mm] と、レンズを上下させた量 [mm] */
  gap: number;
  lift: number;
  /** ピントのずれ [µm]。ディスクが遠いと正 */
  err: number;
}

/** 受光部の光。k が正なら遠い、負なら近いときの向きに細長い */
function shape(g: G, x: number, y: number, r: number, k: number, alpha: number): void {
  g.save();
  g.translate(x, y);
  g.rotate(-Math.PI / 4);
  g.fillStyle = beam(alpha);
  g.beginPath();
  g.ellipse(0, 0, r * (1 + k), r * (1 - k), 0, 0, 2 * Math.PI);
  g.fill();
  g.restore();
}
/** 光の道。行きと帰りは同じ道を通り、途中で分かれる。end は受光部の左の端 */
function rays(g: G, h: number, end: number, lens: number, disc: number, seen: number): void {
  const { x, half } = LENS,
    focus = lens - FOCAL,
    wide = 1.5 + (half * Math.abs(disc - focus)) / FOCAL,
    cone = (y0: number, r0: number, y1: number, r1: number): void =>
      area(g, [x - r0, y0], [x + r0, y0], [x + r1, y1], [x - r1, y1]);
  g.fillStyle = beam(0.5);
  /* ディスクが遠いと、光は手前で集まってから広がる */
  if (disc < focus) {
    cone(lens, half, focus, 1.5);
    cone(focus, 1.5, disc, wide);
  } else cone(lens, half, disc, wide);
  /* 光を分ける面は斜めなので、上下の光もその面で切る */
  g.fillStyle = beam(0.42);
  area(g, [x - half, lens], [x + half, lens], [x + 14, SPLIT_Y + 14], [x - 14, SPLIT_Y - 14]);
  area(g, [x - 14, SPLIT_Y - 14], [x + 14, SPLIT_Y + 14], [x + 3, h - 34], [x - 3, h - 34]);
  g.fillStyle = beam(0.36 * seen + 0.04);
  area(g, [x - 14, SPLIT_Y - 14], [x + 14, SPLIT_Y + 14], [SIDE_X, SPLIT_Y + 9], [SIDE_X, SPLIT_Y - 9]);
  area(g, [SIDE_X, SPLIT_Y - 9], [SIDE_X, SPLIT_Y + 9], [end, SPLIT_Y + 4], [end, SPLIT_Y - 4]);
}
/** ディスク。x0 は左の端 */
function plate(g: G, x0: number, w: number, disc: number): void {
  /* 下から透明な樹脂・反射膜・保護膜と印刷 */
  g.fillStyle = 'rgb(150 200 220/.28)';
  g.fillRect(x0, disc, w, 24);
  g.fillStyle = '#cfd5d8';
  g.fillRect(x0, disc - 3.5, w, 3.5);
  g.fillStyle = '#56616a';
  g.fillRect(x0, disc - 8, w, 4.5);
}
function glassware(g: G, h: number, lens: number): void {
  const { x } = LENS;
  /* レンズと、左右のコイル・磁石 */
  g.fillStyle = GLASS;
  g.beginPath();
  g.moveTo(x - 24, lens + 5);
  g.quadraticCurveTo(x, lens - 17, x + 24, lens + 5);
  g.fill();
  for (const s of [-1, 1]) {
    g.fillStyle = '#c8642f';
    g.fillRect(x + s * 30.5 - 5.5, lens + 1, 11, 16);
    g.fillStyle = '#6d7780';
    g.fillRect(x + s * 46 - 6, 116, 12, 32);
  }
  /* 光を分ける部品（ビームスプリッタ） */
  g.fillStyle = 'rgb(160 205 225/.26)';
  g.strokeStyle = 'rgb(200 230 240/.75)';
  g.fillRect(x - 20, SPLIT_Y - 20, 40, 40);
  g.strokeRect(x - 20, SPLIT_Y - 20, 40, 40);
  line(g, [x - 20, SPLIT_Y - 20], [x + 20, SPLIT_Y + 20]);
  g.fillStyle = GLASS;
  g.fillRect(SIDE_X - 4, SPLIT_Y - 14, 8, 28);
  g.fillStyle = METAL;
  g.fillRect(x - 13, h - 32, 26, 9);
  g.fillRect(x - 8, h - 40, 16, 9);
}
/** 4 つに分かれた受光部を正面から見た図 */
function detector(g: G, [x, y]: XY, err: number, seen: number): void {
  const q = EYE_R,
    u = err / 6;
  g.save();
  g.beginPath();
  g.rect(x - q, y - q, q * 2, q * 2);
  g.clip();
  g.fillStyle = '#1b2a3a';
  g.fill();
  /* ピントの近くでは細長くなり、大きくずれると丸く大きくぼける */
  shape(g, x, y, 11 + Math.min(34, Math.abs(err) * 0.3), (1.05 * u) / (1 + u * u), 0.25 + 0.65 * seen);
  g.restore();
  g.strokeStyle = '#7e97ad';
  g.strokeRect(x - q, y - q, q * 2, q * 2);
  line(g, [x, y - q], [x, y + q]);
  line(g, [x - q, y], [x + q, y]);
  label(g, '受光部（正面）', x - 6, y - q - 9, { align: 'center' });
  label(g, 'ピントのずれ', x, y + q + 18, { align: 'center' });
  const e = Math.abs(err);
  label(g, `${fixed(e, e < 10 ? 1 : 0)} µm`, x, y + q + 36, {
    weight: 700,
    align: 'center',
    color: e > BLUR_OK ? FILM.warn : FILM.ink,
  });
}

export function drawLightPath(cv: HTMLCanvasElement, { gap, lift, err }: LightPath): void {
  const o = open(cv);
  if (!o) return;
  const { g, h } = o,
    w = Math.min(o.w, WIDE),
    left = (o.w - w) / 2,
    lens = LENS.y - lift * PER_MM,
    disc = DISC_Y + 5 - gap * PER_MM,
    /* 受光部に届く光の割合。ずれるほど広がって弱くなる */
    seen = 6 / (6 + Math.abs(err));
  g.save();
  g.translate(left, 0);
  g.lineWidth = 1;
  rays(g, h, w - EYE - EYE_R, lens, disc, seen);
  plate(g, 12 - left, o.w - 24, disc);
  glassware(g, h, lens);
  detector(g, [w - EYE, SPLIT_Y], err, seen);
  label(g, 'ディスク', 16 - left, disc - 14);
  label(g, '対物レンズ', LENS.x + 58, 138);
  label(g, '半導体レーザー', LENS.x - 22, h - 24, { align: 'right' });
  label(g, '円柱レンズ', SIDE_X - 18, SPLIT_Y + 34, { align: 'center' });
  label(g, 'コイル', LENS.x - 58, 138, { align: 'right' });
  label(g, 'ビームスプリッタ', LENS.x - 28, SPLIT_Y + 5, { align: 'right' });
  /* 光の形と、ディスクの遠さの対応 */
  (['近い', '合う', '遠い'] as const).forEach((s, i) => {
    const x = w - 128 + i * 50,
      y = h - 38;
    shape(g, x, y, 7.5, 0.5 * (i - 1), 0.9);
    label(g, s, x, y + 27, { size: 12, align: 'center', color: FILM.sub });
  });
  g.restore();
}
