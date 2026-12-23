/** 山あいの昼。のり面と谷 → トンネル → 赤い鉄橋 → 茶畑 → 田んぼ → 集落を 1 周する */
import { roadLevels } from '../textures';
import {
  chevron,
  concrete,
  crossbeam,
  firetower,
  gable,
  guardrail,
  houseSide,
  lattice,
  PX,
  pole,
  portal,
  railing,
  shrub,
  tiles,
  tree,
  truss,
  tube,
  tunnelWall,
  vending,
  wire,
} from './art';
import { type Course, dice, field, PUFF, type Section, startsOf } from './course';
import { type Mesh, TURN } from './mesh';
import { mul, Pix, type RGB } from './paint';

const GRASS = 0,
  PADDY = 1,
  TEA = 2,
  CANOPY = 3,
  RIVER = 4;
const P = {
  pine: 0,
  round: 1,
  rail: 2,
  pole: 3,
  wire: 4,
  lattice: 5,
  truss: 6,
  beam: 7,
  portal: 8,
  tw: 9,
  conc: 10,
  gA: 11,
  sA: 12,
  gB: 13,
  sB: 14,
  roof: 15,
  roofB: 16,
  chev: 17,
  tower: 18,
  vend: 19,
  bush: 20,
  lamp: 21,
  parapet: 22,
  slope: 23,
  fan: 24,
  stone: 25,
} as const;
const RED: RGB = [206, 66, 48];

const SECTIONS: readonly Section[] = [
  { len: 480, road: 0, l: [CANOPY, 9, 6.6], r: [GRASS, 0, 0] },
  { len: 300, road: 1, dim: 0.62, l: [GRASS, 0, 0], r: [GRASS, 0, 0] },
  { len: 260, road: 1, l: [RIVER, 9, 5.5], r: [RIVER, 9, 5.5] },
  { len: 480, road: 0, l: [TEA, 0, 0], r: [TEA, 0, 0] },
  { len: 540, road: 0, l: [PADDY, 0, 0], r: [PADDY, 0, 0] },
  { len: 460, road: 0, l: [GRASS, 0, 0], r: [GRASS, 0, 0] },
];

const TAU = Math.PI * 2;

/** 茶畑の霜よけの扇風機（幅 2.4 m・高さ 7 m） */
function fan() {
  const p = new Pix(PX, 111, 4);
  p.rect(60, 20, 8, 108, (x) => mul([206, 210, 210], x < 63 ? 1.05 : 0.74)).rect(56, 14, 22, 10, [226, 230, 230]);
  p.poly(
    [
      [60, 18],
      [30, 4],
      [26, 9],
      [58, 22],
    ],
    [236, 240, 240],
  )
    .poly(
      [
        [60, 18],
        [94, 34],
        [98, 28],
        [64, 14],
      ],
      [196, 202, 204],
    )
    .oval(60, 18, 4, 4, [120, 126, 128]);
  return p.levels();
}

/** 瓦屋根の家。妻が手前を向く */
function house(
  m: Mesh,
  x: number,
  dir: number,
  z: number,
  w: number,
  dep: number,
  tall: number,
  g: number,
  s: number,
  roof: number,
): void {
  const cx = x + (dir * w) / 2;
  for (let q = z; q < z + dep - 0.1; q += dep / 2) {
    const e = q + dep / 2;
    m.quad([x, 0, q], [x, 0, e], [x, tall * 0.6, q], [x, tall * 0.6, e], s, [0, 0, 1, 1], 0.92);
    m.quad(
      [x - dir * 0.6, tall * 0.55, q],
      [x - dir * 0.6, tall * 0.55, e],
      [cx, tall * 0.97, q],
      [cx, tall * 0.97, e],
      roof,
      [0, 0, dep / 6, 1],
      1,
    );
  }
  m.board(cx, z, w * 1.13, tall, g);
}

