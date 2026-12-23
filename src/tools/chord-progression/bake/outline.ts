/** 平面の輪郭（点の列）と、輪郭までの距離を求める GLSL */
export type Pt = readonly [number, number];
/** GLSL の数。負の数は式の中に置けるように括弧で囲む */
const f = (v: number): string => (v < 0 ? `(${v.toFixed(5)})` : v.toFixed(5));
/** 閉じた点の列を Catmull-Rom でなめらかにする。sharp に入れた番号の点は角のまま残す */
export function smooth(p: readonly Pt[], n: number, sharp: readonly number[] = []): Pt[] {
  const out: Pt[] = [],
    N = p.length;
  for (let i = 0; i < N; i++) {
    const p1 = p[i],
      p2 = p[(i + 1) % N],
      p0 = sharp.includes(i) ? p1 : p[(i + N - 1) % N],
      p3 = sharp.includes((i + 1) % N) ? p2 : p[(i + 2) % N];
    for (let k = 0; k < n; k++) {
      const t = k / n,
        at = (c: 0 | 1) =>
          0.5 *
          (2 * p1[c] +
            (p2[c] - p0[c]) * t +
            (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t * t +
            (3 * p1[c] - p0[c] - 3 * p2[c] + p3[c]) * t * t * t);
      out.push([at(0), at(1)]);
    }
  }
  return out;
}
/** 始点と、3 点ずつの 3 次ベジェ曲線（中心線から片側だけ）を、線対称の閉じた輪郭にする */
export function mirrorBezier(b: readonly Pt[], n: number): Pt[] {
  const half: Pt[] = [b[0]];
  for (let i = 0; i + 3 < b.length; i += 3)
    for (let k = 1; k <= n; k++) {
      const t = k / n,
        u = 1 - t,
        at = (c: 0 | 1) =>
          u * u * u * b[i][c] + 3 * u * u * t * b[i + 1][c] + 3 * u * t * t * b[i + 2][c] + t * t * t * b[i + 3][c];
      half.push([at(0), at(1)]);
    }
  return mirror(half);
}
/** 中心線から片側の点の列を、線対称の閉じた輪郭にする */
export const mirror = (half: readonly Pt[]): Pt[] => [
  ...half,
  ...half
    .slice(0, -1)
    .reverse()
    .filter(([, y]) => y > 1e-6)
    .map(([x, y]): Pt => [x, -y]),
];
/** 輪郭 p までの距離（中が負）を返す GLSL の関数 name。輪郭から離れた所は、囲む四角までの距離で済ませる */
export function sdf(name: string, p: readonly Pt[]): string {
  const x = p.map((q) => q[0]),
    y = p.map((q) => q[1]),
    [x0, x1, y0, y1] = [Math.min(...x), Math.max(...x), Math.min(...y), Math.max(...y)];
  return `
float ${name}(vec2 p){
 vec2 bb=abs(p-vec2(${f((x0 + x1) / 2)},${f((y0 + y1) / 2)}))-vec2(${f((x1 - x0) / 2)},${f((y1 - y0) / 2)});
 if(max(bb.x,bb.y)>.03)return length(max(bb,0.));
 const int N=${p.length};const vec2 v[N]=vec2[N](${p.map((q) => `vec2(${f(q[0])},${f(q[1])})`).join()});
 float d=1e9,s=1.;
 for(int i=0,j=N-1;i<N;j=i,i++){vec2 e=v[j]-v[i],w=p-v[i],b=w-e*clamp(dot(w,e)/dot(e,e),0.,1.);d=min(d,dot(b,b));
  bvec3 c=bvec3(p.y>=v[i].y,p.y<v[j].y,e.x*w.y>e.y*w.x);if(all(c)||all(not(c)))s=-s;}
 return s*sqrt(d);}`;
}
export { f as num };
