/** 海沿いの夕方。ヤシの並木 → 岩場の崖 → 海を渡る橋 → 海辺の町 → 灯台の岬を 1 周する */
import { roadLevels } from '../textures';
import {
  billboard,
  chevron,
  gable,
  guardrail,
  houseSide,
  lamp,
  PX,
  palm,
  railing,
  rock,
  shrub,
  tiles,
  tree,
} from './art';
import { type Course, dice, field, PUFF, type Section, startsOf } from './course';
import { type Mesh, TURN } from './mesh';
import { mix, mul, Pix } from './paint';

const GRASS = 0,
  SAND = 1,
  SEA = 2,
  PAVE = 3;
const P = {
  palm: 0,
  pine: 1,
  round: 2,
  rail: 3,
  rock: 4,
  gableA: 5,
  sideA: 6,
  gableB: 7,
  sideB: 8,
  roofR: 9,
  roofB: 10,
  ad0: 11,
  ad1: 12,
  ad2: 13,
  lamp: 14,
  parapet: 15,
  chev: 16,
  bush: 17,
  light: 18,
  sail: 19,
  parasol: 20,
  wall: 21,
} as const;

const SECTIONS: readonly Section[] = [
  { len: 620, road: 0, l: [SEA, 3, 7.6], r: [SAND, 0, 0] },
  { len: 560, road: 1, l: [SEA, 9, 6.4], r: [GRASS, 0, 0] },
  { len: 460, road: 2, l: [SEA, 9, 5.5], r: [SEA, 9, 5.5] },
  { len: 640, road: 3, l: [SEA, 3, 7.6], r: [PAVE, 0, 0] },
  { len: 620, road: 1, l: [SEA, 9, 9.5], r: [GRASS, 0, 0] },
];

const TAU = Math.PI * 2;

/** 灯台（幅 9 m・高さ 18 m） */
function lighthouse() {
  const p = new Pix(PX, 61, 5);
  p.poly(
    [
      [44, 126],
      [51, 34],
      [77, 34],
      [84, 126],
    ],
    (x, y) => mul(Math.floor((y - 34) / 18.4) % 2 ? [214, 66, 58] : [246, 242, 232], 1.05 - (x - 44) * 0.009),
  );
  p.rect(45, 30, 38, 5, [92, 96, 104]).rect(52, 14, 24, 16, (x) => (x % 8 < 2 ? [92, 96, 104] : [255, 226, 140]));
  p.poly(
    [
      [48, 14],
      [64, 2],
      [80, 14],
    ],
    [196, 58, 52],
  )
    .rect(59, 104, 11, 22, [96, 74, 62])
    .rect(60, 60, 8, 10, [74, 92, 112]);
  p.rect(30, 120, 68, 8, [150, 140, 126]);
  return p.levels();
}
function sailboat() {
  const p = new Pix(PX, 63, 4);
  p.poly(
    [
      [62, 6],
      [62, 92],
      [18, 92],
    ],
    (x) => mul([250, 244, 230], 0.8 + (x - 18) * 0.005),
  ).poly(
    [
      [68, 18],
      [68, 92],
      [106, 92],
    ],
    [236, 116, 84],
  );
  p.rect(63, 4, 4, 100, [120, 96, 74])
    .poly(
      [
        [10, 98],
        [118, 98],
        [100, 116],
        [26, 116],
      ],
      [242, 240, 234],
    )
    .rect(12, 98, 104, 4, [40, 92, 134]);
  return p.levels();
}
function parasol() {
  const p = new Pix(PX, 67, 4);
  p.rect(62, 40, 4, 86, [220, 214, 200]);
  p.poly(
    [
      [8, 62],
      [22, 38],
      [46, 23],
      [64, 19],
      [82, 23],
      [106, 38],
      [120, 62],
    ],
    (x) => (Math.floor(Math.abs(x - 64) / 13 + 0.5) % 2 ? [246, 242, 230] : [226, 78, 70]),
  );
  p.rect(26, 110, 34, 6, [70, 150, 170])
    .line(28, 126, 32, 112, 3, [230, 226, 214])
    .line(58, 126, 54, 112, 3, [230, 226, 214]);
  return p.levels();
}