/** トンネルの口と、口の周りの山の斜面。back なら出口側 */
function mouth(m: Mesh, t: Mesh, z: number, r: (a?: number, b?: number) => number): void {
  m.board(0, z, 24, 12, P.portal);
  const hill = (x: number) => 26 * Math.exp(-(((Math.abs(x) - 6) / 34) ** 2));
  for (let x = 12; x < 84; x += 8)
    for (const s of [-1, 1]) {
      const a = Math.min(s * x, s * (x + 8)),
        b = a + 8;
      m.quad(
        [a, -2, z + 1],
        [b, -2, z + 1],
        [a, hill(a), z + 1.5],
        [b, hill(b), z + 1.5],
        P.slope,
        [a / 10, 0, b / 10, 2],
        0.8,
      );
    }
  m.quad(
    [-12, 11.8, z + 1],
    [12, 11.8, z + 1],
    [-12, hill(12), z + 1.5],
    [12, hill(12), z + 1.5],
    P.slope,
    [0, 0, 2.4, 1.3],
    0.8,
  );
  for (let y = 27; y > -1; y -= 3)
    for (let x = -74; x < 74; x += 5) {
      const X = x + r(-2, 2),
        h = hill(X);
      if (h < y - 1.5 || (Math.abs(X) < 14 && y < 12.6)) continue;
      t.board(X, z + 1 - (27 - y) * 0.02, 5.4, r(6.4, 8.4), r() < 0.72 ? P.pine : P.round, y - 1.4, undefined, 0.94);
    }
}

function build(m: Mesh, t: Mesh): void {
  const [slope, tunnel, bridge, tea, paddy, town] = startsOf(HILLS),
    r = dice(5),
    end = town + SECTIONS[5].len;
  /* 電柱と電線（田んぼから集落まで） */
  for (let z = paddy; z <= end - 40; z += 30) {
    m.board(6.6, z, 3, 9, P.pole);
    if (z + 30 <= end - 40)
      for (const [x, y] of [
        [5.75, 6.7],
        [6.35, 6.7],
        [7.45, 6.7],
        [5.75, 5.7],
        [7.45, 5.7],
      ])
        m.wall(x, z, z + 30, y, y + 1.6, P.wire, 30);
  }
  /* 田んぼ: 離れた家と屋敷の木 */
  for (let z = paddy + 50; z < town - 40; z += 95) {
    const s = r() < 0.5 ? -1 : 1,
      x = s * r(24, 34);
    house(m, x, s, z, 11, 13, 7.6, z % 2 ? P.gA : P.gB, z % 2 ? P.sA : P.sB, P.roof);
    for (let k = 0; k < 3; k++) t.board(x + s * r(11, 20), z + r(-6, 14), 6, r(6, 9), r() < 0.4 ? P.pine : P.round);
    t.board(-s * r(18, 40), z + r(0, 60), 6.5, r(6, 8), P.round);
  }
  for (let z = paddy + 14; z < town; z += 26) m.board(-6.4 - r(0, 0.8), z, 1.8, 1.1, P.bush);
  /* 集落 */
  for (let z = town + 10, i = 0; z < end - 34; z += 23, i++) {
    house(
      m,
      9.6 + r(0, 1.5),
      1,
      z,
      9.5,
      13,
      r(7, 8.6),
      i % 2 ? P.gB : P.gA,
      i % 2 ? P.sB : P.sA,
      i % 3 ? P.roof : P.roofB,
    );
    if (i % 4 !== 2)
      house(
        m,
        -9.4 - r(0, 2),
        -1,
        z + 8,
        9,
        12,
        r(6.6, 8),
        i % 2 ? P.gA : P.gB,
        i % 2 ? P.sA : P.sB,
        i % 3 === 1 ? P.roofB : P.roof,
      );
    else t.board(-12, z + 6, 7, 8, P.round);

    t.board(8.2, z + 17, 4.4, r(4, 5.4), i % 3 ? P.round : P.pine);
    if (r() < 0.6) t.board(r(24, 32), z, 7, r(8, 11), P.pine);
  }
  m.wall(-7.4, town + 6, end - 30, 0, 0.9, P.stone, 4);
  m.board(-6.4, town + 118, 4.4, 13, P.tower);
  m.board(7.4, town + 74, 2.5, 2.4, P.vend);
  /* のり面と谷 */
  m.wall(-5.5, slope, tunnel, 0, 0.95, P.rail, 4);
  m.wall(7.6, slope + 10, tunnel - 4, 0, 8, P.lattice, 5, { tall: 5, lean: 3 });
  for (let z = slope + 12; z < tunnel; z += 6) {
    t.board(r(11.4, 15), z, 5, r(7, 10), r() < 0.85 ? P.pine : P.round, 7.4);
    if (r() < 0.8) t.board(-r(9, 34), z, 7, r(11, 16), r() < 0.8 ? P.pine : P.round, -9);
  }
  for (let z = slope + 50; z < tunnel - 30; z += 36) m.board(5.5, z, 1, 1.6, P.chev + TURN);
  /* トンネル。出口の先は鉄橋 */
  mouth(m, t, tunnel, r);
  for (let z = tunnel; z < bridge; z += 10)
    for (const s of [-1, 1]) {
      const pts = [
        [6, 0],
        [6, 3.4],
        [4.2, 5.2],
        [2.4, tube(2.4)],
        [0, tube(0)],
      ];
      for (let k = 0; k < 4; k++)
        m.wall(pts[k][0] * s, z, z + 10, pts[k][1], pts[k + 1][1], k ? P.conc : P.tw, 5, {
          lean: (pts[k + 1][0] - pts[k][0]) * s,
          shade: k ? 0.36 : 0.45,
          v: [0, 1],
        });
      m.wall(4.5 * s, z + 3, z + 5.4, 4.6, 5, P.lamp, 5, { lean: -0.35 * s, shade: 2, v: [0, 1] });
    }
  /* 出口の両脇をふさぐ短い壁 */
  for (const s of [-1, 1]) m.board(5.75 * s, bridge, 1.5, 3.6, P.conc);
  /* 赤い鉄橋 */
  for (const s of [-1, 1]) {
    m.wall(5.3 * s, bridge + 10, tea - 10, -0.95, 6.5, P.truss, 10);
    m.wall(5.2 * s, bridge, tea, 0, 1.1, P.parapet, 4);
  }
  for (let z = bridge + 10; z <= tea - 10; z += 20) m.board(0, z, 10.6, 1.7, P.beam, 5);
  /* 茶畑 */
  for (let z = tea + 20; z < paddy - 10; z += 40) {
    m.board(-9.4, z, 2.6, 7, P.fan);
    m.board(16, z + 18, 2.6, 7, P.fan);
    if (r() < 0.7) t.board(r(26, 48), z, 7, r(7, 10), r() < 0.5 ? P.pine : P.round);
    if (r() < 0.7) t.board(-r(26, 48), z, 7, r(7, 10), r() < 0.5 ? P.pine : P.round);
    t.board(6.9, z + 6, 4, r(3.6, 4.8), P.round);
  }
  house(m, 14, 1, tea + 150, 10, 13, 7.6, P.gA, P.sA, P.roof);
}

