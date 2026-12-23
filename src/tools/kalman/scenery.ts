/**
 * 線路の図の景色と台車の絵（SVG の文字列）。田園の線路を保線の台車が走り、線路わきの測量機が光で位置を測る。
 * 斜投影なので、景色は L ごとに同じ絵を並べ、台車は 1 つの絵をずらすだけで動く
 */
import { f1, hull, Oblique, type P2, poly } from '@lib/gfx/view3d';
import { mulberry32 } from '@lib/num/rng';

/** 景色の高さと、繰り返しの長さ（図の幅 800 より長い） */
export const H = 142;
export const L = 864;
/** 奥行き 1 あたりの、右へのずれと上へのずれ */
const DX = 0.24;
const DY = 0.36;
const v = new Oblique(DX, DY, H + 8);
/** 地平線の図の y */
const HZ = 66;
/** 道床の上の面の高さと、手前の肩・奥の肩・2 本のレールの奥行き */
const BED = 12;
const Z1 = -26;
const Z2 = -134;
const R1 = -48;
const R2 = -92;
/** レールの上の面の高さ */
const TOP = BED + 9;
/** 道床の奥の肩の図の y。田と木はここから上に描く */
const Y0 = v.pt([0, 0, Z2])[1];
/** 光の通る高さと奥行き、三脚を立てる奥行き */
const BY = 62;
const BZ = -95;
const BT = -127;
/** 光の図の y と、光がプリズムに当たる x（台車の中央から） */
export const BEAM = v.pt([0, BY, BZ])[1];
export const FACE = -5;
/** 距離計の側に見せる景色の、繰り返しの中の始まり（木と電柱が距離計に重ならない所） */
export const CUT = 400;

/** 空のぼかし。図の中に 1 回だけ置く */
export const SKY =
  '<defs><linearGradient id="kl-sky" x1="0" y1="0" x2="0" y2="1"><stop class="kl-sk0" offset="0"/><stop class="kl-sk1" offset="1"/></linearGradient></defs>';
/** 動かない空と野。w は図の幅 */
export const ground = (w: number): string =>
  `<rect fill="url(#kl-sky)" x="-2" y="-2" width="${w + 4}" height="${HZ + 4}"/>` +
  `<rect class="kl-fld" x="-2" y="${HZ}" width="${w + 4}" height="${H - HZ}"/>`;

/** 遠くの山なみ。両端がつながる正弦の和で、台車の RATE 倍の速さで流れる */
export const FAR_L = 900;
export const FAR_RATE = 0.12;
export const FAR = (() => {
  const ridge = (cls: string, y: number, waves: readonly (readonly [number, number])[]) => {
    let d = `M0 ${HZ + 1}`;
    for (let x = 0; x <= FAR_L; x += 12) {
      let h = 0;
      for (const [a, k] of waves) h += a * Math.sin((2 * Math.PI * k * x) / FAR_L + k * 1.7);
      d += `L${x} ${f1(y - h)}`;
    }
    return `<path class="${cls}" d="${d}L${FAR_L} ${HZ + 1}Z"/>`;
  };
  return (
    ridge('kl-mt0', 36, [
      [11, 2],
      [6, 5],
      [2.5, 11],
    ]) +
    ridge('kl-mt1', 53, [
      [5, 3],
      [3.4, 7],
      [1.4, 17],
    ])
  );
})();

