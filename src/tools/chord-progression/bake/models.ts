/**
 * バンドの楽器の形（tracer.ts の GLSL に足す距離関数）。長さは m、右が +X、上が +Y、手前が +Z。
 * 輪郭と部品の位置は実物に合わせ、小さい表示で見えない細部だけを省く。ここには材質・ドラム・マイクを置く
 */

import { brs } from './brass';
import { harp } from './harp';
import { ep, mar, org, pad, pf, vib } from './keyed';
import { bass, cgt, gtr, str } from './plucked';

/** 材質の番号と塗り。lp は部品の中の座標 */
const MAT = `
vec3 wood(vec3 c,vec2 q,float k){float g=vn(vec2(q.x*2.5,q.y*90.))*.6+vn(vec2(q.x*7.,q.y*260.))*.4;float w=sin(q.y*70.+vn(q*vec2(1.6,9.))*7.);return c*(1.-k*(.55*g+.18*w));}
void mat(float id,vec3 q,vec3 p,vec3 n,inout vec3 c,inout float ro,inout float me){
 int i=int(id+.5);
 if(i==11){c=vec3(.62,.63,.65);ro=.22;me=1.;}/* クロム */
 else if(i==12){c=vec3(.90,.58,.20);ro=.30;me=1.;float r=length(q.xz);c*=.9+.1*sin(r*520.);}/* シンバル */
 else if(i==13){c=vec3(.80,.55,.20);ro=.16;me=1.;}/* 真鍮 */
 else if(i==14){c=vec3(.074,.076,.090);ro=.24;}/* 黒い塗り */
 else if(i==15){c=vec3(.075,.077,.090);ro=.55;}/* 黒い布・ゴム */
 else if(i==16){c=vec3(.80,.78,.72);ro=.45;}/* 白鍵・打面 */
 else if(i==20){c=wood(vec3(.72,.42,.17),q.xy,.35);ro=.25;}/* 表板（スプルース）。plucked.ts の top が使う */
 else if(i==21){c=wood(vec3(.20,.088,.042),q.xy,.5);ro=.28;}/* 側板・マホガニー */
 else if(i==22){c=wood(vec3(.10,.052,.032),q.xy,.4);ro=.45;}/* 指板 */
 else if(i==23){c=wood(vec3(.52,.27,.10),q.xy,.45);ro=.35;}/* 明るい木 */
 else if(i==24){c=vec3(.02,.014,.01);ro=.9;}/* 穴の中 */
 else if(i==25){c=vec3(.86,.83,.74);ro=.4;}/* 縁の飾り */
 else if(i==45){c=vec3(.10,.022,.012);ro=.2;}/* べっ甲の板 */
 else if(i==46){c=wood(vec3(.70,.47,.22),q.yz,.2);ro=.5;}/* 駒 */
 else if(i==47){c=vec3(.24,.085,.030);ro=.25;}/* 弓の棹 */
 else if(i==26){c=wood(vec3(.25,.105,.046),q.zy,.5);ro=.3;}/* 台や枠の木 */
 else extra(i,q,p,n,c,ro,me);
}`;

export interface Model {
  /** 立体（scene の中身） */
  scene: string;
  /** 立体で使う関数 */
  fn?: string;
  /** 材質の足し */
  mat?: string;
  /** 見下ろす角 [°] */
  pitch?: number;
}