const LOOK = `${PUFF}
vec3 air(float a){ return vec3(.70,.83,.90); }
vec3 sky(float a,float e,vec3 d){
  float y=max(e,0.);
  vec3 c=mix(vec3(.72,.86,.94),vec3(.42,.68,.90),smoothstep(0.,.22,y)); c=mix(c,vec3(.17,.42,.76),smoothstep(.18,.62,y));
  /* 奥の入道雲と、手前の綿雲 */
  vec2 p=puff(a*.9+.1,e,.13,1.0,.15,3.,.85,1.3);
  if(p.x>0.) c=mix(vec3(.60,.71,.84),vec3(.89,.92,.94),smoothstep(.1,.75,p.y));
  p=puff(a+.2,e,.40,.7,.035,47.,.7,3.);
  if(p.x>0.) c=mix(vec3(.66,.76,.88),vec3(.88,.92,.95),smoothstep(.2,.75,p.y));
  /* 山なみ 3 列。近いほど濃く、稜線に木の凹凸 */
  float h3=.085+.105*ridge(a*.62,1.), h2=.045+.09*ridge(a*1.1,4.), h1=.012+.07*ridge(a*1.7,8.)+.004*abs(sin(a*190.));
  if(e<h3) c=mix(vec3(.45,.62,.74),vec3(.62,.77,.86),1.-e/h3);
  if(e<h2) c=mix(vec3(.30,.50,.53),vec3(.52,.69,.72),1.-e/h2)*(.96+.06*step(.2,sin(a*31.+e*160.)));
  if(e<h1) c=mix(vec3(.19,.38,.30),vec3(.33,.52,.42),1.-e/h1)*(.94+.1*step(.1,sin(a*140.)*sin(e*420.+a*60.)));
  return c;
}
vec3 bank(float x,float y){ return mix(vec3(.36,.50,.26),vec3(.30,.33,.24),clamp(y/7.,0.,1.))*(.94+.06*step(.5,fract(y*.4+.12*sin(x*.5)))); }
vec3 lit(vec3 c,vec3 p,int kind,float A){
  float l=max(c.r,max(c.g,c.b));
  if(kind==5) return c;
  if(kind==2 && l>.60 && c.b>c.r+.05) return mix(c,vec3(.72,.86,.94),.25);
  return c;
}`;

