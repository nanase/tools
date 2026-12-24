/**
 * 器具の部品の位置と電線の道（mm、原点は管の中心）。
 * 逆富士形・20 形 1 灯の器具の寸法で、出どころは SOURCES.md にある
 */
import { Path, rope, type XY } from './pen';

/** 器具の左右の端・天井の面・反射板の底・ピンの位置 */
export const EDGE = 313,
  CEILING = -81,
  BASE = -26,
  PIN = 6.35;
/** 端子台・引きひものスイッチ・安定器の左上と大きさ */
export const TERMINAL = { x: -90, y: -79.4, w: 28, h: 17 },
  SWITCH = { x: -168, y: -63, w: 30, h: 21 },
  BALLAST = { x: 34, y: -79.4, w: 104, h: 30 };
/** 点灯管の口金とガラスの境目 */
export const STARTER = { x: 182, y: -38 };
/** 引きひもの出口 */
export const CORD = { x: -152, y: BASE + 4 };

const T = TERMINAL.x,
  B = BALLAST.x + BALLAST.w - 10;
/** 電源から左のソケットまで */
const feed = rope(
    [
      [2, -300],
      [2, -72],
      [-62, -72],
    ],
    9,
  ),
  toLeft = rope([
    [T, -73],
    [-303, -73],
    [-303, PIN],
    [-296, PIN],
  ]),
  /** 電源からスイッチと安定器を通り、右のソケットまで */
  back = rope(
    [
      [-2, -300],
      [-2, -66.5],
      [-62, -66.5],
    ],
    9,
  ),
  toSwitch = rope([
    [T, -66.5],
    [-112, -66.5],
    [-112, -57],
    [-138, -57],
  ]),
  toBallast = rope([
    [-138, -48.5],
    [-120, -48.5],
    [-120, -41],
    [148, -41],
    [148, -59],
    [B, -59],
  ]),
  toRight = rope([
    [B, -70],
    [303, -70],
    [303, PIN],
    [296, PIN],
  ]),
  /** 点灯管から、左右の電極の残りの端子まで */
  starterLeft = rope(
    [
      [-296, -PIN],
      [-297.5, -PIN],
      [-297.5, -33],
      [158, -33],
      [158, -51],
      [172, -51],
    ],
    4,
  ),
  starterRight = rope(
    [
      [188, -61],
      [202, -61],
      [202, -52],
      [297.5, -52],
      [297.5, -PIN],
      [296, -PIN],
    ],
    4,
  );

/** ピンから電極を通って、もう一方のピンまで。side は -1 で左、1 で右 */
const electrode = (side: -1 | 1): Path =>
  new Path(
    [
      [296, PIN],
      [272, 3.6],
      [259, 3.6],
      [246, 4.6],
      [246, -4.6],
      [259, -3.6],
      [272, -3.6],
      [296, -PIN],
    ].map(([x, y]): XY => [x * side, y]),
  );
/** 点灯の後に電流が通る所。左の電極から管の中の放電を通って右の電極まで */
const arc = new Path([
  [-296, PIN],
  [-272, 3.6],
  [-259, 3.6],
  [-246, 0],
  [0, 0],
  [246, 0],
  [259, 3.6],
  [272, 3.6],
  [296, PIN],
]);
const join = (...p: Path[]): Path => new Path(p.flatMap((q) => q.p));
const turned = (p: Path): Path => new Path(p.p.toReversed());

/** 電線の色。N は白い線、L は黒い線（ケーブルの中だけ） */
export const WIRES: readonly { path: Path; dark?: boolean }[] = [
  {
    path: rope([
      [-34, -72],
      [-62, -72],
    ]),
  },
  {
    path: rope([
      [-34, -66.5],
      [-62, -66.5],
    ]),
    dark: true,
  },
  ...[toLeft, toSwitch, toBallast, toRight, starterLeft, starterRight].map((path) => ({ path })),
];
/** 天井から来る電源のケーブル */
export const CABLE = rope(
  [
    [0, -300],
    [0, -69.3],
    [-34, -69.3],
  ],
  9,
);

const supply = join(turned(toBallast), turned(toSwitch), turned(back));
/** 電流の道。点灯の前は点灯管を通る輪、点灯の後は管の中の放電でつながる */
export const VIA_STARTER: readonly Path[] = [
    join(feed, toLeft, electrode(-1), starterLeft),
    join(starterRight, turned(electrode(1)), turned(toRight)),
    supply,
  ],
  VIA_TUBE: readonly Path[] = [join(feed, toLeft, arc, turned(toRight)), supply];
