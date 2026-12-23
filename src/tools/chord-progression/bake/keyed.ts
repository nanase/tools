/**
 * 鍵盤のある楽器と、板の並ぶ打楽器の形。長さは m。
 * 弾く人は −z の側にいて +z を向く（高い音が −x）。白鍵の幅は 23.5 mm、黒鍵は 2 つ・3 つの並び
 */
import type { Model } from './models';
import { num, type Pt, sdf, smooth } from './outline';

/** 白鍵の幅 [m] */
const KW = 0.0235;
/**
 * 鍵盤: 手前の縁の中央が原点。n は白鍵の数、st はいちばん低い白鍵（A が 0、C が 2、E が 4）、w は白鍵の幅。
 * 黒鍵は、低い側の白鍵が A・C・D・F・G のすき間にだけ置く
 */
const KEYS = `
float black(float k){float m=mod(k,7.);return m==1.||m==4.?0.:1.;}/* B と E の上には黒鍵がない */
void keys(vec3 q,float n,float st,float w){float W=n*w*.5;
 u(box(q-vec3(0,-.010,.075),vec3(W,.010,.075),.002),60.,vec3((W-q.x)/w,q.yz));
 float k=clamp(floor((W-q.x)/w+.5),1.,n-1.);
 for(float j=-1.;j<2.;j++){float m=k+j;if(m<1.||m>n-1.||black(st+m-1.)<.5)continue;
  u(box(q-vec3(W-m*w,.006,.1025),vec3(w*.26,.012,.0475),.002),14.,q);}}
`;
const KEYS_MAT = `
 if(i==60){c=vec3(.82,.80,.74);ro=.3;float f=abs(fract(q.x+.5)-.5);if(f<.055)c=vec3(.16);}`;
/** 弾く人の側から見て、a だけ横へ回った向き */
const from = (a: number) => `vec3 q=p;q.xz*=rt(${num(a)});`;