/** 左右へ続く面。a と b は上下の端の [高さ, 奥行き]。継ぎ目が出ないよう 1 だけ長くする */
function strip(cls: string, a: readonly [number, number], b: readonly [number, number]): string {
  const [p, q] = [a, b].map(([y, z]) => v.pt([0, y, z])[1]);
  return `<rect class="${cls}" x="0" y="${f1(Math.min(p, q))}" width="${L + 1}" height="${f1(Math.abs(p - q))}"/>`;
}
/** 田のあぜ。地平線から道床の奥の肩まで */
function fields(): string {
  const w = L / 6,
    up = Y0 - HZ - 3;
  let s = '';
  for (let i = 0; i < 6; i++)
    s += `<path class="kl-pd${i % 3}" d="M${f1(i * w)} ${f1(Y0)}h${f1(w - 5)}l${f1((up * DX) / DY)} ${f1(-up)}h${f1(-w + 5)}Z"/>`;
  return s;
}
/** 木。3 つの丸い茂みを、暗い色と明るい色で重ねる */
function tree(x: number, h: number): string {
  const lumps = [
    [-0.24, 0.42, 0.24],
    [0.25, 0.4, 0.23],
    [0, 0.7, 0.29],
  ];
  const leaves = (cls: string, dx: number, dy: number, k: number) =>
    lumps
      .map(
        ([a, b, r]) =>
          `<circle class="${cls}" cx="${f1(x + (a + dx) * h)}" cy="${f1(Y0 - (b + dy) * h)}" r="${f1(r * k * h)}"/>`,
      )
      .join('');
  return `<rect class="kl-trk" x="${f1(x - 1.5)}" y="${f1(Y0 - h * 0.3)}" width="3" height="${f1(h * 0.3)}"/>${leaves('kl-tr1', 0, 0, 1)}${leaves('kl-tr0', -0.05, 0.05, 0.72)}`;
}
/** 電柱と電線 */
function poles(): string {
  let s = '',
    wire = '';
  for (let i = 0; i < 3; i++) {
    const x = 90 + (i * L) / 3,
      n = x + L / 3;
    s += `<path class="kl-pole" d="M${x} ${f1(Y0)}V6M${x - 9} 11h18"/>`;
    for (const q of [-7, 7]) wire += `M${x + q} 11Q${(x + n) / 2 + q} 20 ${n + q} 11`;
  }
  return `${s}<path class="kl-wire" d="${wire}"/>`;
}
/** 道床と、明るい粒・暗い粒の砕石 */
function ballast(): string {
  const r = mulberry32(11),
    W = 20,
    grit = ['', ''];
  for (let i = 0; i < 620; i++) {
    const z = Z1 + W + r() * (Z2 - Z1 - W),
      y = z > Z1 ? (BED * (Z1 + W - z)) / W : BED,
      py = v.pt([0, y, z])[1],
      x = 4 + r() * (L - 8),
      q = 1.1 + 1.1 * r();
    grit[i % 2] += `M${f1(x)} ${f1(py)}l${f1(q)} ${f1(-q)}l${f1(q * 1.1)} ${f1(q * 0.4)}l${f1(-q * 0.5)} ${f1(q)}z`;
  }
  return (
    strip('kl-bal', [BED, Z1], [BED, Z2]) +
    strip('kl-bals', [BED, Z1], [0, Z1 + W]) +
    `<path class="kl-g0" d="${grit[0]}"/><path class="kl-g1" d="${grit[1]}"/>`
  );
}
function sleepers(): string {
  const n = 24;
  let s = '';
  for (let i = 0; i < n; i++) {
    const x = (i * L) / n;
    s += v.box('kl-slp', x + 2, BED - 3, R2 - 18, x + 14, BED + 3, Z1 - 6);
  }
  return s;
}
const rail = (z: number): string =>
  strip('kl-web', [BED + 3, z + 2], [TOP - 2, z + 2]) +
  strip('kl-steel-f', [TOP - 2.4, z + 2.6], [TOP, z + 2.6]) +
  strip('kl-steel-t', [TOP, z + 2.6], [TOP, z - 2.6]);
/** 繰り返す景色（長さ L）。手前の物ほど後に描く */
export const BACK =
  fields() +
  [
    [196, 56],
    [228, 44],
    [562, 50],
    [738, 60],
    [776, 46],
  ]
    .map(([x, h]) => tree(x, h))
    .join('') +
  poles() +
  ballast() +
  sleepers() +
  rail(R2) +
  rail(R1);

