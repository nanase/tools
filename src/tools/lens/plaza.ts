/** 場面「雨上がりの広場」: 石畳の広場から、店の並びと街灯の道を見る。ぬれた石畳に灯りが映る */
import { BOARDS, STRINGS, type V3 } from './scene';
import { ball, block, box, cyl, type Prim, roof, type World } from './world';

const M = {
  flat: 0,
  ground: 1,
  house: 2,
  wood: 3,
  tile: 4,
  awning: 5,
  globe: 6,
  metal: 7,
  post: 8,
  poster: 9,
  glass: 10,
  china: 11,
  brick: 12,
  coffee: 13,
  sign: 14,
} as const;
const IRON: V3 = [0.035, 0.04, 0.045];
const OAK: V3 = [0.36, 0.2, 0.1];

/** 店: 左端・右端・軒の高さ・壁の色・屋根の色・日よけの色 */
export const Z = 26;
export const HOUSES: [number, number, number, V3, V3, V3][] = [
  [-33, -25.6, 5.6, [0.42, 0.5, 0.5], [0.2, 0.12, 0.1], [0.08, 0.2, 0.36]],
  [-25.5, -18.6, 5.2, [0.7, 0.52, 0.34], [0.24, 0.11, 0.08], [0.5, 0.08, 0.06]],
  [-18.5, -12.1, 5.7, [0.62, 0.6, 0.54], [0.12, 0.14, 0.17], [0.1, 0.3, 0.2]],
  [-12, -5.9, 5.5, [0.66, 0.36, 0.26], [0.13, 0.13, 0.15], [0.62, 0.42, 0.1]],
  [-5.8, -0.4, 6.1, [0.72, 0.66, 0.5], [0.26, 0.12, 0.08], [0.55, 0.07, 0.06]],
  [-0.3, 4.6, 5.6, [0.36, 0.47, 0.52], [0.14, 0.15, 0.18], [0.09, 0.22, 0.38]],
];
const houses: Prim[][] = HOUSES.map(([x0, x1, h, wall, tile, cloth], i) => {
  const cx = x0 + (i % 2 ? 1.2 : x1 - x0 - 1.4);
  return [
    box([x0, -0.1, Z], [x1, h, Z + 7], wall, M.house),
    box([x0 - 0.05, h, Z - 0.35], [x1 + 0.05, h + 0.16, Z], [0.6, 0.57, 0.5]),
    roof(x0, x1, Z - 0.35, Z + 3, h + 0.16, h + 2.1, tile, M.tile),
    box([cx, h + 0.8, Z + 1.4], [cx + 0.7, h + 2.9, Z + 2], [0.35, 0.17, 0.12], M.brick),
    roof(x0 + 0.35, x1 - 1.75, Z - 1.25, Z, 2.35, 2.95, cloth, M.awning),
    box([x0 + 0.35, 2.13, Z - 1.27], [x1 - 1.75, 2.36, Z - 1.25], cloth, M.awning),
    /* 突き出し看板 */
    box([x1 - 1.3, 2.95, Z - 0.85], [x1 - 1.22, 3.6, Z - 0.15], [1, 0.8, 0.5], M.sign),
  ];
});

/** 街灯: 根元の x・z */
export const LAMPS: [number, number][] = [
  [-4.3, 17],
  [6.5, 15],
  [6.5, 23],
  [6.5, 33],
  [6.6, 46],
  [6.8, 64],
  [-11, 18],
];
const lampPost = (x: number, z: number): Prim[] => [
  cyl(x, z, 0.12, 0, 0.5, IRON, M.metal, 0.06),
  cyl(x, z, 0.045, 0.5, 3.3, IRON, M.metal, 0.035),
  cyl(x, z, 0.05, 3.3, 3.42, IRON, M.metal, 0.12),
  ball([x, 3.58, z], 0.19, [1, 0.72, 0.4], M.globe),
  cyl(x, z, 0.13, 3.74, 3.86, IRON, M.metal, 0.02),
];
const tree = (x: number, z: number, h: number, r: number, c: V3): Prim[] => [
  cyl(x, z, 0.13, 0, h - r, [0.13, 0.085, 0.055], M.wood, 0.07),
  ball([x, h - r, z], r, c),
  ball([x - r * 0.65, h - r * 1.35, z + 0.2], r * 0.72, c),
  ball([x + r * 0.7, h - r * 1.25, z - 0.2], r * 0.7, c),
  ball([x + r * 0.1, h - r * 1.5, z - r * 0.6], r * 0.66, c),
];
const GREEN: V3 = [0.1, 0.19, 0.06],
  AUTUMN: V3 = [0.17, 0.17, 0.05];
