/**
 * 弦楽器の形: アコースティックギター・クラシックギター・エレキベース・ヴァイオリン。
 * 楽器の中の座標は x が棹の先、y が低い弦の側、z が表板の外。長さは m で、比は実物に合わせる
 */
import { OUTLINE as VIOLIN } from '@lib/cards/shared/violin-shapes';
import type { Model } from './models';
import { mirror, mirrorBezier, num, type Pt, sdf, smooth } from './outline';

/**
 * 正面をカメラへ向けて斜めに置く。a は棹の上がる角 [rad]。
 * 傾けるのは楽器の軸のまわりだけにして（side は高い弦の側、end は胴の尻を見せる）、左右の輪郭をゆがませない
 */
const lay = (a: number, side: number, end: number) =>
  `vec3 q=p;q.yz*=rt(PIT);q.xy*=rt(${num(-a)});q.yz*=rt(${num(side)});q.xz*=rt(${num(end)});`;
/** 高い弦の側の横板が見える傾き [rad] */
const SIDE = 0.24;
const mm = (p: readonly Pt[]): Pt[] => p.map(([x, y]) => [x / 1000, y / 1000]);
const fret = (L: number, n: number) => L * (1 - 2 ** (-n / 12));

/** 指板の塗り: 弦長 L・ナットの位置 X のフレットと、位置のマーク */
const board = (id: number, L: number, X: number, last: number, dots: boolean, wood: string) => `
 if(i==${id}){c=wood(${wood},q.xy,.4);ro=.45;float t=${num(X)}-q.x,n=12.*log2(${num(L)}/max(${num(L)}-t,.01)),k=floor(n+.5),s=(${num(L)}-t)*.0578;
  if(k>.5&&k<${(last + 0.5).toFixed(1)}&&abs(n-k)*s<.0013)c=vec3(.66,.64,.58),ro=.3;
  ${dots ? `float m=floor(n)+1.;if((m==3.||m==5.||m==7.||m==9.||m==15.||m==17.)&&length(vec2((fract(n)-.5)*s,q.y))<.0042)c=vec3(.82,.80,.72);if(m==12.&&length(vec2((fract(n)-.5)*s,abs(q.y)-.012))<.0038)c=vec3(.82,.80,.72);` : ''}}`;

