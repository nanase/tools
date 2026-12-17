/**
 * 「しくみ」の枠の段。絵は viewBox 0 0 60 54 の SVG の中身で、線の class は style.css の .pl-steps .how にある:
 * gl ガラスの縁、gf ガラスの地、ry 光線、nl 法線、wk 弱い反射、pl-mr・pl-mh 鏡の面と裏の斜線、s0〜s5 虹の色（赤から紫）、pl-wo・pl-wi 白い光の縁と芯、pl-ah 矢じり。
 * 押すと動く部品には pl-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
export interface Step {
  t: string;
  p: string;
  svg: string;
  /** 押すと動く図の 1 周の秒数 */
  anim?: number;
}

/** 光源の側から順に引かれる光線（長さを 1 にして破線で隠す）。k は引く時間を決める class */
const draw = (c: string, d: string, k = '') =>
  `<path class="${c} pl-k-draw${k ? ` ${k}` : ''}" pathLength="1" d="${d}"/>`;

const r2 = (v: number) => Math.round(v * 100) / 100;

/** 光の進む向きの矢じり。先を (x, y) に置き、deg（画面の向き、右が 0°・下が 90°）へ向ける。k は光線を引き終えたときに出す時間の class */
const tip = (c: string, x: number, y: number, deg: number, k = '', a = 2.8, w = 35) => {
  const end = (s: number) => {
    const r = ((deg + s * w) * Math.PI) / 180;
    return `${r2(x - a * Math.cos(r))} ${r2(y - a * Math.sin(r))}`;
  };
  return `<path class="${c} pl-ah pl-k-tip${k ? ` ${k}` : ''}" d="M${end(-1)}L${x} ${y}L${end(1)}"/>`;
};

/** 白い光は、明るい地でも暗い地でも見えるよう、明るい灰色の芯に暗い縁を付けて 2 本重ねで描く */
const white = (d: string, ah: [number, number, number]) =>
  draw('pl-wo', d, 'pl-k-in') +
  draw('pl-wi', d, 'pl-k-in') +
  tip('pl-wo', ...ah, 'pl-k-t30', 4, 30) +
  tip('pl-wi', ...ah, 'pl-k-t30', 4, 30);

/**
 * プリズムの色の光。左の面の (21.43, 22) で 6 色にわずかに分かれ（中では向きが 17° ほど開く）、
 * 右の面の上を 1 ずつずれて出て、出たあとは 7° ずつ開く。赤ほど曲がりが小さく、紫ほど大きい
 */
const FAN = [0, 1, 2, 3, 4, 5]
  .map((k) => {
    const y = 19.6 + k;
    const x = r2(30 + ((y - 6) * 15) / 28);
    const deg = 5 + 7 * k;
    const ey = r2(y + (57 - x) * Math.tan((deg * Math.PI) / 180));
    return draw(`s${k}`, `M21.43 22L${x} ${r2(y)}L57 ${ey}`, 'pl-k-out') + tip(`s${k}`, 57, ey, deg, '', 2.2, 32);
  })
  .join('');

/** 重ねて描く光線の左端と右端の y。引く順は並びと変えて、ばらばらの位置から出る様子にする（丸を通るのは 2〜4 本め） */
const RAYS = [
  [10, 18],
  [16, 20],
  [22, 24],
  [28, 27],
  [34, 30],
  [40, 33],
  [46, 37],
];
const ORDER = [3, 0, 5, 4, 1, 6, 2];
/** 矢じりは光線の中ほど（x = 30）に置き、丸のある右へ向ける */
const SUM = RAYS.map(([a, b], k) => {
  const n = ORDER.indexOf(k);
  const deg = (Math.atan2(b - a, 52) * 180) / Math.PI;
  return (
    draw('ry t', `M4 ${a}L56 ${b}`, `pl-k-n${n}`) + tip('ry t', 30, r2(a + ((b - a) * 26) / 52), deg, `pl-k-t${n}`, 2.2)
  );
}).join('');

/** 凹面鏡（中心 (16, 40.5)・半径 40）の裏の斜線 */
const HATCH = [-9, -4.5, 0, 4.5, 9]
  .map((h) => {
    const x = r2(16 + Math.sqrt(1600 - h * h));
    return `M${x} ${40.5 + h}l2.2 -1.8`;
  })
  .join('');

