/** 盤のラベル。曲の名前と演奏者を書いた絵を 2D のキャンバスで作る */
const N = 1024,
  MID = N / 2,
  RED = '#b8391f',
  CREAM = '#ece0c4';
const FONT = '"Hiragino Sans","Noto Sans JP",system-ui,sans-serif';

/** 幅 max に収まるように 1 行か 2 行に分ける。切れ目は空白を優先し、入りきらない分は … で省く */
export function split(s: string, max: number, width: (s: string) => number): string[] {
  if (width(s) <= max) return [s];
  const chars = [...s];
  let n = 0;
  while (n < chars.length && width(chars.slice(0, n + 1).join('')) <= max) n++;
  const space = chars.slice(0, n + 1).lastIndexOf(' '),
    cut = space > n * 0.4 ? space : Math.max(1, n),
    rest = [...chars.slice(cut).join('').trim()];
  if (width(rest.join('')) <= max) return [chars.slice(0, cut).join('').trim(), rest.join('')];
  while (rest.length && width(`${rest.join('')}…`) > max) rest.pop();
  return [chars.slice(0, cut).join('').trim(), `${rest.join('')}…`];
}

export function drawLabel(title: string, by: string, mono: boolean): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = cv.height = N;
  const g = cv.getContext('2d');
  if (!g) return cv;
  g.fillStyle = RED;
  g.fillRect(0, 0, N, MID);
  g.fillStyle = CREAM;
  g.fillRect(0, MID, N, MID);
  g.lineWidth = 5;
  for (const [color, from] of [
    [CREAM, Math.PI],
    [RED, 0],
  ] as const)
    for (const r of [486, 462]) {
      g.strokeStyle = color;
      g.beginPath();
      g.arc(MID, MID, r, from, from + Math.PI);
      g.stroke();
    }
  g.textAlign = 'center';
  g.fillStyle = '#f4ead2';
  g.font = `800 84px ${FONT}`;
  const lines = split(title, 660, (s) => g.measureText(s).width);
  lines.forEach((s, i) => {
    g.fillText(s, MID, (lines.length > 1 ? 250 : 310) + i * 104, 700);
  });
  g.fillStyle = '#6b2415';
  g.font = `600 40px ${FONT}`;
  split(by, 660, (s) => g.measureText(s).width).forEach((s, i) => {
    g.fillText(s, MID, 640 + i * 52, 700);
  });
  g.font = `700 46px ${FONT}`;
  g.fillText('A 面', MID, 790);
  g.font = `600 38px ${FONT}`;
  g.fillText(`33 1/3 回転　${mono ? 'モノラル' : 'ステレオ'}`, MID, 850);
  g.fillStyle = '#0c0c0c';
  g.beginPath();
  g.arc(MID, MID, 37, 0, 2 * Math.PI);
  g.fill();
  return cv;
}
