/**
 * 音源と聞き手の立体。音源は種類が分かる形にし、生き物は単純な形にする。
 * 大きさの単位は図の上のおよそ 40 px で、足元が原点、y が奥（図の上）。画面での大きさは場所の広さによらず同じにする
 */
import { type At, type Mesh, type RGB, rgb, tone } from './mesh';
import { TAU } from './model';

const WOOD = rgb('#8a5f3c'),
  WOOD2 = rgb('#6d4a2e'),
  STONE = rgb('#8d9088'),
  STONE2 = rgb('#73766f'),
  SKIN = rgb('#e3b48c'),
  PAPER = rgb('#e9e4d4'),
  BLACK = rgb('#23262b'),
  WATER = rgb('#4f93a8'),
  FOAM = rgb('#dfe9e6'),
  LEAF = rgb('#6f9a45'),
  LEAF2 = rgb('#557f3a'),
  BRONZE = rgb('#5f7a68');

/** 音源のまわりの様子。水の音は、地面に流れや海を描ける所では小さな部品だけにする */
export interface Around {
  /** 地面に小川と水たまりを描いている */
  water: boolean;
  /** 地面に海を描いている */
  sea: boolean;
}
/** 作る形の、だいたいの高さ（ラベルと音の線の位置に使う） */
export const tallOf = (sound: string, a: Around): number => {
  if (sound === 'brook') return a.water ? 0.5 : 0.85;
  if (sound === 'waves') return a.sea ? 0.1 : 0.42;
  return TALL[sound] ?? 1.46;
};
const TALL: Record<string, number> = {
  rain: 1.45,
  leaves: 1.35,
  fire: 1.05,
  bees: 1.15,
  blackbird: 1.15,
  uguisu: 1.15,
  frogs: 0.72,
  crickets: 0.62,
  chime: 1.4,
  bell: 1.35,
};

function stump(m: Mesh, at: At, h = 0.34): void {
  m.post(at, 0, 0, 0.32, 0, h, WOOD2, 0.27, 14, rgb('#c39a68'));
  m.disc(at, 0, 0, h + 0.004, 0.17, rgb('#ab8152'), 14);
  m.disc(at, 0, 0, h + 0.008, 0.09, rgb('#c39a68'), 12);
}

/** 止まっている鳥。尾を後ろ（+x の逆）へ伸ばす */
function bird(m: Mesh, at: At, back: RGB, belly: RGB, beak: RGB, wing: RGB): void {
  m.ball(at, 0, 0, 0.27, 0.32, 0.22, 0.22, back);
  m.ball(at, 0.08, 0, 0.22, 0.25, 0.19, 0.18, belly);
  m.ball(at, 0.25, 0, 0.52, 0.17, 0.16, 0.16, back);
  m.post(at.move(0.38, 0, 0.51).tipY(Math.PI / 2), 0, 0, 0.055, 0, 0.17, beak, 0.005, 8);
  for (const s of [-1, 1]) {
    m.ball(at.move(-0.07, s * 0.185, 0.3).tipY(0.25), 0, 0, 0, 0.27, 0.06, 0.13, wing);
    m.ball(at, 0.33, s * 0.115, 0.56, 0.032, 0.032, 0.032, BLACK, 0, 8, 5);
    m.rod(at, [0.03, s * 0.08, 0.1], [0.05, s * 0.08, 0], 0.018, beak, 0.018, 5);
  }
  m.box(at.move(-0.27, 0, 0.3).tipY(0.35), -0.36, 0, -0.075, 0.075, -0.025, 0.025, wing);
}

/** 葉の付いた低い枝 */
function sprig(m: Mesh, at: At, c: RGB, n = 7, r = 0.3): void {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + 0.4;
    m.ball(
      at
        .move(r * Math.cos(a), r * Math.sin(a), 0.05)
        .turn(a)
        .tipY(-0.35),
      0,
      0,
      0,
      0.15,
      0.065,
      0.02,
      tone(c, 0.86 + 0.09 * (i % 4)),
      0,
      8,
      5,
    );
  }
}

