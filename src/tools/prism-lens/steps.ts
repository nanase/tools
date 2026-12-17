/**
 * 「しくみ」の枠の段。絵は viewBox 0 0 60 54 の SVG の中身で、線の class は style.css の .pl-steps .how にある:
 * gl ガラスの縁、gf ガラスの地、ry 光線、nl 法線、wk 弱い反射、mr 鏡、s0〜s5 虹の色（赤から紫）。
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

const FAN = [0, 1, 2, 3, 4, 5].map((k) => draw(`s${k}`, `M36 21L57 ${30 + k * 3.4}`, 'pl-k-out')).join('');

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
const SUM = RAYS.map(([a, b], k) => draw('ry t', `M4 ${a}L56 ${b}`, `pl-k-n${ORDER.indexOf(k)}`)).join('');

export const STEPS: Step[] = [
  {
    t: '屈折',
    p: '光はガラスや水の中では空気より遅く進むので、境目に斜めに入ると遅くなる側へ折れ曲がります。',
    svg: `<rect class="gf" x="2" y="27" width="56" height="25"/><path class="gl" d="M2 27H58"/><path class="nl" d="M30 4V50"/>${draw('ry', 'M8 5L30 27L39 50', 'pl-k-bend')}`,
    anim: 4,
  },
  {
    t: '色ごとに違う曲がり方',
    p: '屈折率は紫ほど大きく赤ほど小さいので、プリズムに通した白い光は虹のように分かれます。',
    svg: `<path class="gf gl" d="M30 6L45 34H15Z"/>${draw('ry', 'M2 34L23 21H36', 'pl-k-in')}${FAN}`,
    anim: 4,
  },
  {
    t: '面での反射',
    p: '境目では光の多くが通り抜けて一部が跳ね返り、浅い角度で当たるほどその割合が増えます。',
    svg: `<rect class="gf" x="2" y="27" width="56" height="25"/><path class="gl" d="M2 27H58"/><path class="nl" d="M30 4V50"/>${draw('ry', 'M6 7L30 27L38 50', 'pl-k-bend')}<path class="wk pl-k-grow" d="M30 27L54 7"/>`,
    anim: 4,
  },
  {
    t: '全反射',
    p: 'ガラスの中から境目に浅く当たる光はすべて跳ね返り、光ファイバーはこれで光を閉じ込めます。',
    // 光線は境目の法線から 51° で当たり、臨界角（屈折率 1.5 のガラスで 42°）を超える。跳ね返る前と後の角は等しい
    svg: `<rect class="gf" x="2" y="18" width="56" height="18"/><path class="gl" d="M2 18H58M2 36H58"/>${draw('ry', 'M2 31L8 36L30 18L52 36L58 31')}`,
    anim: 4,
  },
  {
    t: 'レンズと鏡',
    p: '凸レンズは外側を通る光ほど大きく曲げ、凹面鏡は曲がった面で反射させて光を 1 点に集めます。',
    svg: `<path class="gf gl" d="M22 6C28 16 28 38 22 48C16 38 16 16 22 6Z"/>${draw('ry', 'M2 12H22L52 27')}${draw('ry', 'M2 27H52')}${draw('ry', 'M2 42H22L52 27')}`,
    anim: 4,
  },
  {
    t: '光線を重ねて描く',
    p: '光線を何十万本も出して通った道すじを足し合わせ、多くの光線が通った所ほど明るく写します。',
    svg: `${SUM}<circle class="ry pl-k-sum" cx="52" cy="27" r="3"/>`,
    anim: 5,
  },
];