interface Acoustic {
  /** 胴の輪郭の半分 [mm]（棹とのつなぎ目から。src/tools/guitar/neck-art.ts と同じ寸法） */
  half: readonly Pt[];
  /** 弦長 [m]・胴とつながるフレット・最後のフレット */
  L: number;
  join: number;
  last: number;
  /** サウンドホールの半径と、棹の幅の半分（ナット・つなぎ目） */
  hole: number;
  nut: number;
  heel: number;
  classical: boolean;
}
function acoustic(o: Acoustic): Model {
  const nx = fret(o.L, o.join),
    sx = nx - o.L,
    end = nx - fret(o.L, o.last) - 0.008,
    hx = end - o.hole + 0.004,
    /* 弦の間隔の半分: ナットと駒 */
    [sn, sb] = o.classical ? [0.0215, 0.029] : [0.018, 0.027],
    C = o.classical,
    top = C ? 44 : 20,
    head: Pt[] = C
      ? [
          [0, 26],
          [12, 34],
          [60, 36],
          [165, 38],
          [182, 30],
          [190, 12],
        ]
      : [
          [0, 22],
          [14, 33],
          [60, 36],
          [165, 39],
          [180, 37],
          [186, 14],
        ],
    out = mirror([...head, [head[5][0], 0]]);
  let strings = '';
  for (let i = 0; i < 6; i++) {
    /* i = 0 が低い弦（y が正）。両端の弦がナットに近い糸巻きへ向かう */
    const u = 1 - i / 2.5,
      n = i < 3 ? i : 5 - i,
      s = i < 3 ? 1 : -1,
      px = nx + (C ? [0.055, 0.095, 0.135] : [0.045, 0.087, 0.129])[n],
      py = C ? s * (0.0195 - n * 0.002) : s * 0.021,
      r = [0.0015, 0.0014, 0.0012, 0.0011, 0.001, 0.001][i],
      id = C ? (i < 3 ? 11 : 25) : i < 4 ? 13 : 11,
      hz = (x: number) => -0.004 - (x - nx) * 0.25;
    strings += `u(cap(q,vec3(${num(sx)},${num(u * sb)},.0125),vec3(${num(nx)},${num(u * sn)},.0085),${r}),${id}.,q);u(cap(q,vec3(${num(nx)},${num(u * sn)},.0085),vec3(${num(px)},${num(py)},${num(hz(px) + (C ? 0 : 0.012))}),${r}),${id}.,q);`;
  }
  return {
    fn:
      sdf(
        'body',
        mirrorBezier(o.half, 9).map(([x, y]): Pt => [-x / 1000, y / 1000]),
      ) + sdf('head', mm(out)),
    mat: `
 if(i==44){c=wood(vec3(.50,.150,.036),q.xy,.3);ro=.22;}
 else if(i==40){float a=atan(q.y,q.x-${num(hx)});c=mix(vec3(.30,.05,.02),vec3(.78,.66,.40),step(.5,fract(a*16.)));ro=.4;}${board(41, o.L, nx, o.last, !C, C ? 'vec3(.045,.028,.022)' : 'vec3(.085,.045,.03)')}`,
    scene: `${lay(0.8, SIDE, 0)}
 float b=body(q.xy),h=length(q.xy-vec2(${num(hx)},0.)),tp=step(-.007,q.z);
 {float d=max(ext(b,q.z+.05,.05,.006),-max(h-${num(o.hole)},-.03-q.z));
  float id=b>-.005&&q.z>-.012?25.:tp>.5?(${
    C
      ? `h<${num(o.hole + 0.023)}&&h>${num(o.hole + 0.007)}?40.`
      : `abs(h-${num(o.hole + 0.008)})<.0022||abs(h-${num(o.hole + 0.016)})<.0015?14.`
  }:h<${num(o.hole + 0.002)}?24.:${top}.):h<${num(o.hole + 0.002)}?24.:21.;u(d,id,q);}
 float w=mix(${num(o.heel)},${num(o.nut)},clamp(q.x/${num(nx)},-.4,1.));
 {vec2 e=vec2(abs(q.x-${num((end + nx) / 2)})-${num((nx - end) / 2)},abs(q.y)-w);u(ext(max(e.x,e.y),q.z-.003,.003,.001),41.,q);}/* 指板 */
 u(box(q-vec3(${num(nx / 2 + 0.004)},0,-.010),vec3(${num(nx / 2 + 0.012)},w*.96,.011),.010),${C ? '21' : '26'}.,q.xyz);
 u(box(q-vec3(.006,0,-.045),vec3(.012,.020,.045),.008),21.,q);/* 棹のかかと */
 u(box(q-vec3(${num(nx)},0,.003),vec3(.0025,${num(o.nut)},.006),.001),25.,q);/* ナット */
 {vec3 g=q-vec3(${num(nx)},0,-.004);g.xz*=rt(.245);float d=ext(head(g.xy),g.z+.007,.007,.002);${
   C ? `d=max(d,-box(vec3(g.x-.098,abs(g.y)-.0185,g.z),vec3(.062,.0085,.1),.006));` : ''
 }u(d,21.,g);
  for(int i=0;i<3;i++){float x=${C ? '.055+.040' : '.045+.042'}*float(i);vec3 t=vec3(g.x-x,abs(g.y),g.z);
   ${
     C
       ? `u(cap(t,vec3(0,.008,-.004),vec3(0,.029,-.004),.0048),25.,g);u(cap(t,vec3(0,.0405,-.006),vec3(0,.0405,-.026),.0028),13.,g);u(box(t-vec3(0,.0415,-.034),vec3(.0085,.0055,.0095),.004),25.,g);`
       : `u(cz(t-vec3(0,.021,.005),.0045,.008,.001),11.,g);u(cap(t,vec3(0,.036,-.010),vec3(0,.050,-.010),.0028),11.,g);u(box(t-vec3(0,.056,-.010),vec3(.0095,.0075,.0045),.004),11.,g);`
   }}}
 ${
   C
     ? `u(box(q-vec3(${num(sx - 0.006)},0,.002),vec3(.014,.095,.0025),.001),22.,q);u(box(q-vec3(${num(sx - 0.008)},0,.005),vec3(.014,.041,.005),.002),22.,q);u(box(q-vec3(${num(sx - 0.018)},0,.0105),vec3(.002,.040,.001),.0005),25.,q);`
     : `{vec2 e=q.xy-vec2(${num(sx - 0.006)},0.);float d=smin(box2(e,vec2(.013,.078),.006),box2(e-vec2(-.011,0),vec2(.012,.030),.010),.02);u(ext(d,q.z-.004,.004,.002),22.,q);}
  for(int i=0;i<6;i++)u(length((q-vec3(${num(sx - 0.013)},(float(i)-2.5)*.0108,.009))*vec3(1,1,1.4))-.0032,25.,q);
  {vec2 e=q.xy-vec2(${num(hx)},0.);float d=smin(length(e-vec2(-.006,-.058))-.040,length(e-vec2(-.062,-.092))-.036,.05);d=max(max(d,${num(o.hole + 0.02)}-length(e)),q.y+.034);u(ext(d,q.z-.0008,.0010,.0004),45.,q);}`
 }
 u(box(q-vec3(${num(sx)},0,.008),vec3(.0016,${C ? '.040' : '.036'},.0045),.001),25.,q);/* サドル */
 ${strings}`,
  };
}