function frog(m: Mesh, at: At, c = rgb('#6fa342')): void {
  const belly = rgb('#cfd39a'),
    d = tone(c, 0.8);
  m.ball(at, -0.02, 0, 0.2, 0.33, 0.27, 0.19, c);
  m.ball(at, 0.2, 0, 0.24, 0.2, 0.24, 0.15, c);
  m.ball(at, 0.2, 0, 0.17, 0.195, 0.225, 0.12, belly);
  for (const s of [-1, 1]) {
    m.ball(at.move(-0.16, s * 0.26, 0.13).turn(s * 0.5), 0, 0, 0, 0.24, 0.1, 0.13, d);
    m.ball(at, 0.02, s * 0.4, 0.035, 0.15, 0.06, 0.035, d, 0, 8, 5);
    m.rod(at, [0.2, s * 0.2, 0.17], [0.31, s * 0.3, 0.02], 0.05, d, 0.04, 6);
    m.ball(at, 0.34, s * 0.31, 0.03, 0.09, 0.075, 0.03, d, 0, 8, 5);
    m.ball(at, 0.22, s * 0.14, 0.39, 0.085, 0.08, 0.085, c, 0, 10, 6);
    m.ball(at, 0.272, s * 0.155, 0.405, 0.05, 0.045, 0.055, BLACK, 0, 8, 5);
  }
}

/** 羽を除いたミツバチ */
function bee(m: Mesh, at: At): void {
  const y = rgb('#e2a92e');
  for (let i = 0; i < 5; i++) {
    const x = -0.26 + i * 0.105,
      r = [0.09, 0.15, 0.175, 0.16, 0.13][i];
    m.ball(at, x, 0, 0, 0.085, r, r, i % 2 ? BLACK : y, 0, 10, 6);
  }
  m.ball(at, 0.27, 0, 0.01, 0.12, 0.125, 0.12, rgb('#4a3a26'), 0, 10, 6);
  for (const s of [-1, 1]) {
    m.rod(at, [0.35, s * 0.05, 0.07], [0.46, s * 0.12, 0.17], 0.014, BLACK, 0.014, 5);
    m.ball(at, 0.33, s * 0.085, 0.04, 0.045, 0.04, 0.055, BLACK, 0, 8, 5);
  }
}

function cricket(m: Mesh, at: At): void {
  const c = rgb('#7a5433'),
    d = rgb('#513722');
  m.ball(at, -0.08, 0, 0.17, 0.32, 0.12, 0.11, d);
  m.ball(at, -0.1, 0, 0.22, 0.3, 0.125, 0.075, c);
  m.ball(at, 0.2, 0, 0.19, 0.12, 0.13, 0.12, c);
  m.ball(at, 0.34, 0, 0.18, 0.1, 0.11, 0.11, d);
  for (const s of [-1, 1]) {
    m.rod(at, [0.02, s * 0.1, 0.16], [-0.26, s * 0.26, 0.42], 0.05, c, 0.028, 7);
    m.rod(at, [-0.26, s * 0.26, 0.42], [-0.44, s * 0.3, 0], 0.024, d, 0.016, 6);
    m.rod(at, [0.18, s * 0.1, 0.13], [0.25, s * 0.29, 0], 0.022, d, 0.016, 6);
    m.rod(at, [0.08, s * 0.1, 0.13], [0.04, s * 0.29, 0], 0.022, d, 0.016, 6);
    m.rod(at, [0.4, s * 0.05, 0.25], [0.66, s * 0.2, 0.42], 0.012, d, 0.008, 5);
    m.ball(at, 0.38, s * 0.075, 0.22, 0.035, 0.03, 0.04, BLACK, 0, 8, 5);
  }
}