/** 家。x は道に近い側の壁、dir は道の外の向き */
function house(
  m: Mesh,
  x: number,
  dir: number,
  z: number,
  w: number,
  dep: number,
  h: number,
  rise: number,
  g: number,
  s: number,
  roof: number,
): void {
  const eave = h / (h + rise),
    cx = x + (dir * w) / 2;
  /* 妻の絵は軒の高さを 0.6 で描いてあるので、縦の倍率を合わせる */
  const tall = (h + rise) * (0.6 / eave) ** 0.5;
  for (let q = z; q < z + dep - 0.1; q += dep / 2) {
    const e = q + dep / 2;
    m.quad([x, 0, q], [x, 0, e], [x, tall * 0.6, q], [x, tall * 0.6, e], s, [0, 0, 1, 1], 0.92);
    m.quad(
      [x - dir * 0.4, tall * 0.56, q],
      [x - dir * 0.4, tall * 0.56, e],
      [cx, tall * 0.97, q],
      [cx, tall * 0.97, e],
      roof,
      [0, 0, dep / 8, 1],
      1,
    );
  }
  m.board(cx, z, w * 1.13, tall, g);
  m.shadow(cx, z, w, 2.6, 0.9, P.wall);
}

/** 手前へ影を落として立つ絵 */
function stand(m: Mesh, x: number, z: number, w: number, h: number, layer: number, uv?: number[]): void {
  m.board(x, z, w, h, layer, 0, uv);
  m.shadow(x, z, w, h * 0.8, h * 0.22, layer);
}

function build(m: Mesh, t: Mesh): void {
  const [z0, z1, z2, z3, z4] = startsOf(COAST),
    r = dice(77);
  const end = z4 + SECTIONS[4].len;
  /* ヤシの並木と砂浜 */
  m.wall(-7.6, z0, z1, 0, 0.5, P.wall, 5);
  for (let z = 12; z < 610; z += 24) {
    stand(t, -6.4, z + 4, 7.4, 8.6 + r(-0.6, 0.8), P.palm);
    stand(t, 7.2, z + 12, 7.4, 8.8 + r(-0.6, 0.8), P.palm);
    if (r() < 0.75) stand(t, r(15, 24), z + r(0, 12), 7, r(7, 9), P.palm);
    if (r() < 0.6) stand(m, r(11, 20), z + r(2, 10), 2.8, 2.6, P.parasol);
    if (r() < 0.5) stand(m, r(9, 13), z + r(0, 20), 2.4, 1.6, P.bush);
  }
  stand(m, 11, 150, 9, 7, P.ad0);
  stand(m, 11, 430, 9, 7, P.ad2);
  /* 崖 */
  m.wall(-5.4, z1, z2, 0, 0.95, P.rail, 4);
  m.wall(8.4, z1 + 10, z2 - 20, 0, 7, P.rock, 10, { tall: 10, lean: 2.2 });
  for (let z = z1 + 14; z < z2 - 24; z += 9) {
    const x = r(11.5, 17);
    if (r() < 0.7) t.board(x, z, 5.5, r(5, 7.5), r() < 0.65 ? P.pine : P.round, 6.4);
    else m.board(11.4, z, 3, 2, P.bush, 6.4);
  }
  for (let z = z1 + 60; z < z2; z += 40) m.board(5.4, z, 1, 1.6, P.chev + TURN);
  /* 橋 */
  for (const s of [-1, 1]) {
    m.wall(5.2 * s, z2, z3, 0, 1.15, P.parapet, 4);
    for (let z = z2 + 10; z < z3; z += 40)
      m.board(5.3 * s - 1.35 * s, z + (s > 0 ? 20 : 0), 4, 8, P.lamp, 0, s < 0 ? [0, 0, 1, 1] : [1, 0, 0, 1]);
  }
  /* 海辺の町 */
  m.wall(-7.6, z3, z4, 0, 0.5, P.wall, 5);
  for (let z = z3 + 14, i = 0; z < z4 - 20; z += 21, i++) {
    const b = i % 2;
    house(
      m,
      9.5 + r(0, 2.5),
      1,
      z,
      8,
      11,
      r(3.4, 5.6),
      2.4,
      b ? P.gableB : P.gableA,
      b ? P.sideB : P.sideA,
      i % 3 ? P.roofR : P.roofB,
    );
    if (r() < 0.5)
      house(
        m,
        24 + r(0, 3),
        1,
        z + 6,
        9,
        10,
        r(5, 7),
        2.6,
        b ? P.gableA : P.gableB,
        b ? P.sideA : P.sideB,
        i % 3 ? P.roofB : P.roofR,
      );
    stand(t, 6.6, z + 14, 6.4, 7.4, P.palm);
    if (i % 2) m.board(-5.6 + 0.6, z, 4, 8, P.lamp);
    else stand(t, -6.5, z, 7, 8.4, P.palm);
    if (i % 5 === 2) stand(m, 7.2, z + 6, 5, 4, P.ad1 + TURN);
  }
  /* 灯台の岬 */
  m.wall(-5.4, z4, end, 0, 0.95, P.rail, 4);
  m.board(-14, z4 + 330, 9, 18, P.light);
  /* 灯台が立つ岩。海面は道より 9 m 低い */
  for (const [w, y, h, d] of [
    [12, -3.4, 3.7, 0.2],
    [17, -9.2, 6, 0.4],
  ])
    m.quad(
      [-14.6 - w / 2, y, z4 + 330 - d],
      [-14.6 + w / 2, y, z4 + 330 - d],
      [-14.6 - w / 2, y + h, z4 + 330 - d],
      [-14.6 + w / 2, y + h, z4 + 330 - d],
      P.rock,
      [0, 1 - h / 10, w / 10, 1],
    );
  for (let z = z4 + 8; z < end - 6; z += 8) {
    if (r() < 0.55) t.board(r(9, 30), z, 6.5, r(5.5, 8.5), r() < 0.4 ? P.pine : P.round);
    if (r() < 0.6) stand(m, r(6.6, 14), z + 3, 2.6, 1.7, P.bush);
    if (r() < 0.3) stand(m, -7.6, z, 2.4, 1.6, P.bush);
  }
  stand(m, 10, z4 + 120, 9, 7, P.ad1 + TURN);
  /* 沖のヨット。海面は区間ごとの深さ */
  for (let z = 60; z < end; z += 130) {
    const k = z < z1 || (z >= z3 && z < z4) ? 3 : 9;
    m.board(-r(45, 110), z, 7, 9, P.sail, -k - 0.6);
  }
}

