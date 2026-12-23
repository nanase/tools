/** 文字: 縦組みの新聞の紙面。網点の写真・活字の大きさの見本・表・英文を入れる */
import { type Img, mkImg } from '../resample';

const MIN = '"Hiragino Mincho ProN","Yu Mincho","Noto Serif JP","Noto Serif CJK JP",serif',
  GO = 'system-ui,"Hiragino Sans","Noto Sans JP","Yu Gothic UI",Meiryo,sans-serif',
  INK = '#17140f';

export function genNewspaper(): Img {
  const W = 768,
    H = 512,
    cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const c = cv.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  c.fillStyle = '#f1ebdc';
  c.fillRect(0, 0, W, H);
  c.fillStyle = INK;
  c.strokeStyle = INK;
  const line = (x0: number, y0: number, x1: number, y1: number, w = 1): void => {
    c.lineWidth = w;
    c.beginPath();
    c.moveTo(x0, y0);
    c.lineTo(x1, y1);
    c.stroke();
  };
  /** 縦組み。x は行の中心、y は上端。1 行が len を超えたら左の行へ送る。描いた行の数を返す */
  const tate = (
    s: string,
    x: number,
    y: number,
    sz: number,
    len: number,
    font: string,
    lead = 1.6,
    wt = 400,
  ): number => {
    c.font = `${wt} ${sz}px ${font}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const n = Math.floor(len / sz + 0.01);
    let i = 0,
      col = 0;
    for (const ch of s) {
      if (ch === '\n' || (i >= n && !'、。」'.includes(ch))) {
        i = 0;
        col++;
        if (ch === '\n') continue;
      }
      const X = x - col * sz * lead,
        Y = y + (i + 0.5) * sz;
      if ('ー―「」（）'.includes(ch)) {
        c.save();
        c.translate(X, Y);
        c.rotate(Math.PI / 2);
        if (ch === 'ー') c.scale(1, -1);
        c.fillText(ch, 0, 0);
        c.restore();
      } else if ('、。'.includes(ch)) c.fillText(ch, X + sz * 0.6, Y - sz * 0.6);
      else if ('ぁぃぅぇぉっゃゅょァィゥェォッャュョ'.includes(ch)) c.fillText(ch, X + sz * 0.1, Y - sz * 0.1);
      else c.fillText(ch, X, Y);
      i++;
    }
    c.textAlign = 'left';
    c.textBaseline = 'alphabetic';
    return col + 1;
  };

  /* 題字: 細かい縞を敷いた白抜きの囲み */
  c.lineWidth = 1;
  for (let i = 0; i < 62; i++) line(692 + i, 14.5, 692 + i, 226.5, i % 2 ? 0.8 : 0.01);
  c.fillStyle = '#f1ebdc';
  c.fillRect(698, 20, 50, 201);
  c.fillStyle = INK;
  c.lineWidth = 2;
  c.strokeRect(692, 14, 62, 213);
  c.lineWidth = 0.7;
  c.strokeRect(697.5, 19.5, 51, 202);
  tate('画素新聞', 723, 24, 47.5, 196, MIN, 1, 800);
  c.font = `600 10px ${GO}`;
  c.textAlign = 'center';
  c.fillText('第 12345 号', 723, 243);
  c.fillText('朝 刊', 723, 258);
  c.textAlign = 'left';
  line(692, 265.5, 754, 265.5);

  /* 見出し */
  c.fillStyle = INK;
  c.fillRect(630, 14, 52, 300);
  c.fillStyle = '#f1ebdc';
  tate('縮小で細線消える', 656, 20, 36, 290, GO, 1, 800);
  c.fillStyle = INK;
  tate('拡大はぼけと輪に注意', 610, 16, 28, 290, MIN, 1, 800);
  tate('手法ごとの差、十一種を比較', 583, 16, 19, 290, GO, 1, 600);

  /* 写真: 斜めの網点で描いた湖と山 */
  const PX = 330,
    PY = 16,
    PW = 236,
    PH = 158;
  const tone = (x: number, y: number): number => {
    const u = x / PW,
      v = y / PH,
      far =
        0.4 -
        0.24 * Math.exp(-(((u - 0.36) / 0.13) ** 2)) -
        0.14 * Math.exp(-(((u - 0.72) / 0.12) ** 2)) +
        0.018 * Math.sin(u * 47),
      near = 0.6 - 0.05 * Math.sin(u * 9 + 1) - 0.025 * Math.abs(Math.sin(u * 60));
    if (Math.hypot((u - 0.8) * 1.5, v - 0.17) < 0.075) return 0.02;
    if (v < far) return 0.16 + 0.35 * (1 - v / 0.45) * 0.6 + 0.08 * Math.sin(u * 8 + v * 30);
    if (v < 0.63 && v < near) {
      const cap = v - far < 0.09 + 0.03 * Math.sin(u * 80);
      return cap ? 0.06 + (Math.sin(u * 34) > 0.2 ? 0.25 : 0) : 0.5 + 0.18 * Math.sin(u * 40 + v * 22);
    }
    if (v < 0.63) return 0.88;
    return (
      0.42 + 0.3 * Math.sin(v * 130 + 3 * Math.sin(u * 14)) * (v - 0.45) - 0.3 * Math.exp(-(((u - 0.8) / 0.06) ** 2))
    );
  };
  c.save();
  c.beginPath();
  c.rect(PX, PY, PW, PH);
  c.clip();
  const P = 3.6,
    q = Math.SQRT1_2 * P;
  for (let j = -90; j < 90; j++)
    for (let i = -90; i < 90; i++) {
      const x = PW / 2 + (i - j) * q,
        y = PH / 2 + (i + j) * q;
      if (x < -3 || y < -3 || x > PW + 3 || y > PH + 3) continue;
      const t = Math.min(1, Math.max(0.01, tone(x, y)));
      c.beginPath();
      c.arc(PX + x, PY + y, P * 0.72 * Math.sqrt(t), 0, 6.283);
      c.fill();
    }
  c.restore();
  c.lineWidth = 1;
  c.strokeRect(PX + 0.5, PY + 0.5, PW - 1, PH - 1);
  c.font = `10px ${GO}`;
  c.fillText('網点で刷った湖畔の写真。縮小でモアレが出る', PX, PY + PH + 13);

  /* 本文: 段の間に細い罫を引く */
  tate(
    '　画像を縮めると、細い線は隣の画素と混ざって薄い灰色になる。間引くだけの方法では線そのものが抜け、文字の横画が欠けることもある。先に細かい模様をぼかしておけば、こうした抜けは起こりにくい。',
    558,
    200,
    12,
    114,
    MIN,
    1.72,
  );
  line(330, 320.5, 682, 320.5, 0.8);
  tate(
    '　拡大では、元の画素と画素の間を埋める値を決める。近くの一個を写せば角が立ち、周りの多くを混ぜれば輪郭が甘くなる。鋭さを優先すると、縁の外側に薄い輪が出る。\n　一度縮めた画像は、拡大しても細部が戻らない。失われた線や点の情報は増えないからだ。\n　画数の多い漢字ほど、方法の差がはっきり出る。',
    674,
    328,
    10,
    82,
    MIN,
    1.6,
  );

  /* 活字の大きさの見本 */
  const BX = 14,
    BY = 14;
  c.lineWidth = 2;
  c.strokeRect(BX + 1, BY + 1, 298, 208);
  c.lineWidth = 0.7;
  c.strokeRect(BX + 4.5, BY + 4.5, 291, 201);
  c.fillRect(BX + 5, BY + 5, 290, 20);
  c.fillStyle = '#f1ebdc';
  c.font = `700 13px ${GO}`;
  c.fillText('活字の大きさ', BX + 12, BY + 20);
  c.fillStyle = INK;
  let y = BY + 30;
  for (const s of [40, 30, 22, 16, 12, 10, 8, 7]) {
    const h = Math.max(s * 1.06, 11);
    c.textBaseline = 'middle';
    c.font = `10px ${GO}`;
    c.fillStyle = '#6a6252';
    c.fillText(`${s}px`, BX + 12, y + h / 2);
    c.fillStyle = INK;
    c.font = `500 ${s}px ${MIN}`;
    c.fillText('鬱麟 永', BX + 46, y + h / 2);
    c.font = `500 ${s}px ${GO}`;
    c.fillText('Ag 28', BX + 50 + s * 3.38, y + h / 2);
    y += h + 1;
  }
  c.textBaseline = 'alphabetic';

  /* 表 */
  const TX = 14,
    TY = 234,
    CWS = [96, 48, 92, 64],
    rows = [
      ['手法', '画素', '弱点', '速さ'],
      ['最近傍', '1', 'ジャギー', '速い'],
      ['バイリニア', '4', 'ぼけ', '速い'],
      ['Catmull-Rom', '16', 'リンギング', '中'],
      ['Lanczos3', '36', 'リンギング', '遅い'],
    ];
  c.fillStyle = '#d9d0ba';
  c.fillRect(TX, TY, 300, 18);
  c.fillStyle = INK;
  rows.forEach((r, j) => {
    let x = TX;
    c.font = `${j ? 500 : 700} 12px ${GO}`;
    r.forEach((s, i) => {
      c.fillText(s, x + 6, TY + 13.5 + j * 18);
      x += CWS[i];
    });
  });
  for (let j = 0; j <= 5; j++) line(TX, TY + 0.5 + j * 18, TX + 300, TY + 0.5 + j * 18, j === 0 || j === 5 ? 1.6 : 0.8);
  CWS.reduce((x, w) => {
    line(x + 0.5, TY, x + 0.5, TY + 90, 0.8);
    return x + w;
  }, TX);
  line(TX + 300, TY, TX + 300, TY + 90, 0.8);

  /* 英文 */
  c.font = `700 19px Georgia,"Times New Roman",serif`;
  c.fillText('The Daily Pixel', 14, 351);
  line(14, 356.5, 162, 356.5, 2);
  line(14, 359.5, 162, 359.5, 0.7);
  c.font = `10.5px Georgia,"Times New Roman",serif`;
  [
    'The quick brown fox jumps over',
    'the lazy dog. 0123456789. Small',
    'type is the first thing to become',
    'unreadable after a reduction, and',
    'enlarging it again never brings',
    'the lost strokes back.',
  ].forEach((s, i) => {
    c.fillText(s, 14, 374 + i * 13.5);
  });
  c.font = `8px Georgia,"Times New Roman",serif`;
  [
    'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
    'The five boxing wizards jump quickly.',
    'Pack my box with five dozen liquor jugs.',
  ].forEach((s, i) => {
    c.fillText(s, 14, 459 + i * 11);
  });

  /* 広告: 斜めの光線と同心円 */
  const AX = 172,
    AY = 334,
    AW = 142,
    AH = 164;
  c.save();
  c.beginPath();
  c.rect(AX, AY, AW, AH);
  c.clip();
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2 + 0.04;
    line(
      AX + 71 + Math.cos(a) * 44,
      AY + 66 + Math.sin(a) * 44,
      AX + 71 + Math.cos(a) * 160,
      AY + 66 + Math.sin(a) * 160,
      1.1,
    );
  }
  c.fillStyle = '#f1ebdc';
  c.fillRect(AX, AY + 122, AW, 50);
  c.restore();
  for (let i = 0; i < 7; i++) {
    c.lineWidth = 1.1;
    c.beginPath();
    c.arc(AX + 71, AY + 66, 40 - i * 5, 0, 6.283);
    c.stroke();
  }
  c.beginPath();
  c.arc(AX + 71, AY + 66, 6, 0, 6.283);
  c.fill();
  c.lineWidth = 1.6;
  c.strokeRect(AX + 1, AY + 1, AW - 2, AH - 2);
  line(AX, AY + 122.5, AX + AW, AY + 122.5);
  c.textAlign = 'center';
  c.font = `800 18px ${GO}`;
  c.fillText('虫眼鏡', AX + 71, AY + 142);
  c.font = `9px ${GO}`;
  c.fillText('小さな字も八倍に拡大', AX + 71, AY + 156);
  c.textAlign = 'left';

  /* 天気: 折れ線と記号 */
  const GX = 330,
    GY = 424;
  line(330, 416.5, 754, 416.5, 0.8);
  c.font = `700 12px ${GO}`;
  c.fillText('きょうの気温', GX, GY + 10);
  for (let i = 0; i <= 5; i++) line(GX + 22, GY + 18.5 + i * 10, GX + 228, GY + 18.5 + i * 10, 0.5);
  const tmp = [6, 5, 4, 7, 12, 16, 17, 14, 10, 8];
  c.lineWidth = 1.6;
  c.beginPath();
  tmp.forEach((v, i) => {
    c.lineTo(GX + 28 + i * 21, GY + 68 - v * 2.7);
  });
  c.stroke();
  tmp.forEach((v, i) => {
    c.beginPath();
    c.arc(GX + 28 + i * 21, GY + 68 - v * 2.7, 2.4, 0, 6.283);
    c.fill();
  });
  c.font = `8px ${GO}`;
  ['0', '3', '6', '9', '12', '15', '18', '21', '24'].forEach((s, i) => {
    c.fillText(s, GX + 24 + i * 23.3, GY + 78);
  });
  ['20', '10', '0'].forEach((s, i) => {
    c.fillText(s, GX + 6, GY + 22 + i * 24);
  });
  c.font = `10px ${GO}`;
  [
    '札幌　雪　　−3 / 1',
    '東京　晴　　 4 / 12',
    '大阪　曇　　 5 / 11',
    '福岡　晴　　 7 / 14',
    '那覇　雨　　17 / 21',
  ].forEach((s, i) => {
    c.fillText(s, 576, GY + 14 + i * 14);
  });
  c.font = `9px ${GO}`;
  ['注　最低と最高', '単位は度', '北から順'].forEach((s, i) => {
    c.fillText(s, 692, 440 + i * 12);
  });
  line(322.5, 14, 322.5, 498, 0.8);
  line(686.5, 14, 686.5, 412, 0.8);
  tate('線の抜けた例は次の面', 742, 274, 10, 136, GO, 1.7);
  tate('天気と番組は裏面', 722, 274, 10, 136, GO, 1.7);
  tate('一部百円', 702, 274, 10, 136, GO, 1.7);

  /* 紙の地合いと、折り目の淡い影 */
  const im = c.getImageData(0, 0, W, H),
    d = im.data;
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      let n = (i * 374761393 + j * 668265263) | 0;
      n = Math.imul(n ^ (n >>> 13), 1274126177);
      const e = (((n ^ (n >>> 16)) >>> 0) / 2 ** 32 - 0.5) * 7,
        f =
          1 -
          0.09 * Math.exp(-(((j - 322) / 9) ** 2)) +
          0.03 * Math.exp(-(((j - 306) / 9) ** 2)) -
          0.05 * Math.max(0, i / W - 0.6),
        p = (j * W + i) * 4;
      for (let k = 0; k < 3; k++) d[p + k] = d[p + k] * f + e;
    }
  return mkImg(W, H, d);
}
