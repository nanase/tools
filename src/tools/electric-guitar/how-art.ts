/**
 * しくみの枠の 01（弦の振動）と 02（ピックアップ）の絵: 斜め上から見て、手前を切った立体。
 * 幅 150・高さ 100。弦の線（eg-k-*）の高さは y=40（01）と y=30（02）。胴・指板・ピックの色は全体図と指板の図にそろえる
 */
const H = 100;
const r = (v: number) => Math.round(v * 10) / 10;
/** 弦の線の点 */
const curve = (f: (x: number) => number, x0: number, x1: number, y0: number): string => {
  let d = '';
  for (let x = x0; x <= x1; x += 1.5) d += `${d ? 'L' : 'M'}${r(x)} ${r(y0 - f(x))}`;
  return d;
};
/** 駒（左）から x0、ナット（右）まで L の弦の、n フレットの x */
const fret = (n: number, x0 = 8, L = 110) => x0 + L * 2 ** (-n / 12);
const FRETS = Array.from({ length: 17 }, (_, i) => fret(i + 1));

const wrap = (s: string) => `<svg class="eg-mini eg-art" viewBox="0 0 150 ${H}" aria-hidden="true">${s}</svg>`;
/** 引いた弦・倍音・ピック（弦を三角の頂点へ引き上げる） */
const strings = `${[1, 2, 3].map((n) => `<path class="eg-l2 eg-thin eg-k-h${n}" d="${curve((x) => (9 / n) * Math.sin(((x - 8) * n * Math.PI) / 110), 8, 118, 40)}"/>`).join('')}<path class="eg-l1 eg-k-pl" d="M8 40L40 18L118 40"/>`;
const PICK =
  '<g class="eg-k-pk"><path d="M40 19C36 15 32 9 32 5Q32 1 40 1T48 5C48 9 44 15 40 19Z" style="fill:#c9501f"/><path d="M39 16.5C35.5 13 33 8 33 5Q33 2 40 2C37 6 37 11 39 16.5Z" style="fill:#ee8550"/></g>';
/** 節のある定在波 */
const wave = `<path class="eg-l1 eg-k-sw" d="${curve((x) => 10 * Math.sin(((x - 6) * 2 * Math.PI) / 92), 6, 144, 30)}"/>`;

/** 斜めの投影。奥行き y は右上へ（横に kx 倍）、z は上 */
const p3 =
  (ox: number, oy: number, kx = 0.55) =>
  (x: number, y: number, z = 0): string =>
    `${r(ox + x + kx * y)} ${r(oy - z - 0.42 * y)}`;
const poly = (fill: string, ps: readonly string[]) => `<path d="M${ps.join('L')}Z" style="fill:${fill}"/>`;
/** 箱: 上・手前・右の面 */
function box3(
  P: ReturnType<typeof p3>,
  [x0, y0, z0]: readonly number[],
  [x1, y1, z1]: readonly number[],
  [t, f, s]: readonly string[],
): string {
  return (
    poly(s, [P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), P(x1, y0, z1)]) +
    poly(f, [P(x0, y0, z0), P(x1, y0, z0), P(x1, y0, z1), P(x0, y0, z1)]) +
    poly(t, [P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)])
  );
}
const STEEL = ['#c9d0d3', '#8b9499', '#6a7378'],
  BLACK = ['#4a5055', '#23272a', '#181b1d'];
