/** 見本画像の物に印刷する絵（文字・模様）。1024×1024 の 1 枚を場面ごとに区切って使う */
const FONT = '"Hiragino Sans","Noto Sans JP",sans-serif';

function sheet(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const x = c.getContext('2d') as CanvasRenderingContext2D;
  x.fillStyle = '#fff';
  x.fillRect(0, 0, 1024, 1024);
  x.textBaseline = 'alphabetic';
  return [c, x];
}
/** 幅 w に収まるように字を詰めて書く */
function text(
  x: CanvasRenderingContext2D,
  s: string,
  px: number,
  py: number,
  font: string,
  fill: string,
  w?: number,
): void {
  x.font = font;
  x.fillStyle = fill;
  x.fillText(s, px, py, w);
}

/** 静物: 箱の正面（720×800）、目標板（右の列）、物差し（下の段）、本の背 */
export function stillTexture(): HTMLCanvasElement {
  const [c, x] = sheet();
  /* 箱の正面 */
  x.fillStyle = '#f7f4ec';
  x.fillRect(0, 0, 720, 800);
  text(x, 'JPEG', 44, 250, `800 236px "Helvetica Neue",Arial,sans-serif`, '#141414', 632);
  text(x, '画像の圧縮', 48, 372, `600 104px ${FONT}`, '#141414', 620);
  x.fillStyle = '#1d3fbf';
  x.fillRect(0, 424, 720, 150);
  text(x, '色の境目 RGB', 46, 534, `700 96px ${FONT}`, '#ff2a2a', 628);
  text(x, '8×8 DCT・量子化・ハフマン符号', 48, 652, `500 45px ${FONT}`, '#141414', 624);
  text(x, 'The quick brown fox jumps 0123456789', 48, 732, `500 38px Arial,sans-serif`, '#141414', 624);
  /* 目標板: 放射と縞 */
  const X = 724;
  x.fillStyle = '#fdfdfb';
  x.fillRect(X, 0, 300, 460);
  x.fillStyle = '#0c0c0c';
  for (let i = 0; i < 36; i += 2) {
    x.beginPath();
    x.moveTo(X + 150, 152);
    x.arc(X + 150, 152, 132, (i * Math.PI) / 18, ((i + 1) * Math.PI) / 18);
    x.fill();
  }
  let px = X + 18;
  for (const w of [16, 12, 9, 7, 5, 4])
    for (let k = 0; k < 4 && px + w <= X + 282; k++) {
      x.fillRect(px, 304, w, 62);
      px += w * 2;
    }
  let py = 380;
  for (const w of [8, 6, 4]) {
    for (let k = 0; k < 3; k++) {
      x.fillRect(X + 18, py, 264, w);
      py += w * 2;
    }
  }
  /* 物差し: 1 目盛り 1 mm */
  x.fillStyle = '#d6d9dc';
  x.fillRect(0, 840, 1024, 110);
  x.fillStyle = '#15181c';
  for (let i = 0; i <= 100; i++) {
    const h = i % 10 === 0 ? 58 : i % 5 === 0 ? 44 : 30;
    x.fillRect(12 + i * 10 - 1.6, 840, 3.2, h);
    if (i % 10 === 0 && i < 100) text(x, String(i / 10), 20 + i * 10, 934, `600 40px Arial,sans-serif`, '#15181c');
  }
  /* 本の背（横に書き、場面で縦に使う） */
  x.fillStyle = '#b3202a';
  x.fillRect(0, 960, 500, 64);
  text(x, 'HUFFMAN', 90, 1010, `700 50px Arial,sans-serif`, '#fff3d6');
  x.fillStyle = '#e8b21c';
  x.fillRect(508, 960, 516, 64);
  text(x, 'FOURIER', 610, 1010, `700 50px Arial,sans-serif`, '#1a2f6b');
  return c;
}

/** くだもの市: 案内板（1024×456） */
export function marketTexture(): HTMLCanvasElement {
  const [c, x] = sheet();
  x.fillStyle = '#1f3a30';
  x.fillRect(0, 0, 1024, 456);
  x.textAlign = 'center';
  text(x, 'くだもの市', 512, 196, `800 178px ${FONT}`, '#fbf6e6');
  x.fillStyle = '#1d3fbf';
  x.fillRect(0, 238, 1024, 112);
  text(x, '朝どれ 産地直送', 512, 326, `800 88px ${FONT}`, '#ff2a2a');
  /* 値札 */
  x.fillStyle = '#fbf8ee';
  x.fillRect(0, 470, 600, 196);
  text(x, '1 袋 500 円', 300, 596, `700 78px ${FONT}`, '#26221c');
  text(x, '土・日 10:00〜16:00 駅前広場', 512, 420, `600 54px ${FONT}`, '#fbf6e6');
  return c;
}
