/** 都市高速の夜。ビル街 → 遮音壁と案内板 → トンネル → 湾の斜張橋 → 港を 1 周する */
import { roadLevels } from '../textures';
import {
  barrier,
  billboard,
  cable,
  concrete,
  containers,
  crane,
  facade,
  gantry,
  lamp,
  neon,
  PX,
  portal,
  pylon,
  railing,
  tree,
  tube,
  tunnelWall,
  wheel,
} from './art';
import { type Course, dice, field, PUFF, type Section, startsOf } from './course';
import type { Mesh } from './mesh';
import { mix, mul, Pix } from './paint';

const STREET = 0,
  BAY = 1,
  YARD = 2;
const P = {
  office: 0,
  band: 1,
  flats: 2,
  gantry: 3,
  barrier: 4,
  neonA: 5,
  neonB: 6,
  neonC: 7,
  lamp: 8,
  rail: 9,
  tw: 10,
  conc: 11,
  portal: 12,
  bulb: 13,
  pylon: 14,
  cable: 15,
  wheel: 16,
  crane: 17,
  boxA: 18,
  boxB: 19,
  round: 20,
  roof: 21,
  ad: 22,
  parapet: 23,
  tank: 24,
} as const;

const SECTIONS: readonly Section[] = [
  { len: 640, road: 0, l: [STREET, 9, 5.4], r: [STREET, 9, 5.4] },
  { len: 400, road: 0, l: [STREET, 9, 5.4], r: [STREET, 9, 5.4] },
  { len: 320, road: 0, l: [STREET, 0, 0], r: [STREET, 0, 0] },
  { len: 640, road: 0, l: [BAY, 14, 5.4], r: [BAY, 14, 5.4] },
  { len: 480, road: 1, l: [YARD, 0, 0], r: [YARD, 0, 0] },
];
const TAU = Math.PI * 2;

/** ビル。道に近い壁が x、下の端が y0。壁の絵は 24 m のくり返し */
function tower(
  m: Mesh,
  x: number,
  dir: number,
  z: number,
  w: number,
  dep: number,
  h: number,
  layer: number,
  y0: number,
  off: number,
): void {
  const a = dir > 0 ? x : x - w,
    n = Math.ceil((h - y0) / 24);
  for (let k = 0; k < n; k++) {
    const lo = y0 + k * 24,
      hi = Math.min(h, lo + 24),
      v = 1 - (hi - lo) / 24;
    m.quad([x, lo, z], [x, lo, z + dep], [x, hi, z], [x, hi, z + dep], layer, [off, v, off + dep / 24, 1], 1.7);
    m.quad([a, lo, z], [a + w, lo, z], [a, hi, z], [a + w, hi, z], layer, [off + 0.25, v, off + 0.25 + w / 24, 1], 2);
  }
  m.board(a + w / 2, z - 0.1, w * 1.02, 1.2, P.roof, h - 0.2);
}

function lamps(m: Mesh, z0: number, z1: number, y = 0): void {
  for (let z = z0 + 20; z < z1; z += 40)
    for (const s of [-1, 1]) m.board(5.35 * s - 1.35 * s, z, 4, 8, P.lamp, y, s < 0 ? [0, 0, 1, 1] : [1, 0, 0, 1], 2);
}