/** 木: 根元の x・z、高さ、葉のまとまりの半径、色 */
export const TREES: [number, number, number, number, V3][] = [
  [9.8, 27, 4.6, 1.35, GREEN],
  [10.6, 38, 5, 1.5, GREEN],
  [11.6, 52, 5.4, 1.6, GREEN],
  [14.5, 19, 4.4, 1.3, AUTUMN],
  [-8.3, 14, 4.2, 1.2, AUTUMN],
];

/** 手前の丸テーブル（木の天板）と、その上のろうそく・カップ */
const TY = 0.985;
const table: Prim[] = [
  box([0.02, TY - 0.03, 0.72], [0.62, TY, 1.02], OAK, M.wood),
  cyl(0.32, 0.87, 0.02, 0, TY - 0.03, IRON, M.metal),
  /* カップと受け皿 */
  cyl(0.115, 0.95, 0.036, TY, TY + 0.007, [0.85, 0.84, 0.8], M.china, 0.05),
  cyl(0.115, 0.95, 0.022, TY + 0.007, TY + 0.055, [0.85, 0.84, 0.8], M.coffee, 0.032),
];
/** 電飾の手前の 7 個はテーブルの上のろうそく（ガラスの器） */
const jars: Prim[] = STRINGS[2].map((b) => cyl(b.c[0], b.c[2], 0.0095, TY, b.c[1] - 0.006, [1, 0.55, 0.22], M.glass));

const stands: Prim[] = BOARDS.flatMap((b) => {
  const [x, , z] = b.c,
    top = b.c[1] - 2.05 * b.r,
    r = b.r * 0.07;
  return [cyl(x, z + r, r, 0, top, IRON, M.metal), cyl(x, z + r, b.r * 0.9, 0, b.r * 0.12, IRON, M.metal, b.r * 0.8)];
});

/** 丸い郵便ポスト */
export const [PX, PZ] = [-1.49, 7];
const RED: V3 = [0.62, 0.045, 0.03];
const post: Prim[] = [
  cyl(PX, PZ, 0.24, 0, 0.1, [0.25, 0.24, 0.23], 0),
  cyl(PX, PZ, 0.2, 0.1, 1.22, RED, M.post),
  cyl(PX, PZ, 0.245, 1.22, 1.29, RED, M.metal),
  cyl(PX, PZ, 0.235, 1.29, 1.42, RED, M.metal, 0.05),
];
/** 広告塔 */
export const [AX, AZ] = [1.37, 13];
const column: Prim[] = [
  cyl(AX, AZ, 0.62, 0, 0.4, [0.05, 0.13, 0.12], M.metal, 0.56),
  cyl(AX, AZ, 0.52, 0.4, 2.7, [0.8, 0.75, 0.62], M.poster),
  cyl(AX, AZ, 0.66, 2.7, 2.86, [0.05, 0.13, 0.12], M.metal),
  cyl(AX, AZ, 0.62, 2.86, 3.35, [0.05, 0.15, 0.13], M.metal, 0.06),
];
/** 店の前の席と植え込み */
const seat = (x: number, z: number): Prim[] => [
  cyl(x, z, 0.42, 0.7, 0.74, OAK, M.wood),
  cyl(x, z, 0.03, 0, 0.7, IRON, M.metal),
  block(x - 0.75, z, 0.4, 0.4, 0.42, 0.46, OAK, M.wood),
  block(x - 0.93, z, 0.04, 0.4, 0.46, 0.92, OAK, M.wood),
  block(x + 0.75, z, 0.4, 0.4, 0.42, 0.46, OAK, M.wood),
  block(x + 0.93, z, 0.04, 0.4, 0.46, 0.92, OAK, M.wood),
];
const planter = (x: number, z: number): Prim[] => [
  block(x, z, 1.5, 0.5, 0, 0.5, [0.3, 0.17, 0.1], M.wood),
  ball([x - 0.45, 0.66, z], 0.33, GREEN),
  ball([x, 0.74, z], 0.36, [0.13, 0.22, 0.07]),
  ball([x + 0.46, 0.64, z], 0.32, GREEN),
];
const poles: Prim[] = [-13, 5].flatMap((x) => [
  cyl(x, 19, 0.06, 0, 4.75, IRON, M.metal),
  cyl(x, 19, 0.15, 0, 0.25, IRON, M.metal, 0.08),
]);
const poles2: Prim[] = [-5.2, 4.6].map((x) => cyl(x, 10, 0.04, 0, 3.72, IRON, M.metal));

