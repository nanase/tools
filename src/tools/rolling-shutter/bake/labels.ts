/** 立体に貼る文字と標識。1 枚の絵に縦に並べ、立体の側は行の位置（cells）だけを使う */
type Paint = (x: CanvasRenderingContext2D, w: number, h: number) => void;
export interface Label {
  text: string;
  ink: string;
  /** 横の長さ ÷ 高さ */
  aspect: number;
  /** 下地の色 */
  bg?: string;
  font?: string;
  /** 文字の下に描く絵 */
  paint?: Paint;
}
/** 1 行の高さと幅 [画素] */
const H = 128;
const W = 512;

const disc = (x: CanvasRenderingContext2D, r: number, c: string) => {
  x.fillStyle = c;
  x.beginPath();
  x.arc(H / 2, H / 2, r, 0, 7);
  x.fill();
};
const RED = '#c6202a';
export const TRAIN_LABELS = [
  { text: '4705', ink: '#2b3033', aspect: 2.4 },
  { text: '47', ink: '#202326', aspect: 1 },
] as const satisfies readonly Label[];
export const MOTO_LABELS = [
  { text: '27', ink: '#17191b', aspect: 1.7, font: '900 104px "Arial Black", "Segoe UI", sans-serif' },
  { text: 'MOTO PARK', ink: '#fff', aspect: 3.6 },
] as const satisfies readonly Label[];
/** 店の看板 2 つ・最高速度・駐車禁止・時間の補助標識・立て看板 */
export const STREET_LABELS: readonly Label[] = [
  { text: 'カフェ', ink: '#fff', aspect: 3 },
  { text: '薬局', ink: '#fff', aspect: 2 },
  {
    text: '50',
    ink: '#1b4fa0',
    aspect: 1,
    paint: (x) => {
      disc(x, 63, RED);
      disc(x, 50, '#f7f7f4');
    },
  },
  {
    text: '',
    ink: '#000',
    aspect: 1,
    paint: (x) => {
      disc(x, 63, RED);
      disc(x, 50, '#1b56a8');
      x.strokeStyle = RED;
      x.lineWidth = 13;
      x.beginPath();
      x.moveTo(27, 27);
      x.lineTo(101, 101);
      x.stroke();
    },
  },
  { text: '8-20', ink: '#222', aspect: 3.3, bg: '#f4f3ee' },
  {
    text: '',
    ink: '#000',
    aspect: 0.72,
    bg: '#26332c',
    paint: (x, w) => {
      x.strokeStyle = '#efe9d6';
      x.lineWidth = 4;
      for (const [y, b] of [
        [56, 78],
        [74, 66],
        [92, 72],
        [110, 58],
      ]) {
        x.beginPath();
        x.moveTo(14, y);
        x.lineTo(b, y);
        x.stroke();
      }
      x.fillStyle = '#efe9d6';
      x.beginPath();
      x.arc(w / 2, 26, 13, 0, Math.PI);
      x.fill();
    },
  },
];

/** 行ごとの範囲 [u0, v0, u1, v1] */
export const cells = (L: readonly Label[]): number[][] =>
  L.map(({ aspect }, i) => [0, i / L.length, Math.min(W, H * aspect) / W, (i + 1) / L.length]);

export function sheet(L: readonly Label[]): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H * L.length;
  const x = cv.getContext('2d');
  if (!x) throw new Error('2d');
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  for (const [i, { text, ink, aspect, bg, font, paint }] of L.entries()) {
    const w = Math.min(W, H * aspect);
    if (bg) {
      x.fillStyle = bg;
      x.fillRect(0, i * H, w, H);
    }
    if (paint) {
      x.save();
      x.translate(0, i * H);
      paint(x, w, H);
      x.restore();
    }
    x.fillStyle = ink;
    x.font = font ?? `700 ${H * 0.78}px "Arial Narrow", "Hiragino Sans", "Segoe UI", sans-serif`;
    x.fillText(text, w / 2, (i + 0.54) * H, w * 0.96);
  }
  return cv;
}