function build(m: Mesh, t: Mesh): void {
  const [town, wall, tunnel, bay, port] = startsOf(CITY),
    end = port + SECTIONS[4].len,
    r = dice(19);
  /* ビル街。道は街路より 9 m 高い */
  const block = (z0: number, z1: number, near: number) => {
    for (const s of [-1, 1])
      for (let z = z0 + r(0, 8); z < z1 - 26; ) {
        const dep = r(16, 24),
          w = r(14, 22),
          h = r(9, 34),
          x = s * (near + r(0, 6)),
          k = Math.floor(r(0, 2.99));
        tower(m, x, s, z, w, dep, h, k, -9, Math.floor(r(0, 4)) / 4);
        if (r() < 0.6)
          tower(m, s * (near + 26 + r(0, 16)), s, z + 4, 20, 20, h + r(8, 30), Math.floor(r(0, 1.99)), -9, 0.5);
        if (h < 22 && r() < 0.62)
          m.board(x + s * w * 0.42, z + 1, 11, 8, r() < 0.5 ? P.neonB : P.ad, h + 0.4, undefined, 2);
        else if (r() < 0.75)
          m.board(x - s * 1.5, z - 0.2, 3.6, 12, r() < 0.5 ? P.neonA : P.neonC, Math.min(h - 13, 5), undefined, 2);
        z += dep + r(3, 12);
      }
  };
  block(town, wall, 12);
  block(wall, tunnel - 20, 15);
  for (const s of [-1, 1]) {
    m.wall(5.3 * s, town, wall, 0, 1.1, P.parapet, 4);
    m.wall(5.3 * s, wall, tunnel, 0, 3.4, P.barrier, 4);
  }
  lamps(m, town, wall);
  lamps(m, wall, tunnel);
  /* 街路樹。こずえが高架の壁より 3 m ほど高く出る */
  for (let z = town + 6; z < wall; z += 16)
    for (const s of [-1, 1]) if (r() < 0.8) t.board(s * r(9.4, 10.8), z, 8, r(12.4, 14), P.round, -8.4);
  for (const z of [town + 210, wall + 90, wall + 290]) m.board(0, z, 14, 9, P.gantry, 0, undefined, 2);
  /* トンネル */
  m.board(0, tunnel, 24, 12, P.portal);
  for (const s of [-1, 1]) tower(m, 12 * s, s, tunnel + 1, 26, 24, 24, P.band, 0, 0);
  tower(m, -12, 1, tunnel + 1.2, 24, 24, 30, P.office, 12, 0);
  for (let z = tunnel; z < bay; z += 10)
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
          shade: k ? 0.4 : 0.44,
          v: [0, 1],
        });
      m.wall(4.6 * s, z + 2, z + 6, 4.5, 5, P.bulb, 5, { lean: -0.4 * s, shade: 2, v: [0, 1] });
    }
  /* 斜張橋。主塔 2 本から左右の面へケーブルを張る */
  for (const s of [-1, 1]) m.wall(5.3 * s, bay, port, 0, 1.15, P.rail, 4);
  lamps(m, bay, port);
  for (const q of [bay + 170, bay + 470]) {
    m.board(0, q, 31, 60, P.pylon, -2, undefined, 2);
    for (const s of [-1, 1])
      for (const f of [-1, 1])
        for (let k = 1; k <= 9; k++) {
          const z = q + f * k * 15,
            y = 26 + k * 3,
            a = 5.4 * s,
            b = 1.6 * s,
            w = 1.3;
          const near: [number, number, number] = f < 0 ? [a, 1, z] : [b, y, q],
            far: [number, number, number] = f < 0 ? [b, y, q] : [a, 1, z];
          m.quad(
            [near[0], near[1] - w, near[2]],
            [far[0], far[1] - w, far[2]],
            [near[0], near[1] + w, near[2]],
            [far[0], far[1] + w, far[2]],
            P.cable,
          );
        }
  }
  m.board(-86, bay + 420, 44, 44, P.wheel, -14, undefined, 2);
  /* 港 */
  for (const s of [-1, 1]) m.wall(5.3 * s, port, end, 0, 1.1, P.parapet, 4);
  lamps(m, port, end);
  for (let z = port + 14, i = 0; z < end - 20; z += 17, i++) {
    for (const s of [-1, 1]) {
      const x = s * (9.5 + r(0, 3)),
        a = i % 2 ? P.boxA : P.boxB;
      if (r() < 0.82) {
        m.quad([x, 0, z], [x, 0, z + 12], [x, 7.8, z], [x, 7.8, z + 12], a, [0, 0, 1, 1], 0.86);
        m.board(x + s * 3, z, 6, 7.8, a, 0, [0, 0, 0.5, 1]);
      }
      if (i % 4 === (s > 0 ? 1 : 3)) m.board(s * 30, z + 5, 34, 34, P.crane);
      if (i % 5 === 2) m.board(s * 48, z, 18, 14, P.tank);
    }
    if (i % 3 === 0) t.board(7.4, z + 14, 4.4, 5, P.round);
  }
}