/** 胴の寸法はギターのページと同じ: クラシックは Hauser 型、アコースティックはドレッドノート */
export const gtr = acoustic({
  half: [
    [0, 28],
    [0, 112],
    [24, 146],
    [82, 146],
    [125, 146],
    [162, 136.5],
    [198, 136.5],
    [259, 136.5],
    [282, 198.5],
    [365, 198.5],
    [455, 198.5],
    [508, 130],
    [508, 0],
  ],
  L: 0.645,
  join: 14,
  last: 20,
  hole: 0.0508,
  nut: 0.0215,
  heel: 0.028,
  classical: false,
});
export const cgt = acoustic({
  half: [
    [0, 28],
    [0, 88],
    [38, 136.5],
    [92, 136.5],
    [132, 136.5],
    [156, 117.5],
    [192, 117.5],
    [250, 117.5],
    [272, 184],
    [352, 184],
    [440, 184],
    [483, 110],
    [483, 0],
  ],
  L: 0.65,
  join: 12,
  last: 19,
  hole: 0.0425,
  nut: 0.026,
  heel: 0.031,
  classical: true,
});

/* ---------- エレキベース。原点はブリッジのサドル、弦長 864 mm ---------- */
const BASS_BODY: readonly Pt[] = [
    [262, 33],
    [326, 33],
    [334, 52],
    [358, 68],
    [390, 80],
    [419, 92],
    [436, 110],
    [434, 133],
    [412, 149],
    [374, 156],
    [330, 154],
    [280, 145],
    [230, 134],
    [180, 132],
    [130, 138],
    [80, 150],
    [30, 161],
    [-25, 160],
    [-72, 138],
    [-101, 92],
    [-111, 25],
    [-108, -45],
    [-90, -108],
    [-52, -150],
    [0, -168],
    [50, -164],
    [98, -146],
    [142, -133],
    [186, -129],
    [230, -133],
    [270, -143],
    [304, -149],
    [331, -143],
    [342, -124],
    [333, -102],
    [309, -81],
    [286, -63],
    [272, -48],
    [262, -33],
  ],
  BASS_GUARD: readonly Pt[] = [
    [262, -33],
    [262, 33],
    [300, 36],
    [306, 60],
    [282, 88],
    [240, 96],
    [205, 84],
    [160, 58],
    [128, 48],
    [118, 20],
    [112, -30],
    [90, -62],
    [40, -78],
    [6, -96],
    [2, -122],
    [30, -138],
    [80, -127],
    [130, -108],
    [185, -98],
    [235, -103],
    [262, -94],
    [270, -66],
  ],
  BASS_HEAD: readonly Pt[] = [
    [860, 21],
    [884, 24],
    [896, 40],
    [912, 50],
    [960, 52],
    [1020, 55],
    [1062, 52],
    [1082, 34],
    [1076, 10],
    [1052, -6],
    [1012, -14],
    [955, -22],
    [908, -27],
    [882, -23],
    [860, -21],
  ];