/* ---------- グランドピアノ: 長さ 1.86・幅 1.49・高さ 1.01 m ---------- */
/** 上から見た胴の輪郭（x は低い音の側が正、y は奥行き）。低い側はまっすぐ、高い側は S 字に曲がる */
const CASE: readonly Pt[] = [
  [0.745, 0.0],
  [0.745, 0.5],
  [0.745, 1.0],
  [0.745, 1.48],
  [0.725, 1.68],
  [0.65, 1.81],
  [0.52, 1.86],
  [0.38, 1.83],
  [0.27, 1.73],
  [0.18, 1.56],
  [0.06, 1.35],
  [-0.12, 1.16],
  [-0.35, 1.03],
  [-0.56, 0.93],
  [-0.69, 0.81],
  [-0.742, 0.65],
  [-0.745, 0.45],
  [-0.745, 0.0],
];
const RIM = smooth(CASE, 4, [0, 3, CASE.length - 1]);
/** 響板の側から見たふたの開く角 [rad] */
const LID = 0.8;
export const pf: Model = {
  pitch: 21,
  fn: `${KEYS}${sdf('rim', RIM)}
void piano(vec3 q){float d=rim(q.xz);
 /* 胴: 中をくりぬき、響板を敷く */
 {float s=ext(d,q.y-.845,.145,.006);s=max(s,-max(d+.030,.900-q.y));s=max(s,-box(q-vec3(0,.90,.02),vec3(.690,.19,.24),.004));u(s,d<-.028&&q.y<.905&&q.z>.25?61.:14.,q);}
 /* 鍵盤とその左右・奥の板 */
 u(box(q-vec3(0,.690,.10),vec3(.69,.022,.16),.004),14.,q);keys(q-vec3(0,.735,-.005),52.,0.,${KW});
 u(box(q-vec3(0,.725,.0),vec3(.69,.012,.006),.002),14.,q);
 u(box(vec3(abs(q.x)-.650,q.y-.730,q.z-.07),vec3(.036,.022,.085),.005),14.,q);
 {vec3 m=q-vec3(0,.815,.165);m.yz*=rt(-.18);u(box(m,vec3(.690,.080,.010),.006),14.,q);}
 u(box(q-vec3(0,.90,.215),vec3(.690,.012,.045),.003),14.,q);
 /* 鉄骨の支柱とダンパー */
 for(int i=0;i<4;i++){float x=.52-.30*float(i);vec3 a=vec3(x,.925,.42),b=vec3(x+.10-.02*float(i),.925,i==0?1.60:i==1?1.42:i==2?1.02:.86);u(cap(q,a,b,.013),77.,q);}
 u(box(q-vec3(-.03,.935,.50),vec3(.60,.010,.016),.004),14.,q);
 /* 譜面台 */
 {vec3 m=q-vec3(0,1.03,.335);m.yz*=rt(-.30);u(box(m,vec3(.34,.105,.007),.004),14.,q);}
 /* ふた: 低い側のちょうつがいで開く。手前の板は折り返して重ねる */
 {vec3 l=q-vec3(.745,.998,0);l.xy*=rt(${LID});float e=rim(vec2(l.x+.745,l.z))-.006;u(ext(max(e,.43-l.z),l.y,.010,.004),14.,q);u(ext(max(e+.004,max(.44-l.z,l.z-.86)),l.y-.021,.009,.004),14.,q);}
 {float x=-.52;vec2 g=vec2(cos(${LID}),sin(${LID}))*1.12;u(cap(q,vec3(x,.98,.80),vec3(.745-g.x,.99+g.y,.80),.011),14.,q);}
 /* 脚 3 本とペダル */
 for(int i=0;i<3;i++){vec3 g=i==0?vec3(-.60,0,.27):i==1?vec3(.60,0,.27):vec3(.44,0,1.52);vec3 e=q-g;float t=clamp((.70-e.y)/.60,0.,1.);u(box(e-vec3(0,.40,0),vec3(vec2(mix(.062,.040,t)),.30).xzy,.008)*.95,14.,q);u(cz(e-vec3(0,.045,0),.040,.014,.004),13.,q);u(cap(e,vec3(0,.05,0),vec3(0,.12,0),.018),13.,q);}
 u(box(vec3(abs(q.x)-.075,q.y-.40,q.z-.30),vec3(.012,.30,.014),.004),14.,q);u(box(q-vec3(0,.12,.29),vec3(.13,.035,.045),.010),14.,q);
 for(int i=0;i<3;i++)u(box(q-vec3((float(i)-1.)*.070,.095,.21),vec3(.016,.006,.050),.004),13.,q);
}`,
  mat: `${KEYS_MAT}
 if(i==61){/* 手前は鉄骨とピンの板、奥は響板。弦は低い側ほど斜めに走る */
  float g=smoothstep(.0,.012,q.z-.44);c=mix(vec3(.80,.52,.16),vec3(.66,.38,.13),g);ro=.35;me=mix(.75,.15,g);
  float s=q.x-(q.z-.45)*.16*step(-.1,q.x);float f=abs(fract(s*34.)-.5);if(f<.17&&q.z>.30)c=mix(c,vec3(.80,.76,.66),.75),me=.6;}
 else if(i==77){c=vec3(.80,.52,.16);ro=.3;me=.75;}`,
  scene: `${from(2.0)}piano(q);`,
};