/** 01: 胴からヘッドまで。弦をピックで引き上げた形と、それを作る倍音 */
function stringFig(): string {
  /* 弦は奥行き 18 の所で、弦の真下の指板が y=51 に来る */
  const P = p3(-9.9, 59);
  let s =
    '<defs><linearGradient id="eg-hb" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#8c3f1d"/><stop offset=".3" stop-color="#c47a32"/><stop offset=".6" stop-color="#d99a45"/><stop offset="1" stop-color="#6a2a14"/></linearGradient></defs>';
  /* 胴: 上の面は縁へ暗くなるぼかし塗り、手前と右は木の切り口 */
  s += box3(P, [-10, -4, -30], [64, 44, -4], ['url(#eg-hb)', '#b98248', '#6f4720']);
  s += poly('#43170f', [P(-10, -4, -6), P(64, -4, -6), P(64, -4, -4), P(-10, -4, -4)]);
  s += poly('#2d0f0b', [P(64, -4, -6), P(64, 44, -6), P(64, 44, -4), P(64, -4, -4)]);
  for (const z of [-11, -16, -21, -26])
    s += `<path d="M${P(-10, -4, z)}Q${P(24, -4, z + (z % 2 ? 2 : -2))} ${P(64, -4, z)}" style="stroke:#8a5a2c;stroke-width:.8;opacity:.7"/>`;
  s += box3(P, [44, 9, -11], [120, 27, -3], ['#cf9f60', '#a87840', '#83592a']);
  s += box3(P, [119.5, 9, -11], [146, 27, -5], ['#dbb175', '#a87840', '#83592a']);
  s += box3(P, [42, 9, -3], [119, 27, 0], ['#5d3c2c', '#432a1e', '#33200f']);
  for (const x of FRETS) s += poly('#d5dadb', [P(x, 9, 0.6), P(x + 1.5, 9, 0.6), P(x + 1.5, 27, 0.6), P(x, 27, 0.6)]);
  s += box3(P, [116.5, 9, 0], [119.5, 27, 10], ['#f3ead2', '#c9bc99', '#b5a985']);
  for (const x of [16, 25, 34]) s += box3(P, [x, 8, -4], [x + 4.5, 28, -1.5], BLACK);
  s += box3(P, [2, 8, -4], [13, 28, -1.5], STEEL) + box3(P, [6, 15, -1.5], [10.5, 20, 10], STEEL);
  /* ナットの先は、ヘッドの糸巻きの軸へ巻き取る */
  s += `${box3(P, [133, 15, -5], [137.5, 20, 0], STEEL)}<path d="M${P(118, 18, 10)}L${P(134, 17, -1.5)}" style="stroke:#c3c9cb;stroke-width:1.2"/>`;
  return wrap(
    `${s}<path class="eg-l0" d="M8 40H118"/>${strings}${PICK}<text class="eg-mt" x="70" y="12">弾く点</text>`,
  );
}
/** 02: ピックアップ。手前の磁石の真上（x=98）が節になる */
function pickupFig(): string {
  /* 6 本の弦の下に 1 つずつ並ぶ磁石のうち、手前の 1 つを切り口に見せる。ケースは弦の振れより下に置く */
  const P = p3(63.5, 87, 0.8),
    D = 27.5,
    T = 36,
    /** 磁石の左右の端と、頭の円の横と縦の半径 */
    M0 = 31,
    M1 = 38,
    RX = 3.5,
    RY = 1.5;
  let s = box3(P, [6, 0, 0], [63, D, T], ['#565d62', '#3a4146', '#23272a']);
  /* 切り口: ボビンの板・巻いた線・磁石 */
  s += poly('#14171a', [P(8.5, 0, 2), P(60.5, 0, 2), P(60.5, 0, T - 2), P(8.5, 0, T - 2)]);
  s +=
    poly('#d9cfb4', [P(10.5, 0, T - 5.5), P(58.5, 0, T - 5.5), P(58.5, 0, T - 2), P(10.5, 0, T - 2)]) +
    poly('#b8ae92', [P(10.5, 0, 2), P(58.5, 0, 2), P(58.5, 0, 5.5), P(10.5, 0, 5.5)]);
  for (const x0 of [13.4, 42.1])
    for (let i = 0; i < 5; i++)
      for (let j = 0; j < 4; j++) {
        const [x, y] = P(x0 + j * 4.5, 0, 8.2 + i * 4.9).split(' ');
        s += `<circle cx="${x}" cy="${y}" r="2.1" style="fill:${i % 2 ? '#d98a4e' : '#c06d36'}"/>`;
      }
  /* 奥の磁石の頭: 1 本ずつ、暗い穴から少し出た円 */
  for (const y0 of [23.6, 15.8, 8]) {
    const [x, y] = P(34.5, y0, T).split(' ').map(Number);
    s += `<ellipse cx="${x}" cy="${y}" rx="${RX + 0.7}" ry="${RY + 0.4}" style="fill:#1b1f22"/><ellipse cx="${x}" cy="${r(y - 0.5)}" rx="${RX - 0.3}" ry="${RY - 0.2}" style="fill:#c9d0d3"/>`;
  }
  s +=
    poly('#9aa3a8', [P(M0, 0, 0), P(M1, 0, 0), P(M1, 0, T + 1), P(M0, 0, T + 1)]) +
    poly('#c9d0d3', [P(M0, 0, 0), P(M0 + 2.2, 0, 0), P(M0 + 2.2, 0, T + 1), P(M0, 0, T + 1)]);
  s += `<path d="M${P(M0, 0, T + 1)}A${RX} ${RY} 0 0 1 ${P(M1, 0, T + 1)}Z" style="fill:#e2e7e8"/>`;
  /* ケースの上に重なる線は、配色によらず明るい色にする */
  return wrap(
    `${s}<path class="eg-l0" d="M6 30H144"/>${wave}<path class="eg-lt" d="M98 13V41"/><path d="M98 43V48" style="stroke:#fff;stroke-width:1.2"/><text class="eg-mt" x="98" y="9">節</text><text class="eg-mt" x="98" y="97">磁石</text><path d="M46 68H69" style="stroke:var(--screen-ink);stroke-width:1"/><path d="M69 68H75" style="stroke:#e8ecec;stroke-width:1"/><text class="eg-mt" x="28" y="72">コイル</text>`,
  );
}

export const STRING_FIG = stringFig(),
  PICKUP_FIG = pickupFig();