const LOOK = `${PUFF}
const float SUN=-.33;
vec3 air(float a){ return mix(vec3(.80,.52,.50),vec3(.97,.62,.33),exp(-(a-SUN)*(a-SUN)*.9)); }
vec3 sky(float a,float e,vec3 d){
  float w=exp(-(a-SUN)*(a-SUN)*.9), y=max(e,0.);
  vec3 lo=mix(vec3(.80,.52,.50),vec3(.97,.62,.33),w), mi=mix(vec3(.55,.42,.58),vec3(.86,.46,.42),w), hiC=vec3(.20,.25,.50);
  vec3 c=mix(lo,mi,smoothstep(0.,.16,y)); c=mix(c,vec3(.40,.33,.58),smoothstep(.12,.32,y)); c=mix(c,hiC,smoothstep(.28,.62,y));
  float r=length(vec2(a-SUN,e-.085));
  c+=vec3(.30,.15,.02)*exp(-r*r*22.);
  if(r<.062) c=mix(vec3(1.,.72,.36),vec3(1.,.90,.62),smoothstep(-.06,.06,e-.085));
  /* 雲: 遠い列と近い列。下から夕日に照らされる */
  for(int k=0;k<3;k++){
    float fk=float(k);
    vec2 p=puff(a+fk*.7,e,.135+.12*fk*(1.+.2*fk),.5+.26*fk,.026+.014*fk,fk*31.,.8,3.2);
    if(p.x>0.){
      vec3 s=mix(vec3(.46,.33,.50),vec3(.36,.31,.52),fk*.5), l=mix(vec3(.90,.60,.58),vec3(1.,.72,.44),w);
      c=mix(s,l,(1.-smoothstep(.35,.95,p.y))*.75+.2*step(.86,p.y));
    }
  }
  /* 陸の側は山なみ、海の側は遠い岬 */
  float land=smoothstep(.75,1.35,a)+1.-smoothstep(-2.,-1.6,a);
  float h2=.05+.085*ridge(a*.8,2.), h1=.012+.055*ridge(a*1.5,5.);
  if(e<h2*land) c=mix(vec3(.50,.36,.50),lo,.25+.3*w);
  if(e<h1*land) c=vec3(.30,.29,.40);
  float cape=.034*(1.-smoothstep(-.62,-.52,a))*smoothstep(-1.2,-.8,a)*(1.+.5*sin(a*23.))+.024*smoothstep(.30,.42,a)*(1.-smoothstep(.62,.82,a))*(1.+.4*sin(a*31.));
  if(e<cape) c=mix(vec3(.42,.32,.48),lo,.2);
  return c;
}
vec3 bank(float x,float y){ return mix(vec3(.46,.38,.33),vec3(.30,.25,.27),clamp(y/9.,0.,1.))*(.93+.07*step(.5,fract(y*.45+.1*sin(x*.6)))); }
vec3 lit(vec3 c,vec3 p,int kind,float A){
  float l=max(c.r,max(c.g,c.b)), w=exp(-(A-SUN)*(A-SUN)*2.2);
  if(kind==2){
    /* 海: 空の色を映し、太陽の下は波が光る */
    vec3 s=mix(vec3(.17,.29,.44),mix(vec3(.62,.46,.52),vec3(.88,.55,.38),w),smoothstep(20.,320.,p.z));
    float g=exp(-(A-SUN)*(A-SUN)*46.);
    vec3 q=s*(.55+.75*l);
    return q+vec3(1.,.66,.30)*g*smoothstep(.42,.95,l)*.95;
  }
  /* 夕日の側にある物は逆光で沈む */
  if(kind==4) c*=mix(vec3(1.),vec3(.70,.62,.66),exp(-(A-SUN)*(A-SUN)*1.3));
  return c*vec3(1.05,.93,.84);
}`;