export const PLAZA: World = {
  groups: [
    stands,
    [...table, ...jars],
    post,
    column,
    ...houses,
    ...LAMPS.map(([x, z]) => lampPost(x, z)),
    poles,
    poles2,
    [...seat(-5.6, 21), ...planter(-3.4, 22.4)],
    [...seat(-9, 20.5), ...planter(-6.9, 22)],
    [...seat(1.4, 22), ...planter(3.6, 23.2)],
    ...TREES.map((t) => tree(...t)),
    /* 道の右の石垣と、道の奥の家 */
    [
      box([8.4, 0, 16], [8.8, 0.75, 70], [0.4, 0.38, 0.35], M.brick),
      box([16, 0, 44], [24, 4.4, 50], [0.5, 0.45, 0.38], M.house),
      roof(16, 24, 43.6, 47, 4.4, 6.4, [0.2, 0.1, 0.08], M.tile),
      box([27, 0, 40], [34, 4, 46], [0.55, 0.4, 0.3], M.house),
      roof(27, 34, 39.6, 43, 4, 6, [0.12, 0.13, 0.16], M.tile),
    ],
  ],
  lamps: [
    ...LAMPS.slice(0, 4).map(([x, z]) => ({ p: [x, 3.58, z] as V3, e: [7.5, 4.6, 2.1] as V3 })),
    { p: [0.19, 1.07, 0.85], e: [0.012, 0.0075, 0.0035] },
    { p: [-3.5, 3.7, 19], e: [7, 4.4, 2.1] },
    { p: [0.9, 2.7, -1.6], e: [3, 2.1, 1.25] },
    { p: [-3, 1.7, 22.3], e: [3.4, 2.2, 1.1] },
  ],
  strings: STRINGS,
  wires: [
    [0.008, 0.35],
    [0.005, 2.2],
    [0, 0],
  ],
  light: [
    {
      dir: [-0.5, 0.72, -0.5],
      key: [1.35, 1.24, 1.05],
      soft: 0.02,
      up: [0.4, 0.5, 0.68],
      side: [0.34, 0.38, 0.44],
      lamp: 0,
    },
    {
      dir: [-0.35, 0.5, -0.8],
      key: [0.4, 0.35, 0.4],
      soft: 0.9,
      up: [0.17, 0.19, 0.34],
      side: [0.24, 0.18, 0.24],
      lamp: 1,
    },
    {
      dir: [-0.3, 0.6, -0.7],
      key: [0.045, 0.05, 0.075],
      soft: 0.9,
      up: [0.02, 0.024, 0.045],
      side: [0.02, 0.02, 0.032],
      lamp: 1,
    },
  ],
  ground: 0,
  mats: `
vec3 warm(float s) { return mix(vec3(1.0, 0.62, 0.27), vec3(1.0, 0.76, 0.46), s); }
/* 灯りのついた部屋の中: 窓の奥 dp m の壁に棚と品物を置く */
vec3 room(vec3 p, vec3 rd, float s, float dp) {
  vec3 q = p + rd * (dp / max(rd.z, 0.05));
  vec2 g = vec2(q.x * 2.6 + s * 7.0, q.y * 1.9);
  vec2 c = floor(g), u = fract(g);
  float it = step(0.22, u.x) * step(u.x, 0.35 + 0.5 * hash12(c + s)) * step(0.1, u.y) * step(u.y, 0.35 + 0.45 * hash12(c + 9.0 + s));
  vec3 col = vec3(0.95, 0.7, 0.42);
  col = mix(col, vec3(0.25, 0.12, 0.05), step(u.y, 0.1));
  col = mix(col, 0.2 + 0.7 * vec3(hash12(c + 1.0), hash12(c + 2.0), hash12(c + 3.0)) * vec3(1.0, 0.7, 0.5), it);
  return col * (0.5 + 0.8 * smoothstep(0.2, 2.6, q.y)) * warm(s);
}
void house(vec3 p, vec3 rd, inout vec3 alb, inout vec3 emi, inout float sp) {
  float W = gHi.x - gLo.x, x = p.x - gLo.x, y = p.y, s = fract(gLo.x * 0.37 + 0.11);
  float lit = uTod == 0 ? 0.12 : uTod == 1 ? 1.5 : 1.15;
  float st = fbm(p.xy * vec2(3.0, 2.0) + s * 9.0);
  alb *= 0.82 + 0.3 * st;
  alb *= 0.75 + 0.25 * smoothstep(0.0, 0.9, y);
  vec3 trim = vec3(0.62, 0.58, 0.5), dark = alb * 0.45;
  if (y > 3.05 && y < 3.2) { alb = trim; return; }
  if (y < 3.05) {
    /* 1 階: 飾り窓と扉 */
    alb *= 0.8;
    float x1 = W - 1.75;
    if (x > 0.35 && x < x1 && y > 0.45 && y < 2.6) {
      float n = max(floor((x1 - 0.35) / 1.25), 1.0), u = fract((x - 0.35) / (x1 - 0.35) * n), k = (x1 - 0.35) / n;
      float ex = min(u, 1.0 - u) * k;
      if (ex < 0.05 || y < 0.53 || y > 2.52 || abs(y - 2.1) < 0.025) { alb = vec3(0.07, 0.05, 0.04); return; }
      alb = vec3(0.02); sp = 1.0;
      emi = room(p, rd, s, 2.2) * lit;
      return;
    }
    float dx = x - (W - 1.45);
    if (dx > 0.0 && dx < 1.0 && y < 2.35) {
      if (dx > 0.2 && dx < 0.8 && y > 1.0 && y < 2.1) { alb = vec3(0.02); emi = room(p, rd, s + 0.4, 1.6) * lit * 0.8; sp = 1.0; }
      else alb = mix(vec3(0.05, 0.16, 0.14), vec3(0.28, 0.07, 0.04), step(0.5, s)) * (0.8 + 0.4 * wood(p.yx));
      return;
    }
    return;
  }
  /* 2 階: 鎧戸つきの窓。灯りの有無は窓ごとに決める */
  float n = max(floor(W / 1.75), 1.0), k = W / n, cx = floor(x / k), u = (fract(x / k) - 0.5) * k, hs = hash12(vec2(cx, gLo.x * 3.1));
  float au = abs(u);
  if (y > 3.75 && y < 5.05) {
    if (au < 0.42) {
      if (au > 0.36 || au < 0.025 || y < 3.82 || y > 4.98 || abs(y - 4.5) < 0.022) { alb = trim; return; }
      alb = vec3(0.025, 0.03, 0.04); sp = 1.0;
      if (hs < 0.62) {
        /* カーテン越しの灯り */
        float cur = smoothstep(0.12, 0.3, au + 0.08 * (5.0 - y));
        emi = warm(hs * 1.6) * lit * mix(0.95, 0.42 + 0.12 * sin(u * 70.0), cur) * (0.75 + 0.3 * smoothstep(3.7, 5.0, y));
      }
      return;
    }
    if (au < 0.72) { alb = mix(vec3(0.07, 0.16, 0.14), vec3(0.16, 0.1, 0.07), step(0.5, s)) * (0.55 + 0.6 * smoothstep(0.1, 0.5, fract(y * 13.0))); return; }
  }
  if (au < 0.5 && y > 3.66 && y < 3.75) alb = trim;
}
void mat(int m, vec3 p, vec3 rd, inout vec3 n, inout vec3 alb, inout vec3 emi, inout float sp) {
  if (m == ${M.ground}) {
    /* 石畳: 列ごとに半分ずらした小さな石。水たまりの所は鏡のように映す */
    vec2 g = p.xz / vec2(0.34, 0.26);
    float row = floor(g.y);
    g.x += 0.5 * mod(row, 2.0) + 0.12 * hash12(vec2(row, 3.0));
    vec2 c = floor(g), u = abs(fract(g) - 0.5);
    float h = hash12(c), jt = smoothstep(0.38, 0.47, max(u.x, u.y));
    alb = mix(vec3(0.2, 0.19, 0.185), vec3(0.34, 0.3, 0.26), h) * (0.8 + 0.4 * vn(p.xz * 23.0));
    float pd = smoothstep(0.46, 0.62, fbm(p.xz * vec2(0.55, 0.42) + 4.0));
    bool grass = p.x > 7.4 && p.z > 14.0 || p.x > 11.0 || p.x < -34.0 || p.z > 80.0;
    if (grass) { alb = vec3(0.1, 0.135, 0.06) * (0.7 + 0.6 * fbm(p.xz * 3.0)); jt = 0.0; pd = 0.0; }
    alb = mix(alb, vec3(0.05), jt);
    alb *= mix(0.72, 0.36, pd);
    sp = grass ? 0.0 : mix(0.42 * (1.0 - jt), 1.0, pd);
    /* 石の丸みと水の小さなゆれ */
    vec2 b = (vec2(vn(p.xz * 31.0), vn(p.xz * 31.0 + 40.0)) - 0.5) * mix(0.16, 0.012, pd) + (fract(g) - 0.5) * mix(0.12, 0.0, pd);
    n = normalize(vec3(b.x, 1.0, b.y));
  } else if (m == ${M.house}) {
    if (n.z < -0.5) house(p, rd, alb, emi, sp);
  } else if (m == ${M.wood}) {
    vec3 s = gHi - gLo;
    vec2 q = s.x > s.z ? p.xz : p.zx;
    if (abs(n.y) < 0.5) q.y = p.y;
    float pl = floor(q.y / 0.095);
    alb *= 0.55 + 0.75 * wood(q + pl * 3.1);
    alb *= 0.8 + 0.35 * hash12(vec2(pl, 2.0));
    sp = 0.5;
  } else if (m == ${M.tile}) {
    /* 端の三角の壁はしっくい */
    if (abs(n.x) > 0.5) { alb = vec3(0.5, 0.45, 0.37) * (0.8 + 0.3 * fbm(p.zy * 2.0)); return; }
    vec2 q = vec2(p.x / 0.28, p.z / 0.3);
    alb *= 0.6 + 0.5 * hash12(floor(q));
    alb *= 0.45 + 0.75 * smoothstep(0.0, 0.3, fract(q.y)) * (0.6 + 0.4 * sin(fract(q.x) * 3.1416));
  } else if (m == ${M.awning}) {
    float s = step(0.5, fract((p.x - gLo.x) / 0.62));
    alb = mix(alb, vec3(0.78, 0.74, 0.66), s);
    /* 店の灯りが布を透ける */
    emi = alb * vec3(1.0, 0.68, 0.36) * (uTod == 0 ? 0.12 : 0.34) * (n.y > -0.5 && gHi.y > gLo.y && n.z < -0.9 ? 0.35 : 1.0);
  } else if (m == ${M.globe}) {
    emi = uTod == 0 ? vec3(0.12) : vec3(16.0, 10.5, 5.2);
    alb = vec3(0.8);
  } else if (m == ${M.metal}) {
    alb *= 0.85 + 0.3 * vn(p.xy * 9.0); sp = 1.0;
  } else if (m == ${M.post}) {
    /* 投入口と白い表示 */
    float a = atan(p.x - gLo.x, -(p.z - gLo.z));
    if (abs(a) < 0.62 && abs(p.y - 1.03) < 0.022) alb = vec3(0.01);
    else if (abs(a) < 0.72 && abs(p.y - 1.03) < 0.05) alb *= 0.6;
    else if (abs(a) < 0.5 && p.y > 0.62 && p.y < 0.84) alb = abs(a) < 0.46 && p.y > 0.64 && p.y < 0.82 && fract(p.y * 22.0) > 0.35 ? vec3(0.78) : vec3(0.7);
    else if (abs(p.y - 0.42) < 0.008 || abs(a) < 0.55 && p.y > 0.2 && abs(abs(a) - 0.54) < 0.02 && p.y < 0.55) alb *= 0.35;
    sp = 1.0;
  } else if (m == ${M.poster}) {
    /* 張り紙: 円柱を巻く紙ごとに、色と丸・横線の図柄を変える */
    float a = atan(p.x - gLo.x, -(p.z - gLo.z)) / 6.2831853 * 6.0 + 0.25;
    float top = step(1.62, p.y);
    vec2 c = vec2(floor(a + 0.4 * top), top), u = vec2(fract(a + 0.4 * top), top > 0.5 ? (p.y - 1.62) / 1.08 : (p.y - 0.4) / 1.22);
    if (u.x > 0.05 && u.x < 0.95 && u.y > 0.05 && u.y < 0.95) {
      float h = hash12(c + 2.3);
      vec3 pal = h < 0.25 ? vec3(0.07, 0.17, 0.42) : h < 0.5 ? vec3(0.7, 0.42, 0.07) : h < 0.75 ? vec3(0.62, 0.1, 0.06) : vec3(0.08, 0.32, 0.28);
      vec2 q = vec2((u.x - 0.5) * 0.52, (u.y - 0.6) * 1.1);
      alb = length(q) < 0.17 ? vec3(0.9, 0.82, 0.62) : pal;
      if (length(q - vec2(0.05, 0.04)) < 0.11) alb = pal * 0.55;
      if (u.y < 0.28 && u.x > 0.15 && u.x < 0.85 && fract(u.y * 18.0) > 0.5) alb = vec3(0.88, 0.84, 0.74);
    }
  } else if (m == ${M.glass}) {
    float y = (p.y - gLo.y) / (gHi.y - gLo.y);
    emi = vec3(0.62, 0.25, 0.06) * mix(0.3, 1.6, y * y) * (uTod == 0 ? 0.25 : 1.0);
    alb = vec3(0.3, 0.15, 0.06); sp = 1.0;
  } else if (m == ${M.china} || m == ${M.coffee}) {
    sp = 0.35;
    if (m == ${M.coffee} && n.y > 0.9 && length(p.xz - gLo.xz) < 0.029) alb = vec3(0.06, 0.028, 0.012);
  } else if (m == ${M.brick}) {
    vec2 q = (n.x != 0.0 ? p.zy : p.xy) / vec2(0.36, 0.13);
    q.x += 0.5 * mod(floor(q.y), 2.0);
    vec2 u = fract(q);
    alb = u.x < 0.05 || u.y < 0.1 ? vec3(0.22) : alb * (0.65 + 0.6 * hash12(floor(q)));
  } else if (m == ${M.sign}) {
    vec2 q = vec2(p.z - 0.5 * (gLo.z + gHi.z), p.y - 0.5 * (gLo.y + gHi.y));
    alb = vec3(0.5);
    emi = vec3(1.0, 0.62, 0.3) * (uTod == 0 ? 0.1 : 1.6);
  }
}
vec3 skyW(vec3 d) { vec3 c; return hills(d, c) ? c : skyBase(d); }
`,
};