export const MODELS: Record<string, Model> = {
  drums: {
    fn: `
void drum(vec3 q,float r,float h){/* 上を向いた太鼓 */
 u(cy(q,r,h,.004),50.,q);u(cy(q-vec3(0,h,0),r*.97,.004,.002),16.,q);
 u(tory(q-vec3(0,h-.004,0),r+.004,.013),11.,q);u(tory(q+vec3(0,h-.006,0),r+.004,.013),11.,q);
 float a=atan(q.z,q.x),s=PI/4.;a=mod(a+s*.5,s)-s*.5;vec3 g=vec3(length(q.xz)*cos(a)-r-.006,q.y,length(q.xz)*sin(a));u(box(g,vec3(.006,h*.55,.008),.003),11.,q);}
void cymb(vec3 q,float r){float l=length(q.xz);float y=q.y+.10*l*l/r-.045*exp(-l*l*900.)*.8;u(max(abs(y)-.005,l-r)*.8,12.,q);u(cy(q-vec3(0,.03,0),.009,.02,.003),11.,q);}
void stand(vec3 p,vec3 b,float h){u(cap(p,b+vec3(0,.12,0),b+vec3(0,h,0),.014),11.,p);vec3 q=p-b;float a=atan(q.z,q.x),s=2.*PI/3.;a=mod(a+s*.5,s)-s*.5;float l=length(q.xz);vec3 g=vec3(l*cos(a),q.y,l*sin(a));u(cap(g,vec3(0,.22,0),vec3(.17,.01,0),.012),11.,p);}
`,
    scene: `
 vec3 k=p-vec3(0,.285,.10);
 u(cz(k,.27,.19,.004),50.,k.xzy);u(cz(k-vec3(0,0,.19),.262,.005,.002),51.,k);
 u(torz(k-vec3(0,0,.192),.273,.013),14.,k);u(torz(k+vec3(0,0,.19),.273,.013),14.,k);
 {float a=atan(k.y,k.x),s=PI/4.;a=mod(a,s)-s*.5;float l=length(k.xy);vec3 g=vec3(l*cos(a)-.278,l*sin(a),k.z-.12);u(box(g,vec3(.007,.009,.045),.003),11.,k);}
 u(cap(vec3(abs(k.x),k.yz),vec3(.22,-.12,.10),vec3(.34,-.28,.20),.008),11.,p);
 for(int i=0;i<2;i++){float s=i==0?-1.:1.;vec3 t=p-vec3(s*.182,.735,.06);t.yz*=rt(.32);t.xy*=rt(-s*.10);drum(t,.145,.085);}
 u(cap(p,vec3(0,.52,.04),vec3(0,.70,.04),.012),11.,p);u(cap(p,vec3(-.1,.69,.04),vec3(.1,.69,.04),.010),11.,p);
 {vec3 t=p-vec3(-.46,.36,-.02);drum(t,.19,.17);for(int i=0;i<3;i++){float a=2.1*float(i)+.5;vec2 e=.2*vec2(cos(a),sin(a));u(cap(t,vec3(e.x,.1,e.y),vec3(e.x*1.05,-.35,e.y*1.05),.008),11.,p);}}
 {vec3 t=p-vec3(.40,.53,-.12);drum(t,.165,.06);stand(p,vec3(.40,0,-.12),.36);for(int i=0;i<3;i++){float a=2.094*float(i)+.5;vec3 e=vec3(cos(a),0,sin(a));u(cap(t,vec3(0,-.18,0),e*.15+vec3(0,-.075,0),.008),11.,p);u(cap(t,e*.15+vec3(0,-.08,0),e*.172+vec3(0,-.045,0),.010),11.,p);}}
 stand(p,vec3(.66,0,.02),.86);{vec3 t=p-vec3(.66,.80,.02);cymb(t-vec3(0,.040,0),.175);t.y=-t.y;cymb(t-vec3(0,.022,0),.175);}u(cap(p,vec3(.66,.80,.02),vec3(.66,.95,.02),.006),11.,p);{vec3 t=p-vec3(.66,.03,-.09);t.yz*=rt(.25);u(box(t,vec3(.035,.008,.10),.004),11.,p);}
 stand(p,vec3(.52,0,-.42),1.00);{vec3 t=p-vec3(.50,1.01,-.36);t.xy*=rt(-.16);t.yz*=rt(.10);cymb(t,.215);}
 stand(p,vec3(-.60,0,-.38),.96);{vec3 t=p-vec3(-.58,.97,-.32);t.xy*=rt(.16);t.yz*=rt(.10);cymb(t,.25);}
`,
    mat: `
 if(i==50){c=mix(vec3(.30,.022,.02),vec3(.42,.04,.03),vn(q.xz*60.));ro=.22;}
 else if(i==51){float r=length(q.xy);c=vec3(.80,.77,.70);ro=.45;if(r>.205&&r<.215)c=vec3(.1);float e=abs(length(q.xy*vec2(1.,1.6))-.085);if(e<.007)c=vec3(.38,.03,.03);float l=length(q.xy-vec2(.13,-.13));if(l<.045)c=vec3(.02),ro=.9;}
`,
  },
  gtr,
  cgt,
  bass,
  str,
  pf,
  ep,
  org,
  pad,
  mar,
  vib,
  brs,
  harp,
  /* コーラス: 手で持つマイク。台は小さい表示で見えないので描かない */
  cho: {
    fn: `
void mic(vec3 q){u(length(q)-.068,80.,q);u(cy(q+vec3(0,.014,0),.0695,.006,.002),11.,q);u(cy(q+vec3(0,.066,0),.047,.010,.004),11.,q);
 u(rcap(q,vec3(0,-.095,0),vec3(0,-.350,0),.044,.028),81.,q);u(cy(q+vec3(0,.410,0),.0235,.045,.004),11.,q);u(cy(q+vec3(0,.462,0),.0135,.014,.003),14.,q);
 u(box(q-vec3(0,-.165,.038),vec3(.015,.030,.008),.004),14.,q);u(box(q-vec3(0,-.158,.046),vec3(.007,.013,.006),.003),11.,q);}`,
    mat: `
 if(i==81){c=vec3(.052,.055,.068);ro=.38;}
 else if(i==80){vec3 s=normalize(q);float a=atan(s.x,s.z)*3.5,b=asin(clamp(s.y,-1.,1.))*4.8;float g=step(.34,abs(fract(a+b)-.5)*2.)*step(.34,abs(fract(a-b)-.5)*2.);c=vec3(.74,.75,.77);ro=.4;me=.75;if(g>.5)c=vec3(.15),me=.3;}`,
    scene: `vec3 q=p;q.yz*=rt(PIT);q/=.88;
 {vec3 m=q;m.xy*=rt(.72);mic(m);}
 {vec3 a=vec3(-.310,-.353,0);for(int i=1;i<=24;i++){float t=float(i)/24.;vec3 b=vec3(-.310-.062*sin(t*3.1)+.46*t*t,-.353-.085*sin(t*3.5),.0);u(cap(q,a,b,.0082),81.,q);a=b;}}R.x*=.88;`,
  },
};

/** 見下ろす角の既定 [°] */
const PITCH = 22;
export const pitchOf = (m: Model): number => m.pitch ?? PITCH;
export const source = (m: Model): string => `
#define PIT ${((pitchOf(m) * Math.PI) / 180).toFixed(5)}
void extra(int i,vec3 q,vec3 p,vec3 n,inout vec3 c,inout float ro,inout float me);
${MAT}
${m.fn ?? ''}
void extra(int i,vec3 q,vec3 p,vec3 n,inout vec3 c,inout float ro,inout float me){${m.mat ?? ''}}
void scene(vec3 p){${m.scene}}
`;