/** 丸太を組んだたき火 */
function logs(m: Mesh, at: At): void {
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU;
    m.ball(at.turn(a), 0.46, 0, 0.05, 0.12, 0.14, 0.1, i % 2 ? STONE : STONE2, 0, 9, 5);
  }
  m.disc(at, 0, 0, 0.012, 0.36, rgb('#3a312b'), 16);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + 0.3;
    m.rod(
      at,
      [0.36 * Math.cos(a), 0.36 * Math.sin(a), 0.05],
      [0.05 * Math.cos(a), 0.05 * Math.sin(a), 0.32],
      0.06,
      WOOD2,
      0.05,
      8,
    );
  }
  for (const [x, y, r, , c] of FLAMES) m.ball(at, x, y, 0.2 + r * 0.5, r, r, r * 0.9, rgb(c), 1, 10, 6);
}
/** たき火の炎（位置・半径・高さ・色）。自分で光る */
const FLAMES = [
  [0, 0.06, 0.2, 0.62, '#d8662a'],
  [-0.15, 0, 0.13, 0.38, '#d8662a'],
  [0.15, -0.01, 0.13, 0.42, '#d8662a'],
  [0.01, -0.09, 0.13, 0.36, '#efa53c'],
  [0.02, -0.15, 0.07, 0.2, '#f6d987'],
] as const;

/** 枠に吊るした風鈴の管 */
function chime(m: Mesh, at: At): void {
  for (const s of [-1, 1]) {
    m.rod(at, [s * 0.4, 0, 0], [s * 0.4, 0, 1.3], 0.04, WOOD, 0.035, 8);
    m.rod(at, [s * 0.4, -0.2, 0.02], [s * 0.4, 0.2, 0.02], 0.04, WOOD2, 0.04, 6);
  }
  m.rod(at, [-0.46, 0, 1.28], [0.46, 0, 1.28], 0.042, WOOD, 0.042, 8);
  m.rod(at, [0, 0, 1.08], [0, 0, 1.28], 0.012, BLACK, 0.012, 5);
  m.post(at, 0, 0, 0.23, 1.04, 1.09, WOOD2, 0.23, 14, WOOD);
  m.rod(at, [0, 0, 0.24], [0, 0, 1.06], 0.01, BLACK, 0.01, 5);
  m.ball(at, 0, 0, 0.66, 0.075, 0.075, 0.05, WOOD, 0, 10, 5);
  m.box(at, -0.075, 0.075, -0.012, 0.012, 0.1, 0.26, WOOD);
}

/** 寺の鐘を吊るす木の枠と、鐘 */
function bellStand(m: Mesh, at: At): void {
  for (const x of [-0.48, 0.48])
    for (const y of [-0.24, 0.24]) m.rod(at, [x * 1.1, y * 1.2, 0], [x * 0.9, y * 0.7, 1.12], 0.045, WOOD2, 0.04, 8);
  for (const y of [-0.17, 0.17]) m.box(at, -0.56, 0.56, y - 0.04, y + 0.04, 1.08, 1.16, WOOD);
  m.box(at, -0.05, 0.05, -0.24, 0.24, 1.14, 1.24, WOOD);
}
/** 吊るす所を原点にした鐘 */
function bell(m: Mesh, b: At): void {
  const ring: [number, number][] = [
    [-0.82, 0.285],
    [-0.76, 0.275],
    [-0.5, 0.25],
    [-0.26, 0.225],
    [-0.14, 0.17],
    [-0.09, 0.06],
  ];
  for (let i = 0; i < ring.length - 1; i++)
    m.post(b, 0, 0, ring[i][1], ring[i][0], ring[i + 1][0], i === 0 ? tone(BRONZE, 0.8) : BRONZE, ring[i + 1][1], 18);
  m.post(b, 0, 0, 0.262, -0.56, -0.52, tone(BRONZE, 0.75), 0.258, 18);
  m.rod(b, [0, 0, -0.1], [0, 0, 0.02], 0.035, tone(BRONZE, 0.8), 0.035, 8);
  m.ball(b, 0, -0.262, -0.62, 0.06, 0.02, 0.06, tone(BRONZE, 1.25), 0, 10, 5);
}

