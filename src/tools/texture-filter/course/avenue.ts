/** 並木道。草地の道の両側に木が並ぶ。300 m ごとに同じ並びをくり返す */
import { TREE_FAR, TREE_PERIOD, TREES } from '../drive';
import { roadLevels, treeLevels } from '../textures';
import { type Course, field } from './course';

export const AVENUE: Course = {
  sections: [{ len: TREE_PERIOD, road: 0, l: [0, 0, 0], r: [0, 0, 0] }],
  reach: TREE_FAR,
  haze: [1, 0],
  roads: [() => roadLevels()],
  fields: [() => field(3, 12, (_x, y) => (y < 64 ? [115, 162, 73] : [92, 142, 66]))],
  /* 木だけなので、元の 64 画素のまま使う */
  props: [() => treeLevels(0), () => treeLevels(1)],
  build: (_m, trees) => {
    for (const t of TREES) trees.board(t.x, t.z, t.h, t.h, t.k);
  },
  look: `
vec3 air(float a){ return vec3(.62,.78,.92); }
vec3 sky(float a,float e,vec3 d){
  float hill=.035+.03*(.5+.5*sin(a*9.))+.012*sin(a*23.+1.);
  return e<hill? vec3(.27,.42,.35): mix(vec3(.62,.78,.92),vec3(.30,.52,.86),clamp(e*3.,0.,1.));
}
vec3 bank(float x,float y){ return vec3(.4); }
vec3 lit(vec3 c,vec3 p,int kind,float A){ return c; }`,
};