/** 台車の影。荷台の輪郭をレールの上の面へ落とす。1 下がる間に右へ 0.6・奥へ 0.4 進む */
function shadow(hw: number, y1: number): string {
  const ps: P2[] = [];
  for (const x of [-hw, hw])
    for (const y of [TOP, y1])
      for (const z of [R2 - 6, R1 + 6]) ps.push(v.pt([x + 0.6 * (y - BED), BED, z - 0.4 * (y - BED)]));
  return poly('kl-fsh', hull(ps));
}
/** 台車（車輪を除く）。原点は台車の中央で、プリズムの中心も x = 0 に来る */
export const CART = (() => {
  const W = 42,
    y = TOP + 9,
    grip = v.pt([16.5, y + 14, R1 - 6]),
    rail = y + 34,
    /* 奥行きの分だけ右へずれるので、先に戻しておく */
    px = BZ * DX;
  let s = shadow(W, y + 6);
  s += v.box('kl-frm', -W, y, R2 - 6, W, y + 5, R1 + 6);
  s += v.box('kl-steel', -W + 2, y + 5, R2 - 4, W - 2, y + 6.5, R1 + 4);
  /* 道具箱 */
  s += v.box('kl-body', 3, y + 6.5, R2 + 4, 30, y + 19, R1 - 6);
  s += `<rect class="kl-grip" x="${f1(grip[0] - 5)}" y="${f1(grip[1])}" width="10" height="2.6" rx="1.3"/>`;
  /* 手すり */
  for (const z of [R2 - 2, R1 + 2]) s += v.tube('kl-steel', [W - 5, y + 5, z], [W - 5, rail, z], 1.5);
  s += v.tube('kl-steel', [W - 5, rail, R2 - 2], [W - 5, rail, R1 + 2], 1.5);
  /* 竿の先の全周プリズム。上下のふたの間にガラスの面が並び、どの向きからの光も返す */
  s += v.tube('kl-steel', [px, y + 6, BZ], [px, BY - 6, BZ], 1.3);
  s += `<rect class="kl-spot" x="${FACE}" y="${f1(BEAM - 5)}" width="10" height="10"/>`;
  s += `<path class="kl-fct" d="M${FACE} ${f1(BEAM - 5)}l3.3 10l3.4 -10l3.3 10"/>`;
  for (const q of [-9, 5]) s += `<rect class="kl-tgt" x="-6.5" y="${f1(BEAM + q)}" width="13" height="4" rx="1.4"/>`;
  return s;
})();

/** 車輪の半径と、2 つの車輪の中心の図の座標 */
export const WHEEL_R = 8.5;
export const WHEELS: readonly P2[] = [-27, 27].map((x) => v.pt([x, TOP + WHEEL_R, R1 + 2.6]));
/** 中心を原点に置いた車輪。回転が分かるよう穴をあける */
export const WHEEL =
  `<circle class="kl-dark-r" r="${WHEEL_R}"/><circle class="kl-steel-f" r="6.2"/>` +
  [
    [3.7, 0],
    [0, 3.7],
    [-3.7, 0],
    [0, -3.7],
  ]
    .map(([x, y]) => `<circle class="kl-dark-f" cx="${x}" cy="${y}" r="1.2"/>`)
    .join('');

/** 三脚に載せた測量機と、右の端 w を少し越える所までの光 */
export function station(w: number): string {
  const x = w - 31,
    y = BEAM,
    foot = v.pt([0, BED, BT])[1],
    leg = (dx: number, dy: number) =>
      poly('kl-leg', [
        [x - 1.6, y + 15],
        [x + 1.6, y + 15],
        [x + dx + 0.9, foot + dy],
        [x + dx - 0.9, foot + dy],
      ]),
    part = (cls: string, dx: number, dy: number, pw: number, ph: number, r: number) =>
      `<rect class="${cls}" x="${f1(x + dx)}" y="${f1(y + dy)}" width="${pw}" height="${ph}" rx="${r}"/>`;
  return (
    `<ellipse class="kl-fsh" cx="${f1(x + 10)}" cy="${f1(foot + 0.5)}" rx="24" ry="3"/>` +
    leg(3, -3) +
    leg(-15, 0) +
    leg(17, 1) +
    part('kl-tel', -7, 11, 14, 4.5, 1) +
    part('kl-white-f', -9, -13, 18, 24, 3) +
    part('kl-white-r', 5, -13, 4, 24, 2) +
    part('kl-tel', -11, -5, 24, 10, 2) +
    part('kl-lens', 12, -3.6, 2.6, 7.2, 1.2) +
    `<path class="kl-hnd" d="M${f1(x - 6)} ${f1(y - 13)}v-4h12v4"/>` +
    `<path class="kl-beam" d="M${f1(x + 13)} ${f1(y)}H${w + 6}"/>`
  );
}