const deck = (_x: number, y: number, n: number): [number, number, number, number] =>
  y % 5 < 0.12 ? [128 + n, 128 + n, 129 + n, 255] : [148 + n, 148 + n, 148 + n, 255];

const LOOK = `${PUFF}
vec3 air(float a){ return mix(vec3(.22,.21,.36),vec3(.44,.29,.38),.5+.5*sin(a*1.3+.6)); }
vec3 sky(float a,float e,vec3 d){
  float y=max(e,0.);
  vec3 c=mix(air(a),vec3(.12,.14,.30),smoothstep(0.,.2,y)); c=mix(c,vec3(.045,.065,.17),smoothstep(.15,.6,y));
  /* 月と星 */
  float r=length(vec2(a-.42,e-.36)); c+=vec3(.10,.11,.16)*exp(-r*r*60.);
  if(r<.036) c=mix(vec3(.93,.91,.80),vec3(.74,.74,.72),step(.55,sin(a*150.)*sin(e*170.+1.)));
  vec2 g=floor(vec2(a,e)*46.), b=fract(vec2(a,e)*46.)-vec2(.3)-.4*vec2(h11(g.x+g.y*31.),h11(g.x*17.+g.y));
  if(e>.16 && h11(g.x*7.3+g.y*113.)>.86 && dot(b,b)<.016) c+=vec3(.45,.48,.6)*h11(g.x+g.y*7.);
  vec2 p=puff(a+.3,e,.17,.7,.03,11.,.7,3.4);
  if(p.x>0.) c=mix(vec3(.30,.24,.38),vec3(.13,.14,.29),smoothstep(.2,.8,p.y));
  /* 遠いビルの列。窓の灯りを散らす */
  for(int k=0;k<2;k++){
    float fk=float(k), w=.05-.012*fk, n=floor(a/w), u=fract(a/w), h=(.022+.095*pow(h11(n+fk*50.),2.2))*(1.-.35*fk)+.01;
    if(e<h && u>.06){
      c=mix(vec3(.17,.18,.32),vec3(.085,.10,.20),fk);
      vec2 q=vec2(floor(u*9.),floor(e*230.)); vec2 s=fract(vec2(u*9.,e*230.));
      if(h11(q.x+q.y*13.+n*7.)>.62 && s.x>.3 && s.y>.35) c=mix(vec3(.95,.74,.42),vec3(.62,.78,.92),step(.6,h11(n*3.+q.y)))*(.62+.2*fk);
    }
  }
  return c;
}
vec3 bank(float x,float y){ return vec3(.13,.14,.22)*(.9+.2*step(.5,fract(y*.5))); }
vec3 lit(vec3 c,vec3 p,int kind,float A){
  float l=max(c.r,max(c.g,c.b)), zz=fract((p.z+z)/40.)*40.-20.;
  vec3 amb=vec3(.46,.49,.66);
  if(kind==5) return mix(c*amb*1.1,c,smoothstep(.40,.62,l));
  if(kind==2){
    if(p.y<-12.){
      /* 湾: 対岸の灯りが縦に伸びて映る */
      float n=floor(A/.022), f=h11(n), k=smoothstep(.45,.9,l)*smoothstep(.55,.95,f)*smoothstep(30.,260.,p.z);
      return mix(vec3(.055,.085,.18),vec3(.14,.16,.30),l*smoothstep(10.,300.,p.z)+.1*l)+mix(vec3(.95,.62,.30),vec3(.35,.62,.85),step(.8,h11(n+5.)))*k*.8;
    }
    return mix(c*vec3(.42,.42,.58),c,smoothstep(.55,.75,l));
  }
  /* 街灯の下の明るい所と、自分の前照灯 */
  float pool=exp(-(zz*zz)/95.)*exp(-pow(max(0.,abs(p.x)-3.),2.)/22.)*exp(-pow(max(0.,p.y-1.),2.)/22.);
  float w=2.2+p.z*.12, dx=p.x-laneX, head_=exp(-dx*dx/(w*w))*smoothstep(1.,6.,p.z)*exp(-p.z/42.)*exp(-max(0.,p.y)/1.6);
  return min(c*(amb+vec3(.60,.46,.24)*pool+vec3(.80,.76,.62)*head_), vec3(1.));
}`;