export const COAST: Course = {
  sections: SECTIONS,
  reach: 420,
  haze: [420, 0.5],
  roads: [
    () =>
      roadLevels((x, y, n) => {
        /* 海側は防波堤の歩道、陸側は砂浜 */
        if (x < 0)
          return y % 2.5 < 0.1 || Math.abs(x) % 1.5 < 0.08
            ? [138 + n, 126 + n, 112 + n, 255]
            : [186 + n, 172 + n, 150 + n, 255];
        return [212 + n * 1.6, 184 + n * 1.6, 136 + n * 1.4, 255];
      }),
    () => roadLevels(),
    () =>
      roadLevels((_x, y, n) => (y % 5 < 0.12 ? [138 + n, 136 + n, 131 + n, 255] : [158 + n, 156 + n, 150 + n, 255])),
    () =>
      roadLevels((x, y, n) =>
        y % 2.5 < 0.1 || Math.abs(x) % 1.5 < 0.08 ? [138 + n, 126 + n, 112 + n, 255] : [186 + n, 172 + n, 150 + n, 255],
      ),
  ],
  fields: [
    () => field(3, 14, (_x, y) => (y < 64 ? [112, 158, 72] : [92, 140, 64])),
    () =>
      field(4, 16, (x, y) =>
        mul([216, 188, 140], 1 + 0.05 * Math.sin((y / PX) * TAU * 5 + 1.6 * Math.sin((x / PX) * TAU * 2))),
      ),
    () =>
      field(6, 26, (x, y) => {
        const a = (x / PX) * TAU,
          b = (y / PX) * TAU,
          s =
            Math.sin(b * 6 + 1.5 * Math.sin(a * 2)) +
            0.8 * Math.sin(b * 11 + 2.2 * Math.sin(a * 3 + 1)) +
            0.5 * Math.sin(b * 3 + a);
        return mix([96, 104, 116], [238, 244, 248], Math.max(0, Math.min(1, s * 0.34 + 0.3)));
      }),
    () => field(8, 8, (x, y) => (x % 16 < 1 || y % 16 < 1 ? [150, 138, 122] : [190, 176, 154])),
  ],
  props: [
    () => palm(),
    () => tree(0),
    () => tree(1),
    () => guardrail(),
    () => rock(),
    () => gable([244, 236, 220], [206, 92, 66], 71),
    () => houseSide([244, 236, 220], 72),
    () => gable([240, 206, 160], [70, 108, 138], 73),
    () => houseSide([240, 206, 160], 74),
    () => tiles([212, 98, 70], 75),
    () => tiles([78, 118, 150], 76),
    () => billboard(0),
    () => billboard(1),
    () => billboard(2),
    () => lamp(),
    () => railing([232, 232, 226]),
    () => chevron(),
    () => shrub([84, 134, 70], [240, 120, 130], 77),
    () => lighthouse(),
    () => sailboat(),
    () => parasol(),
    () =>
      new Pix(PX, 78, 8)
        .fill((x, y) => (y < 24 ? [214, 204, 186] : x % 64 < 3 ? [128, 118, 106] : [172, 160, 142]))
        .levels(),
  ],
  build,
  look: LOOK,
};