const BN = 0.864;
export const bass: Model = {
  fn:
    sdf('body', mm(smooth(BASS_BODY, 4, [0, 1, BASS_BODY.length - 1]))) +
    sdf('guard', mm(smooth(BASS_GUARD, 4, [0, 1]))) +
    sdf('head', mm(smooth(BASS_HEAD, 4, [0, BASS_HEAD.length - 1]))),
  mat: `
 if(i==42){float d=-body(q.xy);c=mix(vec3(.045,.010,.006),vec3(.70,.31,.055),smoothstep(.012,.075,d));c=wood(c,q.xy,.2);ro=.16;}${board(43, BN, BN, 20, true, 'vec3(.10,.050,.030)')}`,
  scene: `${lay(0.82, SIDE, 0)}
 u(ext(body(q.xy),q.z+.022,.022,.010),42.,q);
 {float d=guard(q.xy);if(q.z>-.01)u(ext(d,q.z-.001,.0015,.0006),d>-.0025?15.:25.,q);}
 float w=mix(.031,.021,clamp((q.x-.27)/.594,0.,1.));
 {vec2 e=vec2(abs(q.x-.5635)-.3005,abs(q.y)-w);u(ext(max(e.x,e.y),q.z-.012,.004,.0015),43.,q);}
 u(box(q-vec3(.565,0,-.001),vec3(.300,w*.98,.011),.009),23.,q);
 u(box(q-vec3(.864,0,.013),vec3(.002,.021,.006),.001),25.,q);
 u(ext(head(q.xy),q.z+.004,.0075,.003),23.,q);
 /* 糸巻き: 低い弦の側に 4 つ並ぶ */
 for(int i=0;i<4;i++){float x=.912+.043*float(i);u(cz(q-vec3(x,.024+.002*float(i),.008),.0065,.010,.001),11.,q);
  u(cap(q,vec3(x,.045,-.010),vec3(x,.070,-.010),.004),11.,q);u(box(q-vec3(x,.080,-.010),vec3(.015,.011,.004),.004),11.,q);}
 /* ピックアップ: 2 弦ずつ前後にずれる */
 u(box(q-vec3(.170,.021,.008),vec3(.014,.026,.009),.003),14.,q);u(box(q-vec3(.142,-.024,.008),vec3(.014,.026,.009),.003),14.,q);
 u(box(q-vec3(-.012,0,.002),vec3(.030,.041,.002),.001),11.,q);u(box(q-vec3(-.040,0,.006),vec3(.003,.041,.006),.001),11.,q);
 for(int i=0;i<4;i++){float y=(1.5-float(i))*.019;u(box(q-vec3(-.012,y,.010),vec3(.018,.0075,.005),.002),11.,q);
  float n=(1.5-float(i))*.0100,r=.0026-.0003*float(i),x=.912+.043*float(i);
  u(cap(q,vec3(-.038,y,.012),vec3(.864,n,.0195),r),11.,q);u(cap(q,vec3(.864,n,.0195),vec3(x,.020+.002*float(i),.010),r),11.,q);}
 u(cz(q-vec3(.085,-.098,.010),.011,.010,.002),11.,q);u(cz(q-vec3(.040,-.112,.010),.011,.010,.002),11.,q);`,
};

/* ---------- ヴァイオリン。原点は駒、寸法はヴァイオリンのページと同じ ---------- */
const VH = mirror(VIOLIN.map(([m, h]): Pt => [(197 - m) / 1000, h / 1000])),
  /* C 字の上下の角 */
  VC = [11, 12, 19, 20],
  VN = smooth(VH, 4, [...VC, ...VC.map((i) => VH.length - i)]);