export const CITY: Course = {
  sections: SECTIONS,
  reach: 460,
  haze: [620, 0.5],
  roads: [
    () => roadLevels(deck),
    () => roadLevels((x, y, n) => (Math.abs(x) < 5.4 ? deck(x, y, n) : [110 + n, 112 + n, 116 + n, 255])),
  ],
  fields: [
    /* 街路: 車の灯りと横断歩道 */
    () =>
      field(151, 8, (x, y) =>
        y > 56 && y < 72
          ? x % 24 < 2 && y > 60 && y < 63
            ? [255, 214, 140]
            : x % 32 < 2 && y > 66 && y < 69
              ? [240, 92, 74]
              : [84, 86, 96]
          : [98, 104, 108],
      ),
    () =>
      field(152, 26, (x, y) => {
        const a = (x / PX) * TAU,
          b = (y / PX) * TAU,
          s =
            Math.sin(b * 6 + 1.5 * Math.sin(a * 2)) +
            0.8 * Math.sin(b * 11 + 2.2 * Math.sin(a * 3 + 1)) +
            0.5 * Math.sin(b * 3 + a);
        return mix([70, 78, 92], [238, 242, 246], Math.max(0, Math.min(1, s * 0.34 + 0.3)));
      }),
    () => field(153, 10, (x, y) => (x % 64 < 2 || y % 64 < 2 ? [176, 170, 120] : [112, 114, 118])),
  ],
  props: [
    () => facade(0, [58, 66, 88], [250, 220, 158], 0.42, 161),
    () => facade(1, [44, 56, 80], [176, 214, 236], 0.5, 162),
    () => facade(2, [92, 84, 90], [252, 204, 134], 0.4, 163),
    () => gantry(),
    () => barrier(),
    () => neon(0),
    () => neon(1),
    () => neon(2),
    () => lamp([150, 158, 170], [255, 232, 176]),
    () => railing([206, 214, 224]),
    () => tunnelWall([206, 210, 206], [214, 150, 60]),
    () => concrete(),
    () => portal([150, 154, 162]),
    () => field(164, 0, () => [255, 206, 124]),
    () => pylon(),
    () => cable(),
    () => wheel(),
    () => crane(),
    () => containers(165),
    () => containers(167),
    () => tree(1, (c) => mul(c, 0.62)),
    () => field(168, 6, (_x, y) => mul([120, 128, 146], y < 40 ? 1.1 : 0.7)),
    () => billboard(2),
    () => field(169, 8, (x, y) => mul([176, 178, 182], x < 2 ? 0.6 : y < 14 ? 1.12 : y > 112 ? 0.7 : 0.94)),
    () =>
      new Pix(PX, 170, 5)
        .rect(6, 30, 116, 98, (x, y) =>
          mul([196, 200, 206], (1.1 - ((x - 40) / 116) ** 2 * 1.2) * (y % 24 < 2 ? 0.8 : 1)),
        )
        .oval(64, 30, 58, 9, [170, 176, 184])
        .levels(),
  ],
  build,
  look: LOOK,
};