export const STEPS: Step[] = [
  {
    t: '屈折',
    p: '光はガラスや水の中では空気より遅く進むので、境目に斜めに入ると法線に近づく向きへ折れ曲がります。',
    // 45° で入り、屈折率 1.5 のガラスの中では法線から 28° へ折れる
    svg: `<rect class="gf" x="2" y="27" width="56" height="25"/><path class="gl" d="M2 27H58"/><path class="nl" d="M30 4V50"/>${draw('ry', 'M8 5L30 27L42.3 50', 'pl-k-bend')}${tip('ry', 36.15, 38.5, 61.86)}`,
    anim: 4,
  },
  {
    t: '色ごとに違う曲がり方',
    p: '屈折率は紫ほど大きく赤ほど小さいので、プリズムに通した白い光は虹のように分かれます。',
    svg: `<path class="gf gl" d="M30 6L45 34H15Z"/>${white('M2 30.5L21.43 22', [11.72, 26.25, -23.63])}${FAN}`,
    anim: 4,
  },
  {
    t: '面での反射',
    p: '境目では光の多くが通り抜けて一部が跳ね返り、浅い角度で当たるほど跳ね返る割合が増えます。',
    // 50° で入り、屈折率 1.5 のガラスの中では法線から 31° へ折れる。跳ね返る光は入る光と同じ角
    svg: `<rect class="gf" x="2" y="27" width="56" height="25"/><path class="gl" d="M2 27H58"/><path class="nl" d="M30 4V50"/>${draw('ry', 'M6 7L30 27L43.7 50', 'pl-k-bend')}${tip('ry', 36.85, 38.5, 59.22)}<path class="wk pl-k-grow" d="M30 27L54 7"/>${tip('wk', 42, 17, -39.81, '', 2.2)}`,
    anim: 4,
  },
  {
    t: '全反射',
    p: 'ガラスの中から境目に浅く当たる光はすべて跳ね返り、光ファイバーはこれで光を閉じ込めます。',
    // 光線は境目の法線から 51° で当たり、臨界角（屈折率 1.5 のガラスで 42°）を超える。跳ね返る前と後の角は等しい
    svg: `<rect class="gf" x="2" y="18" width="56" height="18"/><path class="gl" d="M2 18H58M2 36H58"/>${draw('ry', 'M2 31L8 36L30 18L52 36L58 31')}${tip('ry', 41, 27, 39.29)}`,
    anim: 4,
  },
  {
    t: 'レンズと鏡',
    p: '凸レンズは外側を通る光ほど大きく曲げ、凹面鏡は曲がった面で反射させて光を 1 点に集めます。',
    // 上は凸レンズ、下は凹面鏡（中心 (16, 40.5)・半径 40。平行な光は鏡の面から 20 ほど左の点に集まる）
    svg: `<path class="gf gl" d="M18 2C22 8 22 18 18 24C14 18 14 8 18 2Z"/>${draw('ry', 'M2 7H18L46 13')}${draw('ry', 'M2 13H46')}${draw('ry', 'M2 19H18L46 13')}${tip('ry', 10, 7, 0)}${tip('ry', 10, 13, 0)}${tip('ry', 10, 19, 0)}${draw('ry', 'M2 33.5H55.38L36.31 40.5')}${draw('ry', 'M2 40.5H56')}${draw('ry', 'M2 47.5H55.38L36.31 40.5')}<path class="pl-mh" d="${HATCH}"/><path class="pl-mr" d="M54.46 29.5A40 40 0 0 1 54.46 51.5"/>${tip('ry', 45.85, 37, 159.85)}${tip('ry', 10, 40.5, 0)}${tip('ry', 45.85, 44, -159.85)}`,
    anim: 4,
  },
  {
    t: '光線を重ねて描く',
    p: '光線を何十万本も出して通った道すじを足し合わせ、多くの光線が通った所ほど明るく写します。',
    svg: `${SUM}<circle class="ry pl-k-sum" cx="52" cy="27" r="3"/>`,
    anim: 5,
  },
];
