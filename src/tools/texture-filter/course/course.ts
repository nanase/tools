/** 1 周のコースの決まり: 区間・テクスチャ・道ばたの物・空と光の式。DOM に依存しない */
import { lcgAnsiC31Step } from '@lib/num/rng';
import type { Mesh } from './mesh';
import { Pix, type RGB } from './paint';

/** 道の片側: 外の面の層・一段下がる深さ [m]（0 は平ら）・下がり始める横の位置 [m] */
export type Side = readonly [layer: number, drop: number, edge: number];
export interface Section {
  /** 長さ [m]（20 の倍数） */
  len: number;
  /** 路面の層と、明るさ（トンネルの中は暗い） */
  road: number;
  dim?: number;
  l: Side;
  r: Side;
}
export type Levels = readonly Uint8ClampedArray[];
/** 1 枚の絵のミップマップの組を作る */
export type Paint = () => Levels;
export interface Course {
  sections: readonly Section[];
  /** 物を描く遠さ [m]・かすみの距離 [m] と濃さ */
  reach: number;
  haze: readonly [number, number];
  /** 層ごとに絵を作る関数。区切りながら作れるよう、呼ぶまで描かない。roads の先頭は出だしの区間の路面 */
  roads: readonly Paint[];
  fields: readonly Paint[];
  props: readonly Paint[];
  /** 道ばたの物を m に、消せる木を trees に並べる */
  build(m: Mesh, trees: Mesh): void;
  look: string;
}
export const lengthOf = (c: Course): number => c.sections.reduce((a, s) => a + s.len, 0);
/** 区間の始まり [m] */
export const startsOf = (c: Course): number[] => {
  let z = 0;
  return c.sections.map((s) => {
    const a = z;
    z += s.len;
    return a;
  });
};
/** 並べる位置を決める乱数（a〜b） */
export function dice(seed: number): (a?: number, b?: number) => number {
  let s = seed;
  return (a = 0, b = 1) => {
    s = lcgAnsiC31Step(s);
    return a + ((b - a) * (s % 1000)) / 1000;
  };
}
/** 地面と海のテクスチャの一辺 [画素]。1 枚が 20 m 四方を覆い、縦横にくり返す */
const FIELD_PX = 128;
/** 全面を式で塗った絵 */
export const field = (seed: number, grain: number, fn: (x: number, y: number) => RGB): Levels =>
  new Pix(FIELD_PX, seed, grain).fill(fn).levels();
/** 積み雲の形。色はコースごとに付ける。返すのは (覆うか, 明るさ 0〜1) */
export const PUFF = `
vec2 puff(float a,float e,float base,float wid,float ht,float seed,float den,float flatness){
  vec2 o=vec2(0.); float c=floor(a/wid);
  if(e<base || e>base+ht*2.2) return o;
  for(int i=-1;i<=1;i++){
    float id=c+float(i)+seed; if(h11(id)>den) continue;
    float size=.55+.6*h11(id+9.), cx=(c+float(i)+.3+.4*h11(id+3.))*wid;
    for(int k=0;k<7;k++){
      float fk=float(k)-3., h=h11(id*7.+fk), r=ht*size*(.5+.5*h)*(1.-.2*abs(fk));
      vec2 p=vec2((a-cx-fk*ht*size*.62*flatness)/flatness, e-base-r*.35);
      float m=1.-dot(p,p)/(r*r);
      if(m>0.) o=vec2(1.,max(o.y,.45+.45*(p.y/r)+.14*(-p.x/r)));
    }
  }
  return o;
}
float ridge(float a,float s){ return .5+.28*sin(a*5.1+s)+.16*sin(a*11.7+s*2.3)+.07*sin(a*27.+s*4.1)+.035*sin(a*61.+s); }`;