/** 丸い台に腰かけた体。前が −y。hold なら腕を前へ出す */
function seated(m: Mesh, at: At, wear: RGB, hold: boolean): void {
  const leg = rgb('#4b5563'),
    hand = hold ? [0.12, -0.29, 0.6] : [0.13, -0.24, 0.44];
  m.post(at, 0, 0.06, 0.24, 0, 0.3, WOOD2, 0.24, 14, WOOD);
  for (const s of [-1, 1]) {
    m.rod(at, [s * 0.1, 0.02, 0.36], [s * 0.12, -0.26, 0.34], 0.085, leg, 0.075, 8);
    m.rod(at, [s * 0.12, -0.26, 0.35], [s * 0.12, -0.28, 0.05], 0.07, leg, 0.055, 8);
    m.ball(at, s * 0.12, -0.33, 0.045, 0.06, 0.1, 0.045, BLACK, 0, 8, 5);
    m.rod(at, [s * 0.22, 0.03, 0.72], [s * 0.25, -0.1, 0.54], 0.065, wear, 0.058, 8);
    m.rod(at, [s * 0.25, -0.1, 0.54], [s * hand[0], hand[1] + 0.02, hand[2]], 0.055, wear, 0.048, 8);
    m.ball(at, s * hand[0], hand[1], hand[2], 0.05, 0.05, 0.045, SKIN, 0, 8, 5);
  }
  m.ball(at, 0, 0.05, 0.56, 0.21, 0.155, 0.28, wear, 0, 14, 8);
}

/** 腰かけて本を読む人 */
function reader(m: Mesh, at0: At, hair: RGB, wear: RGB, long: boolean): void {
  const at = at0.scale(1.12);
  seated(m, at, wear, true);
  m.ball(at, 0, 0.02, 1.0, 0.185, 0.18, 0.2, SKIN, 0, 14, 8);
  m.ball(at, 0, 0.06, 1.045, 0.205, 0.19, 0.195, hair, 0, 14, 8);
  if (long) m.ball(at, 0, 0.13, 0.88, 0.19, 0.11, 0.24, hair, 0, 12, 7);
  /* 開いた本（読む人の側へ起こす） */
  const b = at.move(0, -0.33, 0.6).tipX(0.7);
  for (const s of [-1, 1]) {
    const p = b.tipY(s * 0.22);
    m.box(p, s < 0 ? -0.21 : 0, s < 0 ? 0 : 0.21, -0.14, 0.14, 0, 0.03, rgb('#a5483a'));
    m.box(p, s < 0 ? -0.19 : 0.005, s < 0 ? -0.005 : 0.19, -0.125, 0.125, 0.028, 0.045, PAPER);
  }
}

/** 小さな雨雲と雨粒、地面の水たまり */
function cloud(m: Mesh, at: At, a: Around): void {
  if (!a.water) m.disc(at, 0, 0, 0.012, 0.5, rgb('#7f98a3'), 26, 0.44);
  const c = rgb('#9aa6b2');
  for (const [x, y, z, r] of [
    [-0.27, 0, 1.13, 0.2],
    [0, 0.05, 1.22, 0.27],
    [0.27, 0, 1.13, 0.21],
    [0.03, -0.08, 1.09, 0.22],
  ])
    m.ball(at, x, y, z, r, r * 0.85, r * 0.72, c, 0.12);
}