/* ---------- エレクトリックピアノ: 73 鍵（白鍵 43、E から E） ---------- */
export const ep: Model = {
  pitch: 30,
  fn: KEYS,
  mat: `${KEYS_MAT}
 if(i==62){c=vec3(.60,.61,.63);ro=.25;me=1.;}`,
  scene: `${from(2.78)}
 u(box(q-vec3(0,.690,.29),vec3(.575,.055,.285),.014),15.,q);
 keys(q-vec3(0,.765,.035),43.,4.,${KW});
 u(box(vec3(abs(q.x)-.541,q.y-.755,q.z-.11),vec3(.034,.030,.100),.008),15.,q);
 /* 丸みのある上のふた */
 {vec3 t=q-vec3(0,.745,.385);float d=smax(length(vec2(t.z/1.9,t.y))-.100,-t.y,.01);u(smax(max(d,abs(t.z)-.185)*.8,abs(t.x)-.572,.02),15.,q);}
 /* 鍵盤の奥のつまみの並ぶ板 */
 {vec3 t=q-vec3(0,.795,.196);t.yz*=rt(-.30);u(box(t,vec3(.505,.022,.005),.002),62.,q);for(int i=0;i<2;i++)u(cz(t-vec3(.44-.07*float(i),0,-.012),.0125,.010,.003),14.,q);}
 u(box(q-vec3(0,.690,.003),vec3(.572,.006,.004),.002),62.,q);
 for(int i=0;i<4;i++)u(length(q-vec3(i<2?-.57:.57,(i&1)==0?.645:.735,.012))-.013,62.,q);
 /* 取り外せる脚 4 本と、足で踏むペダル */
 for(int i=0;i<4;i++){float a=i<2?-1.:1.,b=(i&1)==0?0.:1.;vec3 h=vec3(a*.49,.64,.07+.43*b),f=vec3(a*.60,.02,b*.67-.05);u(cap(q,h,f,.0165),11.,q);u(cap(q,mix(h,f,.97),f,.021),15.,q);u(cy(q-h-vec3(0,-.005,0),.032,.012,.003),11.,q);}
 u(cap(vec3(abs(q.x),q.yz),vec3(0,.36,.33),vec3(.535,.36,.58),.010),11.,q);u(cap(vec3(abs(q.x),q.yz),vec3(0,.36,.33),vec3(.535,.36,.04),.010),11.,q);
 u(box(q-vec3(0,.018,.16),vec3(.055,.014,.085),.006),14.,q);u(cap(q,vec3(0,.035,.17),vec3(0,.64,.30),.007),11.,q);`,
};