export const HILLS: Course = {
  sections: SECTIONS,
  reach: 420,
  haze: [520, 0.55],
  roads: [
    () => roadLevels(),
    () =>
      roadLevels((_x, y, n) => (y % 5 < 0.12 ? [136 + n, 134 + n, 127 + n, 255] : [156 + n, 154 + n, 146 + n, 255])),
  ],
  fields: [
    () => field(3, 14, (_x, y) => (y < 64 ? [112, 158, 72] : [92, 140, 64])),
    /* 田んぼ: 水に苗が並び、20 m ごとにあぜ */
    () =>
      field(121, 8, (x, y) =>
        y < 9
          ? [118, 150, 74]
          : y < 11
            ? [104, 92, 64]
            : x % 8 < 4 && y % 4 < 3
              ? mul([96, 164, 66], 0.94 + 0.1 * (y % 2))
              : [138, 172, 182],
      ),
    /* 茶畑: 道に沿うかまぼこ形のうね */
    () =>
      field(122, 10, (x, y) => {
        const u = (x % 16) / 16;
        return y < 3 || u > 0.86 ? [104, 88, 62] : mul([84, 146, 58], 0.62 + 0.56 * Math.sin((u / 0.86) * Math.PI));
      }),
    () =>
      field(123, 16, (x, y) => {
        const a = (x / PX) * TAU,
          b = (y / PX) * TAU;
        return mul(
          [58, 108, 58],
          0.86 + 0.22 * Math.sin(a * 7 + 2 * Math.sin(b * 3)) * Math.sin(b * 8 + Math.sin(a * 4)),
        );
      }),
    () =>
      field(124, 14, (x, y) => {
        const a = (x / PX) * TAU,
          b = (y / PX) * TAU,
          s = Math.sin(b * 9 + 1.6 * Math.sin(a * 2)) + 0.7 * Math.sin(b * 5 + 2 * Math.sin(a * 3 + 1));
        return s > 1.15 ? [214, 236, 240] : mul([66, 138, 156], 0.94 + 0.14 * s);
      }),
  ],
  props: [
    () => tree(0),
    () => tree(1),
    () => guardrail(),
    () => pole(),
    () => wire(),
    () => lattice(),
    () => truss(RED),
    () => crossbeam(RED),
    () => portal([172, 168, 156]),
    () => tunnelWall([222, 222, 212], [92, 132, 116]),
    () => concrete(),
    () => gable([238, 234, 222], [72, 80, 92], 101, 0.6, [84, 96, 104]),
    () => houseSide([238, 234, 222], 102, [84, 96, 104]),
    () => gable([150, 112, 80], [84, 90, 100], 103, 0.6, [214, 206, 180]),
    () => houseSide([150, 112, 80], 104, [214, 206, 180]),
    () => tiles([92, 100, 114], 105),
    () => tiles([138, 84, 66], 106),
    () => chevron(),
    () => firetower(),
    () => vending(),
    () => shrub([96, 146, 66], [244, 206, 84], 107),
    () => field(108, 0, () => [255, 226, 164]),
    () => railing(RED),
    () =>
      field(109, 26, (x, y) =>
        mul([54, 104, 54], 0.86 + 0.16 * Math.sin((x / PX) * TAU * 5) * Math.sin((y / PX) * TAU * 6)),
      ),
    () => fan(),
    () =>
      field(110, 14, (x, y) => {
        const row = Math.floor(y / 32),
          u = (x + (row % 2) * 16) % 128,
          k = Math.floor(u / 32);
        return u % 32 < 2 || y % 32 < 3
          ? [96, 94, 86]
          : mul([156, 152, 142], (y % 32 < 7 ? 0.98 : 0.86) + 0.05 * ((row * 7 + k * 5) % 4));
      }),
  ],
  build,
  look: LOOK,
};