/** 小川の音源: 流れの中の石と白い泡。水を描けない所では、竹の筒から石の鉢へ水が落ちる */
function brook(m: Mesh, at: At, a: Around): void {
  if (a.water) {
    for (const [x, y, r, k] of [
      [-0.36, 0.12, 0.2, 1],
      [0.05, 0.2, 0.25, 0.9],
      [0.4, 0.04, 0.18, 1.05],
      [-0.12, -0.16, 0.16, 0.95],
      [0.26, -0.26, 0.13, 1.1],
    ] as const)
      m.ball(at, x, y, r * 0.28, r, r * 0.82, r * 0.66, tone(STONE, k), 0, 9, 6);
    return;
  }
  m.post(at, 0, 0, 0.36, 0, 0.36, STONE2, 0.43, 18, STONE);
  m.disc(at, 0, 0, 0.364, 0.34, WATER, 20);
  m.disc(at, 0.02, 0, 0.368, 0.13, FOAM, 14);
  m.rod(at, [-0.5, 0.18, 0], [-0.5, 0.18, 0.86], 0.05, rgb('#8fa058'), 0.05, 9);
  m.rod(at, [-0.56, 0.2, 0.78], [-0.06, 0.02, 0.68], 0.05, rgb('#a3b266'), 0.046, 9);
  m.rod(at, [-0.05, 0.02, 0.67], [0.02, 0, 0.36], 0.026, FOAM, 0.034, 7);
}

/** 海を描けない所の波の音源で、丸い水面に立てる小さな波 */
function waves(m: Mesh, at: At): void {
  for (const [y, w, h] of [
    [0.2, 0.36, 0.26],
    [-0.14, 0.4, 0.2],
  ]) {
    m.ball(at, 0, y, 0, w, 0.13, h, tone(WATER, 1.1), 0, 18, 8);
    m.ball(at, 0, y - 0.07, 0, w * 0.92, 0.09, h * 0.72, FOAM, 0, 18, 8);
  }
}

/** 風にゆれる若い木の葉 */
function leaves(m: Mesh, at: At): void {
  for (const [x, y, z, r, k] of [
    [-0.22, 0.04, 0.72, 0.27, 0.9],
    [0.22, 0.05, 0.76, 0.27, 0.96],
    [0, 0.08, 1.02, 0.3, 1.1],
    [0.02, -0.16, 0.8, 0.25, 1.04],
  ] as const)
    m.ball(at, x, y, z, r, r, r * 0.9, tone(LEAF, k), 0, 9, 6);
  for (let i = 0; i < 16; i++) {
    const a = i * 2.4,
      h = 0.6 + ((i * 0.37) % 1) * 0.62,
      r = 0.36 - Math.abs(h - 0.84) * 0.42;
    m.ball(
      at
        .move(r * Math.cos(a), r * Math.sin(a), h)
        .turn(a)
        .tipY(0.7),
      0,
      0,
      0,
      0.11,
      0.06,
      0.018,
      i % 3 ? LEAF2 : rgb('#a9bf62'),
      0,
      7,
      4,
    );
  }
}