/* ---------- パイプオルガン（小型）: 鍵盤 2 段、白鍵 32（C から F） ---------- */
const PIPES = Array.from({ length: 13 }, (_, i) => {
  const h = [1.12, 1.0, 0.89, 0.8, 0.88, 0.97, 1.06][Math.abs(i - 6)];
  return { x: (i - 6) * 0.095, r: 0.044 * (h / 1.12) ** 1.2, h };
});
export const org: Model = {
  pitch: 20,
  fn: `${KEYS}
/* 管: 円すいの足、横長の切れ込みの歌口（幅は円周の 1/4）、円筒の胴。y0 は足の先 */
void pipe(vec3 q,float r,float h){float m=.17,rr=length(q.xz);
 u(rcap(q,vec3(0,.012,0),vec3(0,m-r*.7,0),.009,r*.80)*.95,63.,q);
 float b=max(max(rr-r,abs(q.y-(m-r*.7+h)*.5)-(h-m+r*.7)*.5),min(r-.004-rr,q.y-h+.06));
 float w=r*.785;/* 歌口 */
 b=max(b,-max(q.z+r*.45,max(abs(q.x)-w,abs(q.y-m-.018)-w*.32)));u(b*.9,63.,q);
 u(box(q-vec3(0,m+.018,-r*.40),vec3(w,w*.36,.004),.001),24.,q);
 }`,
  mat: `${KEYS_MAT}
 if(i==63){c=vec3(.80,.80,.78);ro=.32;me=.45;}
 else if(i==78){c=wood(vec3(.27,.115,.048),q.yx,.5);ro=.32;}`,
  scene: `${from(2.86)}q/=.84;
 /* 台: 下の箱、鍵盤の張り出し、管を立てる棚 */
 u(box(q-vec3(0,.47,.42),vec3(.66,.47,.24),.010),78.,q);
 u(box(q-vec3(0,.965,.40),vec3(.70,.030,.275),.008),26.,q);u(box(q-vec3(0,.035,.41),vec3(.69,.035,.265),.008),26.,q);
 for(int i=0;i<2;i++)u(box(q-vec3(i==0?-.36:.36,.36,.178),vec3(.24,.24,.006),.004),23.,q);
 u(box(q-vec3(0,.665,.12),vec3(.62,.030,.15),.008),26.,q);
 u(box(vec3(abs(q.x)-.585,q.y-.35,q.z-.03),vec3(.030,.35,.045),.008),26.,q);
 keys(q-vec3(0,.720,-.015),32.,2.,${KW});u(box(q-vec3(0,.745,.165),vec3(.376,.045,.030),.003),26.,q);keys(q-vec3(0,.800,.075),32.,2.,${KW});
 u(box(vec3(abs(q.x)-.500,q.y-.780,q.z-.10),vec3(.118,.088,.110),.006),78.,q);
 /* つまみ: 鍵盤の左右に 2 列ずつ */
 {vec3 t=vec3(abs(q.x)-.500,q.y-.780,q.z+.018);t.x=abs(t.x)-.048;t.y=t.y-.050*clamp(floor(t.y/.050+.5),-1.,1.);u(cz(t,.0165,.014,.004),25.,t);}
 u(box(q-vec3(0,.905,.17),vec3(.376,.034,.018),.004),26.,q);
 /* 足で弾く鍵盤（C から 13 本と、奥の短い黒鍵） */
 {float k=clamp(floor(q.x/.058+.5),-6.,6.);u(box(q-vec3(k*.058,.045,-.02),vec3(.014,.014,.17),.004),23.,q.zyx);
  float j=floor(q.x/.058);if(j>-7.&&j<6.&&black(7.-j)>.5)u(box(q-vec3((j+.5)*.058,.070,.075),vec3(.012,.020,.075),.004)*.7,14.,q);}
 /* 管と、それを支える柱・上の飾り板 */
 ${PIPES.map(({ x, r, h }) => `pipe(q-vec3(${num(x)},.995,.36),${num(r)},${num(h)});`).join('')}
 u(box(vec3(abs(q.x)-.665,q.y-1.26,q.z-.40),vec3(.028,.27,.10),.006),26.,q);
 u(box(vec3(abs(q.x)-.665,q.y-1.545,q.z-.40),vec3(.045,.022,.12),.008),26.,q);
 u(box(q-vec3(0,1.50,.415),vec3(.645,.018,.012),.004),26.,q);R.x*=.84;`,
};

/* ---------- シンセサイザー: 37 鍵（白鍵 22、C から C） ---------- */
export const pad: Model = {
  pitch: 46,
  fn: KEYS,
  mat: `${KEYS_MAT}
 if(i==64){c=vec3(.050,.054,.066);ro=.4;}
 else if(i==79){c=vec3(.02,.16,.20);ro=.2;vec2 e=q.xy/vec2(.098,.030);if(max(abs(e.x),abs(e.y))>.93)c=vec3(.03);else if(abs(e.y-.55*sin(-e.x*7.))<.24)c=vec3(.45,1.3,1.25);}
 else if(i==65){c=wood(vec3(.36,.15,.055),q.zy,.4);ro=.35;}`,
  scene: `${from(2.84)}
 u(box(q-vec3(0,.030,.165),vec3(.300,.030,.165),.006),64.,q);
 keys(q-vec3(-.020,.074,.012),22.,2.,${KW});
 u(box(q-vec3(.268,.055,.085),vec3(.028,.012,.080),.004),64.,q);
 for(int i=0;i<2;i++)u(cx(q-vec3(.279-.024*float(i),.058,.085),.026,.0075,.003),15.,q);
 /* 奥の操作面: 手前へ傾けた板に、画面とつまみ */
 {vec3 t=q-vec3(0,.082,.255);t.yz*=rt(-.30);u(box(t,vec3(.300,.026,.082),.006),64.,t);
  u(box(t-vec3(-.02,.026,.004),vec3(.106,.004,.046),.003),14.,t);u(box(t-vec3(-.02,.029,.004),vec3(.098,.0025,.038),.001),79.,vec3(t.x+.02,(t.z-.004)*.79,0));
  for(int i=0;i<8;i++){float x=i<4?.275-.046*float(i):-.155-.040*float(i-4),z=0.;if(i<4){for(int j=0;j<2;j++){vec3 g=t-vec3(x-.002,.034,j==0?.036:-.030);u(cy(g,.0155,.012,.004),11.,t);u(box(g-vec3(0,.012,-.008),vec3(.0016,.002,.007),.001),14.,t);}}
   else{u(box(t-vec3(x+.002,.026,.004),vec3(.0035,.0015,.050),.001),24.,t);u(box(t-vec3(x+.002,.033,.026-.018*float((i*3)&3)),vec3(.011,.008,.008),.003),25.,t);}}}
 u(box(vec3(abs(q.x)-.314,q.y-.055,q.z-.170),vec3(.014,.058,.176),.006),65.,q);`,
};

