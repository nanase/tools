/**
 * ハープ（ペダル・ハープ）の形。x が弾く人の側、柱が −x、y が上。高さ約 1.85 m。
 * 弦は響板の線から首の線まで縦に張り、長さは低音の約 1.5 m から高音の 0.08 m まで短くなる。首の曲線はその上の端を通る
 */
import type { Model } from './models';
import { num, type Pt, sdf } from './outline';

/** 弦の並びの位置 t（0 が低音）と長さ [m] */
const LENGTH: readonly Pt[] = [
  [0, 1.49],
  [0.15, 1.38],
  [0.3, 1.16],
  [0.45, 0.89],
  [0.6, 0.62],
  [0.75, 0.38],
  [0.9, 0.18],
  [1, 0.08],
];
const X0 = -0.4,
  X1 = 0.36,
  B0 = 0.17,
  B1 = 1.33;
const spline = (t: number): number => {
  const i = Math.min(LENGTH.length - 2, Math.max(0, LENGTH.findIndex(([u]) => u > t) - 1)),
    k = LENGTH.findIndex(([u]) => u > t) < 0 ? LENGTH.length - 2 : i,
    p = (j: number) => LENGTH[Math.min(LENGTH.length - 1, Math.max(0, j))],
    [a, b] = [p(k), p(k + 1)],
    u = (t - a[0]) / (b[0] - a[0]),
    m0 = ((b[1] - p(k - 1)[1]) / (b[0] - p(k - 1)[0] || 1)) * (b[0] - a[0]),
    m1 = ((p(k + 2)[1] - a[1]) / (p(k + 2)[0] - a[0] || 1)) * (b[0] - a[0]);
  return (
    (2 * u ** 3 - 3 * u * u + 1) * a[1] +
    (u ** 3 - 2 * u * u + u) * m0 +
    (-2 * u ** 3 + 3 * u * u) * b[1] +
    (u ** 3 - u * u) * m1
  );
};
const N = 24;
const top = Array.from({ length: N + 1 }, (_, i): Pt => {
  const t = i / N;
  return [X0 + (X1 - X0) * t, B0 + (B1 - B0) * t + spline(t)];
});
/** 首の側面: 弦の上の端より少し下から、厚みを付けて胴の肩まで */
const NECK: Pt[] = [
  [-0.47, top[0][1] - 0.06],
  ...top.map(([x, y]): Pt => [x, y - 0.012]),
  [0.4, 1.36],
  [0.47, 1.33],
  [0.475, 1.42],
  [0.45, 1.485],
  [0.4, 1.505],
  ...top
    .slice()
    .reverse()
    .slice(2)
    .map(([x, y], i): Pt => [x, y + 0.085 + 0.02 * Math.exp(-i / 5)]),
  [-0.47, top[0][1] + 0.09],
];

export const harp: Model = {
  fn: `${sdf('neck', NECK)}
const float YT[${N + 1}]=float[${N + 1}](${top.map(([, y]) => num(y)).join()});`,
  mat: `
 if(i==72){c=wood(vec3(.46,.20,.055),q.xy,.35);ro=.22;}
 else if(i==75){c=vec3(.80,.52,.17);ro=.24;me=1.;}
 else if(i==73){c=wood(vec3(.76,.50,.23),q.xz,.3);ro=.3;if(abs(q.z)<.014)c=vec3(.36,.17,.06);}
 else if(i==76){float k=mod(q.x,7.);c=k<.5?vec3(.62,.05,.03):abs(k-3.)<.5?vec3(.03,.05,.16):vec3(.80,.76,.66);ro=.4;}`,
  scene: `
 vec3 q=p;q.xz*=rt(.55);
 /* 柱と柱頭・台 */
 u(rcap(q,vec3(-.47,.16,0),vec3(-.47,1.80,0),.038,.034),75.,q);
 ${[
   [0.2, 0.05, 0.02],
   [0.26, 0.046, 0.01],
   [1.62, 0.044, 0.01],
   [1.7, 0.052, 0.018],
   [1.79, 0.062, 0.022],
   [1.835, 0.05, 0.02],
 ]
   .map(([y, r, h]) => `u(cy(q-vec3(-.47,${y},0),${r},${h},.008),75.,q);`)
   .join('')}
 u(ext(neck(q.xy),q.z,.026,.008),72.,q);
 u(ext(abs(neck(q.xy)+.012)-.004,q.z,.028,.002),75.,q);
 /* 胴: 響板は下ほど幅が広く、裏は丸い */
 {vec3 a=vec3(${num(X0 - 0.01)},${num(B0 - 0.03)},0),b=vec3(${num(X1 + 0.05)},${num(B1 + 0.06)},0),e=q-a,g=normalize(b-a);float L=length(b-a),h=dot(e,g),t=clamp(h/L,0.,1.);
  vec3 s=vec3(dot(e,vec3(g.y,-g.x,0)),h-L*.5,e.z);float w=mix(.250,.055,t),dp=mix(.20,.075,t);
  float d=max(max(-s.x,abs(s.y)-L*.5),(length(vec2(max(s.x,0.)/dp,s.z/w))-1.)*min(dp,w)*.9);
  u(d*.85,s.x<.006?73.:72.,vec3(s.y,s.x,s.z));}
 u(box(q-vec3(-.29,.085,0),vec3(.235,.060,.200),.03),72.,q);u(box(q-vec3(-.29,.150,0),vec3(.225,.012,.190),.01),75.,q);
 for(int i=0;i<4;i++)u(length(q-vec3((i&1)==0?-.48:-.10,.018,i<2?-.15:.15))-.028,75.,q);
 /* ペダル: 弾く人の側に並ぶ */
 for(int i=0;i<7;i++){float z=(float(i)-3.)*.052;u(cap(q,vec3(-.07,.060,z),vec3(.045,.050,z*1.08),.0085),75.,q);}
 {float k=clamp(floor((q.x-(${num(X0)}))/${num((X1 - X0) / N)}+.5),0.,${N}.),x=${num(X0)}+k*${num((X1 - X0) / N)},y=${num(B0)}+k*${num((B1 - B0) / N)};
  /* 弦は首の手前の側面を上り、ピンに巻く */
  float t=YT[int(k)];u(cap(q,vec3(x,y,0),vec3(x,t-.02,.022),.0034)*.9,76.,vec3(k+5.,0,0));u(cap(q,vec3(x,t-.02,.022),vec3(x,t+.040,.031),.0030)*.9,76.,vec3(k+5.,0,0));u(cz(q-vec3(x,t+.040,.030),.0075,.010,.002)*.9,75.,q);}`,
};