/** 音源の立体の、動かない部品を作る */
export function addSource(m: Mesh, at: At, sound: string, a: Around): void {
  const side = -0.5;
  switch (sound) {
    case 'brook':
      brook(m, at, a);
      break;
    case 'rain':
      cloud(m, at, a);
      break;
    case 'waves':
      if (!a.sea) m.post(at, 0, 0, 0.58, 0, 0.06, STONE, 0.54, 26, WATER);
      break;
    case 'leaves':
      m.rod(at, [0, 0, 0], [0, 0, 0.62], 0.055, WOOD2, 0.04, 8);
      break;
    case 'fire':
      logs(m, at);
      break;
    case 'bees':
      sprig(m, at.scale(1.1), LEAF2, 8, 0.24);
      for (const [x, y, c] of [
        [-0.2, -0.1, '#d9b9d6'],
        [0.18, -0.16, '#e4cf86'],
        [0.04, 0.16, '#d9b9d6'],
      ] as const)
        for (let i = 0; i < 5; i++)
          m.ball(
            at,
            x + 0.075 * Math.cos((i / 5) * TAU),
            y + 0.075 * Math.sin((i / 5) * TAU),
            0.16,
            0.055,
            0.055,
            0.03,
            rgb(c),
            0,
            7,
            4,
          );
      break;
    case 'blackbird':
      stump(m, at);
      bird(
        m,
        at.move(-0.02, 0, 0.34).turn(side).scale(1.12),
        rgb('#2f333b'),
        rgb('#3a3f48'),
        rgb('#dd9a2f'),
        rgb('#22252b'),
      );
      break;
    case 'uguisu':
      stump(m, at);
      sprig(m, at.move(-0.2, 0.2, 0.02), rgb('#86a552'), 5, 0.24);
      bird(m, at.move(0, 0, 0.34).turn(Math.PI + 0.5), rgb('#7d8a47'), rgb('#c9c8a2'), rgb('#6d5a42'), rgb('#69763a'));
      break;
    case 'frogs':
      m.disc(at, 0, 0, 0.02, 0.52, rgb('#5d8a4a'), 26);
      m.tri(at, [0, 0, 0.024], [-0.53, 0.1, 0.024], [-0.53, -0.1, 0.024], rgb('#466c3d'));
      frog(m, at.move(0, 0, 0.02).turn(side).scale(1.1));
      break;
    case 'crickets':
      sprig(m, at, rgb('#8f9d4d'), 8, 0.38);
      cricket(m, at.move(-0.04, 0, 0.03).turn(side).scale(1.15));
      break;
    case 'chime':
      chime(m, at);
      break;
    case 'bell':
      bellStand(m, at);
      break;
    case 'voice-ja-f':
      reader(m, at, rgb('#4a342a'), rgb('#b8604f'), true);
      break;
    case 'voice-ja-m':
      reader(m, at, rgb('#2c2a2b'), rgb('#4c7488'), false);
      break;
    default:
      reader(m, at, rgb('#a87c48'), rgb('#6f8250'), false);
  }
}

/** 動く部品の、その時間の置き方。形の原点を (x, y, z) に置き、turn だけ回し、上へ行くほど lean の割合で横へ傾け、上下に stretch 倍する */
export interface Pose {
  x: number;
  y: number;
  z: number;
  scale: number;
  turn: number;
  lean: number;
  stretch: number;
}
/** 動く部品。形は 1 度だけ作り、置き方だけを時間 t [s] で変える */
export interface Part {
  key: string;
  make: (m: Mesh, at: At) => void;
  pose: (t: number) => Partial<Pose>;
}
const wing = (m: Mesh, at: At): void => {
  m.ball(at.tipY(-0.35), 0.2, 0, 0, 0.21, 0.1, 0.012, rgb('#d9e6ea'), 0.15, 10, 4);
};
/** ミツバチ 1 匹。体と 2 枚の羽 */
const beeAt = (x: number, y: number, z: number, bob: number, turn: number, scale: number, flap: number): Part[] => {
  const up = (t: number): number => z + bob * 0.05 * Math.sin(t * 3),
    c = Math.cos(turn) * scale,
    s = Math.sin(turn) * scale;
  return [
    { key: 'bee', make: bee, pose: (t) => ({ x, y, z: up(t), turn, scale }) },
    ...[-1, 1].map(
      (q): Part => ({
        key: 'wing',
        make: wing,
        pose: (t) => ({
          x: x + 0.02 * c - q * 0.06 * s,
          y: y + 0.02 * s + q * 0.06 * c,
          z: up(t) + 0.13 * scale,
          turn: turn + q * (1.15 + flap * 0.25 * Math.sin(t * 40)),
          scale,
        }),
      }),
    ),
  ];
};
const PARTS: Record<string, readonly Part[]> = {
  fire: FLAMES.map(([x, y, r, h, c], k) => ({
    key: `flame${k}`,
    make: (m, at) => m.post(at, 0, 0, r * 0.96, 0, h, rgb(c), 0.004, 10, rgb(c), 1),
    pose: (t) => ({
      x,
      y,
      z: 0.2 + r * 0.72,
      lean: 0.05 * Math.sin(t * 7 + k),
      stretch: 1 + 0.12 * Math.sin(t * 9 + k * 2.1),
    }),
  })),
  /* 管は向かい合う 2 本ずつ、吊るす所を中心に振れる */
  chime: [0, 1, 2].map((k) => ({
    key: `pipe${k}`,
    make: (m, at) => {
      for (const i of [k, k + 3]) {
        const a = (i / 6) * TAU + 0.26,
          x = 0.18 * Math.cos(a),
          y = 0.18 * Math.sin(a);
        m.rod(at, [x, y, 0.055 * i - 0.66], [x, y, 0], 0.034, rgb('#b8bfc2'), 0.034, 8);
      }
    },
    pose: (t) => ({ z: 1.02, lean: -0.055 * Math.sin(t * 3 + k) }),
  })),
  bell: [{ key: 'bell', make: bell, pose: (t) => ({ z: 1.12, lean: 0.03 * Math.sin(t * 2.2) }) }],
  /* 雨粒は 3 粒ずつ落とす */
  rain: [0, 1, 2].map((k) => ({
    key: `drops${k}`,
    make: (m, at) => {
      for (const i of [k, k + 3, k + 6]) {
        const x = -0.3 + (i % 5) * 0.15 + (i > 4 ? 0.07 : 0),
          y = i > 4 ? -0.12 : 0.1;
        m.rod(at, [x, y, 0], [x + 0.02, y, 0.14], 0.014, rgb('#6f9fc0'), 0.01, 5);
      }
    },
    pose: (t) => ({ z: 0.12 + ((((k * 0.37 - t * 1.3) % 1) + 1) % 1) * 0.72 }),
  })),
  waves: [{ key: 'ripple', make: waves, pose: (t) => ({ z: 0.05, stretch: 1 + 0.06 * Math.sin(t * 2) }) }],
  leaves: [{ key: 'leaves', make: leaves, pose: (t) => ({ lean: 0.04 * Math.sin(t * 1.7) }) }],
  bees: [
    ...beeAt(0, 0, 0.78, 1, -0.5, 1.12, 1),
    ...beeAt(-0.42, 0.22, 0.52, -1, 2.6, 0.6, -1),
    ...beeAt(0.42, 0.26, 0.98, 1, 0.5, 0.55, 1),
  ],
};
/** 音源の立体の、動く部品 */
export const partsOf = (sound: string, a: Around): readonly Part[] =>
  sound === 'waves' && a.sea ? [] : (PARTS[sound] ?? []);