export const str: Model = {
  fn: `${sdf('body', VN)}
vec2 fs(float t){float k=2.*t-1.;return vec2(-.0320*k,.0365+.0035*k+.0065*k*k*k);}
/* f 字孔: 上の目は中心寄り、下の目は外寄り */
float fhole(vec2 p){p.y=abs(p.y);float d=min(length(p-vec2(.0285,.0215))-.0040,length(p-vec2(-.0290,.0520))-.0050);
 for(int i=0;i<16;i++){float t=float(i)/16.,u=t+1./16.;
  vec2 a=fs(t),b=fs(u);
  vec2 e=b-a,w=p-a;float h=clamp(dot(w,e)/dot(e,e),0.,1.);d=min(d,length(w-e*h)-.0026*sin(PI*mix(t,u,h))-.0008);}
 {vec2 g=p-vec2(.0285,.0275);d=min(d,max(abs(length(g*vec2(.80,1.))-.0062)-.0012,-g.x-.002));g=p-vec2(-.0290,.0455);d=min(d,max(abs(length(g*vec2(.80,1.))-.0062)-.0012,g.x-.002));}
 return min(d,max(abs(p.x)-.0008,abs(p.y-.0365)-.0062));}`,
  mat: `
 if(i==70){float d=-body(q.xy);c=wood(mix(vec3(.38,.095,.018),vec3(.60,.215,.050),smoothstep(0.,.05,d)),q.xy,.3);ro=.17;if(abs(d-.0048)<.0009)c=vec3(.03,.012,.008);if(fhole(q.xy)<0.)c=vec3(.006),ro=.8;}`,
  scene: `${lay(0.86, SIDE, 0.22)}
 {float b=body(q.xy),dm=.014*smoothstep(-.002,-.055,b);u(ext(b,q.z+.016-dm*.5,.018+dm*.5,.004)*.85,q.z>-.002?70.:21.,q);}
 /* 棹・糸巻き箱・渦巻き */
 u(box(q-vec3(.262,0,.012),vec3(.075,.0125,.010),.008),21.,q);
 {float t=clamp((q.x-.33)/.08,0.,1.);float bx=box(q-vec3(.370,0,.007-.005*t),vec3(.042,mix(.0125,.0085,t),mix(.012,.008,t)),.002);u(max(bx,-box(q-vec3(.368,0,.016),vec3(.032,mix(.0075,.004,t),.012),.001)),21.,q);}
 {vec3 s=q-vec3(.420,0,-.004);float r=length(s.xz);u(cy(s,.0165,.0085,.003),21.,q);u(cy(s,.0110,.0135,.003),21.,q);u(cy(s,.0058,.0190,.002),21.,q);}
 for(int i=0;i<4;i++){float s=(i&1)==0?1.:-1.,x=.345+.0155*float(i);u(cap(q,vec3(x,-s*.012,.007),vec3(x,s*.028,.007),.0032),15.,q);u(ell(q-vec3(x,s*.039,.007),vec3(.0105,.0125,.0050)),15.,q);}
 /* 指板・ナット・テールピース */
 {float w=mix(.0210,.0120,clamp((q.x-.058)/.27,0.,1.)),z=mix(.0340,.0220,clamp((q.x-.058)/.27,0.,1.))-q.y*q.y*9.;vec2 e=vec2(abs(q.x-.193)-.135,abs(q.y)-w);u(ext(max(e.x,e.y),q.z-z+.004,.004,.001)*.9,14.,q);}
 u(box(q-vec3(.3295,0,.0225),vec3(.002,.0122,.004),.001),25.,q);
 {float t=clamp((-.047-q.x)/.10,0.,1.);vec2 e=vec2(abs(q.x+.097)-.050,abs(q.y)-mix(.0210,.0105,t));u(ext(max(e.x,e.y),q.z-mix(.029,.020,t)+q.y*q.y*12.,.0035,.002)*.9,14.,q);}
 u(cap(q,vec3(-.146,0,.016),vec3(-.160,0,.004),.0030),14.,q);u(length(q-vec3(-.163,0,-.014))-.0055,14.,q);
 /* 駒: 足の間と両わきをくりぬいた板 */
 {vec2 e=q.yz-vec2(0.,.014);float top=.0205-e.x*e.x*14.,d=max(abs(e.x)-.0225+.10*max(e.y,0.),max(e.y-top,-e.y));d=max(d,-(length(e-vec2(0.,-.001))-.0085));d=max(d,-(length(vec2(abs(e.x)-.0205,e.y-.0095))-.0052));u(max(abs(q.x)-.0036,d)*.8,46.,q);}
 for(int i=0;i<4;i++){float s=1.5-float(i),y=s*.0113,z=.0355-y*y*14.;u(cap(q,vec3(-.052,s*.0095,.031),vec3(0,y,z),.0010),11.,q);u(cap(q,vec3(0,y,z),vec3(.329,s*.0055,.0275),.0010),11.,q);u(cap(q,vec3(.329,s*.0055,.0275),vec3(.347+.0155*float(i),0.,.012),.0010),11.,q);}
 /* 弓: 駒と f 字孔にかからないように、胴の後ろを通す */
 {vec3 b=p;b.yz*=rt(PIT);b-=vec3(.045,.060,-.075);b.xy*=rt(.72);b.x+=.36;
  for(int i=0;i<8;i++){float a=float(i)/8.,c=a+.125;u(cap(b,vec3(a*.73,.026-.016*4.*a*(1.-a),0),vec3(c*.73,.026-.016*4.*c*(1.-c),0),.0047),47.,b);}
  u(box(b-vec3(.385,-.0005,0),vec3(.335,.0016,.0050),.0005),25.,b);
  u(box(b-vec3(.040,.010,0),vec3(.024,.011,.0060),.003),14.,b);u(cap(b,vec3(-.020,.026,0),vec3(-.002,.026,0),.0055),11.,b);
  u(box(b-vec3(.727,.012,0),vec3(.006,.015,.0050),.003),47.,b);}`,
};