/**
 * 板の並ぶ打楽器。白鍵にあたる板が手前、黒鍵にあたる板が奥で、低い音ほど板も共鳴管も長い。
 * n は手前の板の数、st はいちばん低い板（A が 0）、w は板の間隔、len は板の長さ [m]（どちらも低い側・高い側）、h は板の高さ
 */
interface Mallet {
  n: number;
  st: number;
  w: readonly [number, number];
  len: readonly [number, number];
  /** 演奏する面の高さと、奥の板を持ち上げる高さ */
  h: number;
  lift: number;
  bar: string;
  tube: string;
  frame: number;
  leg: number;
  extra: string;
}
const mallet = (o: Mallet): Model => {
  /* 低い側から k 本目までの幅の合計は a·k − b·k²（幅が 1 本ごとに同じだけ狭くなる） */
  const b = (o.w[0] - o.w[1]) / (2 * o.n - 2),
    a = o.w[0] + b;
  return {
    pitch: 27,
    fn: `
float black(float k){float m=mod(k,7.);return m==1.||m==4.?0.:1.;}
const float W=${num((o.n * (o.w[0] + o.w[1])) / 4)};
float at(float x){return clamp((x+W)/(2.*W),0.,1.);}/* 1 が低い側（x が正） */
float blen(float f){return mix(${num(o.len[1] / 2)},${num(o.len[0] / 2)},f);}
float edge(float k){return W-k*(${num(a)}-${num(b)}*k);}
void bars(vec3 q){float k0=floor((${num(a)}-sqrt(max(${num(a * a)}-${num(4 * b)}*(W-q.x),0.)))/${num(2 * b)});
 for(float j=-1.;j<2.;j++){float k=clamp(k0+j,0.,${num(o.n - 1)}),x=(edge(k)+edge(k+1.))*.5,w=edge(k)-edge(k+1.),f=at(x),L=blen(f);
  u(box(q-vec3(x,${num(o.h)},-L-.006),vec3(w*.45,.0095,L),.003),66.,q);
  float a=(k+.5)/${num(o.n)}*2.-1.,h=.16+.11*a*a+.07*f;/* 手前の管は、両端が長い弓なりに見せる飾り */
  u(cy(q-vec3(x,${num(o.h - 0.035)}-h,-L-.006),w*.38,h,.003),67.,q);
  if(k<${num(o.n - 1)}&&black(${num(o.st)}+k)>.5){float X=edge(k+1.),g=at(X),M=blen(g)*.93;
   u(box(q-vec3(X,${num(o.h + o.lift)},M+${o.lift > 0 ? '-.010' : '.006'}),vec3(w*.45,.0095,M),.003),66.,q);
   u(cy(q-vec3(X,${num(o.h - 0.035)}-.10-.13*g,M),w*.38,.10+.13*g,.003),67.,q);}}}`,
    mat: `
 if(i==66){${o.bar}}
 else if(i==67){${o.tube}}`,
    scene: `${from(2.78)}bars(q);
 /* 板を載せる桟: 低い側ほど間が広い */
 for(int i=0;i<4;i++){float s=i<2?-1.:1.,t=(i&1)==0?.45:1.6;vec3 a=vec3(-W-.03,${num(o.h - 0.028)},s*t*${num(o.len[1] / 2)}),b=vec3(W+.03,${num(o.h - 0.028)},s*t*${num(o.len[0] / 2)});
  if(s>0.)a.y+=${num(o.lift)},b.y+=${num(o.lift)};vec3 e=b-a;float h=clamp((q.x-a.x)/e.x,0.,1.);vec3 g=q-(a+e*h);u(box(vec3(max(abs(q.x)-W-.03,0.),g.yz),vec3(.01,.014,.009),.003),${o.frame}.,q);}
 /* 両端の枠と脚・車輪 */
 for(int i=0;i<2;i++){float s=i==0?-1.:1.,z=(i==0?${num(o.len[1])}:${num(o.len[0])})*.93;vec3 e=q-vec3(s*(W+.045),0,0);
  u(box(e-vec3(0,${num(o.h - 0.045)},0),vec3(.016,.045,z),.006),${o.frame}.,q.zyx);
  for(int j=0;j<2;j++){vec3 g=vec3(e.x,e.y,(j==0?e.z:-e.z)-z*.80);u(box(g-vec3(0,${num(o.h / 2)},0),vec3(.015,${num(o.h / 2 - 0.07)},.022),.005),${o.leg}.,q.yxz);u(cx(g-vec3(0,.036,0),.036,.012,.004),14.,q);}
  u(box(e-vec3(0,.16,0),vec3(.014,.022,z*.80),.005),${o.leg}.,q.zyx);}
 u(box(q-vec3(0,.16,0),vec3(W+.045,.020,.014),.005),${o.leg}.,q);
 ${o.extra}`,
  };
};
/** マリンバ: 4.3 オクターブ（A2〜C7、手前の板 31）、木の板。奥の列は手前の列より高く、板の端が重なる */
export const mar = mallet({
  n: 31,
  st: 0,
  w: [0.07, 0.05],
  len: [0.42, 0.19],
  h: 0.9,
  lift: 0.032,
  bar: 'c=wood(vec3(.29,.095,.045),q.zx,.45);ro=.3;',
  tube: 'c=vec3(.84,.60,.26);ro=.32;me=.55;',
  frame: 26,
  leg: 26,
  extra: '',
});
/** ビブラフォン: 3 オクターブ（F3〜F6、手前の板 22）、金属の板。2 列の高さがそろい、ダンパーと足のペダルがある */
export const vib = mallet({
  n: 22,
  st: 5,
  w: [0.066, 0.052],
  len: [0.37, 0.19],
  h: 0.84,
  lift: 0,
  bar: 'c=vec3(.80,.82,.86);ro=.30;me=.7;',
  tube: 'c=vec3(.70,.71,.74);ro=.30;me=.6;',
  frame: 14,
  leg: 11,
  extra: `/* 2 列の間を通る黒いダンパー、それを下げる棒、足で踏むペダル */
 u(box(q-vec3(0,.832,0),vec3(W,.010,.016),.004),15.,q);
 u(cap(q,vec3(0,.12,-.10),vec3(0,.80,0),.009),11.,q);u(box(q-vec3(0,.085,-.25),vec3(.125,.012,.085),.006),14.,q);u(box(q-vec3(0,.100,-.25),vec3(.110,.004,.070),.003),15.,q);u(cap(q,vec3(0,.09,-.18),vec3(0,.16,0),.012),11.,q);
 /* 共鳴管の羽根を回すモーター */
 u(box(q-vec3(-W-.02,.80,.16),vec3(.060,.055,.060),.008),14.,q);u(cx(q-vec3(-W+.045,.80,.16),.034,.006,.002),11.,q);`,
});