/** 斜め上から見た聞き手の高さ（音源と同じ単位） */
export const LISTENER_H = 1.32;

/** 聞き手: 腰かけた人。鼻の向きが前（+y）で、左の耳は青、右の耳は黄 */
export function addListener(m: Mesh, at: At, le: RGB, ri: RGB): void {
  const hair = rgb('#50423a'),
    h = 1.0,
    r = 0.25;
  seated(m, at.turn(Math.PI), rgb('#5f6c80'), false);
  m.ball(at, 0, 0.02, h, r, r * 1.03, r, SKIN, 0, 18, 10);
  m.ball(at, 0, -0.05, h + 0.035, r * 1.05, r, r * 0.98, hair, 0, 18, 10);
  m.post(at.move(0, r, h - 0.01).tipX(-Math.PI / 2), 0, 0, r * 0.3, 0, r * 0.62, SKIN, 0.02, 10);
  for (const [s, c] of [
    [-1, le],
    [1, ri],
  ] as const)
    m.ball(at, s * r * 1.12, 0.02, h, r * 0.27, r * 0.45, r * 0.5, c, 0.25, 12, 8);
}

/** 水の上の聞き手と音源を乗せる平らな石の高さ */
export const ROCK_H = 0.14;
/** 平らな石 */
export function addRock(m: Mesh, at0: At): void {
  const at = at0.turn(0.3);
  m.post(at, 0, 0, 0.72, 0, ROCK_H * 0.55, STONE2, 0.7, 9);
  m.post(at, 0, 0, 0.7, ROCK_H * 0.55, ROCK_H, tone(STONE, 0.92), 0.58, 9, tone(STONE, 1.05));
}
