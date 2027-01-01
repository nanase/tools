/** 機体・発射台・炎・煙・パラシュートの描画。地面の描画（world.ts）の後に重ねる */
import { FS_PUFF, FS_SOLID, VS_PUFF, VS_SOLID } from './actor-shaders';
import { windAt } from './atmosphere';
import { type Clouds, THICK } from './clouds';
import { CUT, DOWN, FOOT_Y, type Kind, OPEN } from './flight';
import type { Prog } from './prog';
import { body, canopy, cord, crowd, nose, pad, type Shape } from './shapes';
import { CLOUD, type Flight, type State, vapor } from './track';
import { add, clamp, cross, dot, len, mix, mul, norm, smooth, spin, sub, type V3 } from './vec';
import type { Frame, View, World } from './world';

interface Mesh {
  vao: WebGLVertexArrayObject;
  buf: WebGLBuffer;
  n: number;
}
export type M3 = [V3, V3, V3];
/** 面の向きと、目からその面までの距離 */
type Plane = [number, number, number, number];
type Wave = [number, number, number, number];
type Item = [Mesh, M3, V3, number, Wave?];
/** a から b へ、向きを角度で割って回す。真逆のときは axis のまわりに回す */
const turn = (a: V3, b: V3, k: number, axis: V3): V3 => {
  const c = cross(a, b),
    n = len(c);
  return norm(spin(a, n > 1e-3 ? mul(c, 1 / n) : axis, Math.atan2(n, dot(a, b)) * k));
};
const I: M3 = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];
const MAXP = 9000;
/** 発射台の上での、機体の下の端の位置 */
export const FOOT: V3 = [0, FOOT_Y, 0];
/** 推進薬の種類による見え方。smoke は煙の濃さ、fire は炎の色、size は炎の長さ、gem は炎の中の明暗の並び */
const LOOK: Record<Kind, { smoke: number; tint: V3; fire: V3; size: number; lum: number; gem: number }> = {
  al: { smoke: 1, tint: [0.86, 0.85, 0.83], fire: [2.6, 1.7, 0.85], size: 1, lum: 1, gem: 0 },
  low: { smoke: 0.14, tint: [0.8, 0.8, 0.8], fire: [2.3, 1.15, 0.42], size: 0.8, lum: 0.75, gem: 0.35 },
  hyb: { smoke: 0.2, tint: [0.62, 0.58, 0.53], fire: [2.5, 1.3, 0.4], size: 1.35, lum: 0.8, gem: 0.15 },
  liq: { smoke: 0.035, tint: [0.8, 0.82, 0.85], fire: [1.5, 1.25, 1.55], size: 1.1, lum: 0.5, gem: 0.8 },
};
interface Puff {
  te: number;
  p: V3;
  v: number;
  h: number;
  W: V3;
  seed: number;
  rm: number;
  /** 次の粒までの間隔 [m] */
  sp: number;
  /** 間引くときに残す順。大きいほど後まで残る */
  rank: number;
}
/** 使うシェーダ */
export const ACTOR_SRC = { solid: [VS_SOLID, FS_SOLID], puff: [VS_PUFF, FS_PUFF] } as const;
export class Actors {
  private readonly m: Record<string, Mesh> = {};
  private readonly buf: WebGLBuffer;
  private readonly pv: WebGLVertexArrayObject;
  private readonly data = new Float32Array(MAXP * 12);
  private puffs: Puff[] = [];
  private flight: Flight | null = null;
  constructor(
    private readonly W: World,
    private readonly progs: Record<keyof typeof ACTOR_SRC, Prog>,
  ) {
    const { gl } = W;
    this.m.body = this.mesh(body());
    this.m.nose = this.mesh(nose());
    this.m.main = this.mesh(canopy(16, 1.55));
    this.m.dro = this.mesh(canopy(8, 1.8));
    this.m.cord = this.mesh(cord());
    this.m.crowd = this.mesh(crowd());
    this.buf = gl.createBuffer();
    this.pv = gl.createVertexArray();
    gl.bindVertexArray(this.pv);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 3; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 48, i * 16);
      gl.vertexAttribDivisor(i, 1);
    }
  }
  private mesh(s: Shape): Mesh {
    const { gl } = this.W,
      vao = gl.createVertexArray(),
      buf = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(s.v), gl.STATIC_DRAW);
    for (const [i, n, o] of [
      [0, 3, 0],
      [1, 3, 12],
      [2, 4, 24],
    ]) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, 40, o);
    }
    return { vao, buf, n: s.v.length / 10 };
  }
  /** 傘の揺れとはためきの時計 [s]。早送りでも速くしすぎない */
  flap = 0;
  /** 飛行が決まったら、発射台の向きと煙の粒を作る */
  load(f: Flight): void {
    this.flight = f;
    const { gl } = this.W,
      { site, tower } = pad(f.at(0).ax, FOOT);
    /* 発射角で形が変わるので作り直す。前の飛行の分は残さない */
    for (const old of [this.m.site, this.m.tower]) {
      if (!old) continue;
      gl.deleteVertexArray(old.vao);
      gl.deleteBuffer(old.buf);
    }
    this.m.site = this.mesh(site);
    this.m.tower = this.mesh(tower);
    const out: Puff[] = [];
    let s = 9;
    const burn = f.marks.find((m) => m.k === 'burn')?.t ?? 0,
      p0 = f.at(0).p;
    let last = add(f.at(0).pos, FOOT);
    for (let t = 0.02; t < burn - 0.05; t += 0.004) {
      const a = f.at(t),
        q = add(a.pos, FOOT),
        rm = 1.7 * (p0 / a.p) ** 0.33;
      s += len(sub(q, last));
      last = q;
      if (s < Math.max(0.3, rm * 0.24)) continue;
      const h = a.pos[1],
        i = out.length;
      out.push({
        te: t,
        p: q,
        v: len(a.vel),
        h,
        W: mul(DOWN, f.set.wind * windAt(h)),
        seed: (i * 0.6180339) % 1,
        rm,
        sp: i ? s : 0.3,
        rank: i ? 31 - Math.clz32(i & -i) : 20,
      });
      s = 0;
    }
    this.puffs = out;
  }
  /** 機体の向き。x・z は自転で回る */
  static frame(s: Pick<State, 'ax' | 'nx' | 'roll'>): M3 {
    const x = spin(s.nx, s.ax, -s.roll);
    return [x, s.ax, cross(x, s.ax)];
  }
  private put(p: Prog, m: Mesh, M: M3, at: V3, scale = 1, wave: Wave = [0, 0, 0, 0]): void {
    const { gl } = this.W;
    gl.uniform4fv(p.u('uWave'), wave);
    gl.uniformMatrix3fv(p.u('uM'), false, [...M[0], ...M[1], ...M[2]]);
    gl.uniform3fv(p.u('uT'), at);
    gl.uniform1f(p.u('uScale'), scale);
    gl.bindVertexArray(m.vao);
    gl.drawArrays(gl.TRIANGLES, 0, m.n);
  }
  draw(v: View, fr: Frame, s: State, launched: boolean, clouds: Clouds): void {
    const { W } = this,
      { gl } = W,
      f = this.flight;
    if (!f) return;
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.depthFunc(gl.LEQUAL);
    const base = sub(add(s.pos, FOOT), v.eye),
      M = Actors.frame(s),
      eye0 = mul(v.eye, -1),
      near = Math.hypot(v.eye[0], v.eye[1], v.eye[2]) < 60e3,
      ship: Item[] = [[this.m.body, M, base, 1]],
      site: Item[] = near
        ? [
            [this.m.tower, I, eye0, 1],
            [this.m.crowd, I, eye0, 1],
          ]
        : [];
    if (s.sep <= 0) ship.push([this.m.nose, M, base, 1]);
    else this.rig(ship, s, M, base, f);
    /* 雲をはさんだ向こう側の物を先に描き、雲を重ねてから、手前の物を描く */
    const mid = CLOUD + THICK * 0.35,
      over = v.eye[1] > CLOUD + THICK,
      under = v.eye[1] < CLOUD,
      away = (y: number) => (under ? y > mid : over ? y < mid : false),
      puffs = launched ? this.smoke(v, s, M, base) : [],
      back = puffs.filter((q) => away(q[1] + v.eye[1])),
      front = back.length ? puffs.filter((q) => !away(q[1] + v.eye[1])) : puffs,
      far = away(s.pos[1]);
    gl.enable(gl.DEPTH_TEST);
    if (far) this.solids(fr, ship);
    this.puffDraw(v, fr, back);
    gl.disable(gl.DEPTH_TEST);
    clouds.draw(v, fr);
    gl.enable(gl.DEPTH_TEST);
    if (near) {
      this.solids(fr, [[this.m.site, I, eye0, 1]]);
      if (fr.h0 < 4000) this.shade(fr, site, [0, 1, 0, eye0[1]], 0.5);
      this.solids(fr, site);
    }
    if (!far) {
      const down = s.rest > 0 || s.t > f.topT,
        alt = s.pos[1] + FOOT_Y - (down ? f.floor : 0),
        /* 地面か水面。向きと、目からの距離 */
        n: V3 = down ? f.up : [0, 1, 0],
        soil: Plane = [...n, dot(sub(down ? f.spot : [0, 0, 0], v.eye), n)],
        wet = down && f.sea;
      if (alt < 300) this.shade(fr, ship, soil, wet ? 0.16 : 0.5);
      this.solids(fr, ship, wet ? soil : undefined);
    }
    this.puffDraw(v, fr, front);
    gl.disable(gl.DEPTH_TEST);
  }
  /** 先端を切り離した後の、先端の部分・綱・パラシュート */
  private rig(o: Item[], s: State, M: M3, base: V3, f: Flight): void {
    const w = this.flap,
      top = add(base, M[1], CUT),
      /* 地面に着いた後は、傘が風下へ倒れてしぼむ */
      col = smooth(0.1, 3.2, s.rest),
      Z = f.up,
      lee = norm(add(mul(DOWN, f.set.wind < 0 ? -1 : 1), Z, (f.set.wind < 0 ? 1 : -1) * dot(DOWN, Z))),
      /* 着いた所の地面（目から見た位置） */
      ground = add(sub(f.spot, add(s.pos, FOOT)), base),
      since = (k: 'dro' | 'main') => s.t - (f.marks.find((m) => m.k === k)?.t ?? Infinity),
      td = since('dro'),
      tm = since('main'),
      /* 傘は、機体が受ける風の下手へ伸びる。風にあおられて、機体より少し大きく遅れて揺れる */
      sway = s.dro * (1 - col) * (s.main > 0 ? 0.13 : 0.1),
      swing: V3 = [
        sway * (Math.sin(w * 1.31 - 0.7) + 0.4 * Math.sin(w * 2.17)),
        0,
        sway * (Math.sin(w * 1.07 + 0.4) + 0.4 * Math.sin(w * 1.83 + 2)),
      ],
      flow = add(mul(DOWN, f.set.wind * windAt(s.alt)), s.vel, -1),
      U = norm(mix(norm(add(norm(mix(norm(flow), Z, smooth(3, 0, f.land - s.t))), swing)), add(lee, Z, 0.03), col)),
      F = (y: V3): M3 => {
        const x = norm(cross(y, [0.2, 0.3, 1]));
        return [x, y, cross(x, y)];
      },
      rope = (a: V3, b: V3) => {
        const d = sub(b, a);
        if (len(d) < 0.02) return;
        const [x, y, z] = F(norm(d));
        o.push([this.m.cord, [x, mul(y, len(d)), z], a, 1]);
      },
      lay = (p: V3, h: number): V3 => add(p, Z, (h - dot(sub(p, ground), Z)) * col),
      level = (p: V3): V3 => add(p, Z, -dot(p, Z)),
      /* ---------- ひもと傘の、機体の上の端からの長さ [m]。傘を先に引き出し、続いてひもが伸びる ---------- */
      pd = smooth(0, 1, s.payD),
      pm = smooth(0, 1, s.payM),
      tipD = 10.69 * pd,
      tallD = Math.min(1.69, tipD),
      footD = tipD - tallD + 7.26 * pm,
      tipM = 12.66 * pm,
      tallM = Math.min(7.16, tipM),
      knot = pm > 0 ? tipM - tallM : 5.5 * pd,
      tie = Math.min(4.4, footD);
    /* ---------- 先端の部分 ---------- */
    /* パラシュートを出す前: 綱でつながったまま離れて、ゆっくり回る */
    const free = add(add(top, M[1], 0.05 + 2.4 * s.sep), M[0], 0.7 * s.sep),
      fd = spin(M[1], M[0], 1.3 * s.sep + 0.5 * s.sep * Math.sin(w * 0.7)),
      k = s.payD > 0 ? smooth(0.2, 2.4, td) : 0;
    if (s.payD <= 0) {
      const sag = add(mix(top, free, 0.5), M[0], 0.5 * s.sep);
      o.push([this.m.nose, F(fd), add(free, fd, -CUT), 1]);
      rope(top, sag);
      rope(sag, free);
      return;
    }
    /* 出した後: 綱の途中からぶら下がり、綱と先端の部分が別々の速さで揺れる。ひもが張るたびに大きく振れて、だんだん収まる */
    const ring = (t: number, a: number, hz: number, tau: number) =>
        t <= 0 ? 0 : a * Math.exp(-t / tau) * Math.sin(hz * t) * smooth(0, 0.4, t),
      live = (1 - col) * (1 - 0.35 * s.main),
      out = (d: number) =>
        ring(td - 1.3 - d, 0.8, 2.6, 3.6) +
        ring(tm - 1.7 - d, 0.7, 2.9, 2.8) +
        live * (0.15 * Math.sin((w - d) * 1.9) + 0.08 * Math.sin((w - d) * 3.1 + 1)),
      side = (d: number) =>
        0.8 * Math.sin((w - d) * 0.21) +
        ring(td - 1.7 - d, 0.9, 2.2, 3.4) +
        ring(tm - 2 - d, 0.8, 2.5, 2.6) +
        live * 0.35 * Math.sin((w - d) * 1.37 + 2),
      e1 = norm(cross(U, [0.3, 0.1, 1])),
      e2 = cross(e1, U),
      way = (a: number, b: number): V3 =>
        add(mul(U, -Math.cos(a)), add(mul(e1, Math.cos(b)), e2, Math.sin(b)), Math.sin(a)),
      a1 = 0.42 + 0.75 * out(0),
      hook = lay(add(top, U, tie), 0.1),
      hang = lay(add(hook, way(a1, side(0)), 1.15), 0.11),
      drop = way(0.2 + 1.35 * out(0.3), side(0.3)),
      at = mix(free, hang, k),
      dir = turn(fd, norm(mix(drop, norm(level(add(e1, U, -0.6))), col)), k, M[2]);
    o.push([this.m.nose, F(dir), add(at, dir, -CUT), 1]);
    rope(hook, at);
    /* ---------- 傘 ---------- */
    /* 着地の後は、風で縁だけが少し動く */
    const wave = (a: number, b: number): Wave => [w, a * (1 - col), b * (1 - 0.85 * col), 0.09 * (1 - 0.6 * col)],
      /* 開ききった直後は、行き過ぎて少し縮む */
      puff = (open: number, t: number, thin: number) =>
        Math.max(thin, open * (2 - open)) * (1 + (open < 1 ? 0 : ring(t, 0.11, 5, 0.9))),
      /* しぼんだ傘は、平たい布になる。wide と tall は、ふくらむ前の細長い形 */
      cloth = (q: number, wide: number, tall: number): M3 => {
        const y = norm(mix(U, Z, q)),
          [x, , z] = F(y);
        return [mul(x, wide * (1 - 0.18 * q)), mul(y, tall * (1 - 0.87 * q)), mul(z, wide * (1 - 0.3 * q))];
      },
      small = cloth(col, puff(s.dro, td - OPEN.payD - OPEN.dro, 0.2), tallD / 1.69),
      join = lay(add(top, U, knot), 0.1);
    rope(top, join);
    if (pm > 0) {
      const mr = 3.3,
        c = lay(add(join, U, 4.6 * col), 0.02),
        d = lay(add(top, U, footD), 0.02),
        /* 傘の縁が地面に付く高さまで下げる。形の原点は綱の結び目で、縁より下にある */
        low = add(c, Z, -1.55 * mr * 0.13 * col),
        dl = add(d, Z, -1.8 * 0.7 * 0.13 * col),
        open = puff(s.main, tm - OPEN.payM - OPEN.main, 0.07);
      o.push([
        this.m.main,
        cloth(col, open, (tallM / 7.16) * (1 + 0.1 * (1 - s.main) * pm)),
        low,
        mr,
        wave(0.035, 0.022),
      ]);
      o.push([this.m.dro, small, dl, 0.7, wave(0.05, 0.03)]);
      if (col > 0.5) rope(join, c);
      rope(lay(add(top, U, tipM), 0.02), dl);
    } else {
      const d = lay(add(top, U, footD), 0.02);
      rope(join, d);
      o.push([this.m.dro, small, d, 0.7, wave(0.05, 0.035)]);
    }
  }
  private setup(fr: Frame): Prog {
    const { W } = this,
      { gl } = W,
      P = this.progs.solid;
    gl.useProgram(P.p);
    W.air(P);
    gl.uniformMatrix3fv(P.u('uCam'), false, fr.cam);
    gl.uniform3fv(P.u('uUp'), fr.up);
    gl.uniform3fv(P.u('uSky'), W.sky);
    gl.uniform2f(P.u('uAsp'), fr.tx, fr.ty);
    gl.uniform1f(P.u('uH0'), fr.h0);
    gl.uniform1f(P.u('uGlow'), 0);
    gl.uniform1f(P.u('uFlat'), 0);
    return P;
  }
  /** sea を渡すと、水面より下を描かない */
  private solids(fr: Frame, items: readonly Item[], sea?: Plane): void {
    const P = this.setup(fr);
    this.W.gl.uniform1f(P.u('uWet'), sea ? 1 : 0);
    this.W.gl.uniform4fv(P.u('uSoil'), sea ?? [0, 1, 0, 0]);
    for (const [m, a, t, k, q] of items) this.put(P, m, a, t, k, q);
  }
  /** 地面の影。a は濃さ */
  private shade(fr: Frame, items: readonly Item[], soil: Plane, a: number): void {
    const { gl } = this.W,
      P = this.setup(fr);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.STENCIL_TEST);
    gl.clear(gl.STENCIL_BUFFER_BIT);
    gl.stencilFunc(gl.EQUAL, 0, 255);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR);
    gl.uniform1f(P.u('uFlat'), a);
    gl.uniform4fv(P.u('uSoil'), soil);
    for (const [m, b, t, k, q] of items) this.put(P, m, b, t, k, q);
    gl.disable(gl.STENCIL_TEST);
    gl.disable(gl.BLEND);
  }
  /** 煙・炎・砂ぼこりの粒を、遠い順に並べる */
  private smoke(v: View, s: State, M: M3, base: V3): number[][] {
    const f = this.flight as Flight,
      t = s.t,
      p0 = f.at(0).p,
      look = LOOK[f.set.kind],
      list: number[][] = [],
      put = (p: V3, r: number, c: V3, a: number, seed: number, kind: number, glow = 0) => {
        if (a > 0.002 && p[1] + v.eye[1] > 0) list.push([...p, r, ...c, a, seed, kind, glow, 0]);
      },
      back = () => list.sort((a, b) => b[0] ** 2 + b[1] ** 2 + b[2] ** 2 - (a[0] ** 2 + a[1] ** 2 + a[2] ** 2)),
      wh = look.tint;
    if (f.stuck) return list;
    if (s.rest > 0) this.dust(list, s, base, f);
    for (const q of this.puffs) {
      if (q.te > t) break;
      const age = t - q.te;
      /* 5 分ほどで空気に混ざって消える */
      if (age > 330) continue;
      const mixed = Math.max(0, age - 4),
        d = q.v * age + age * 25,
        r =
          Math.min(0.16 + 0.075 * d, q.rm * (1 + 0.1 * Math.min(1, age))) * (0.8 + 0.4 * ((q.seed * 7.1) % 1)) +
          0.42 * age ** 0.72 +
          0.03 * mixed ** 1.35,
        /* 粒が大きくなったら数を間引き、残した粒を濃くして補う。間引く粒は少しずつ消す */
        lod = Math.max(0, Math.log2((r * 0.3) / q.sp)),
        keep = clamp(q.rank - lod + 1, 0, 1);
      if (keep <= 0) continue;
      const step = Math.ceil(lod),
        wob = 0.5 * Math.max(0, age - 0.4) ** 0.75,
        x: V3 = [
          q.p[0] + q.W[0] * age + wob * Math.sin(q.h * 0.021 + q.seed * 2) + wob * 0.5 * Math.sin(q.h * 0.11),
          q.p[1] + 0.35 * age * Math.exp(-age / 40) + wob * 0.5 * (q.seed - 0.5),
          q.p[2] + q.W[2] * age + wob * Math.cos(q.h * 0.017 + 2),
        ];
      if (x[1] < r * 0.5) x[1] = r * 0.5 + (q.seed - 0.3) * 0.4;
      const den =
        look.smoke *
        clamp(1.5 * (300 / ((q.v + 25) * r)) ** 0.55, 0, 1.9) *
        (1 + mixed / 9) ** -0.75 *
        Math.exp(-mixed / 95) *
        smooth(330, 220, age) *
        smooth(0, 9, d) *
        keep *
        Math.min(2.2, 2 ** (step * 0.5) / (1 + (step - lod)) ** 0.5);
      put(sub(x, v.eye), r, wh, den, q.seed, 0, 0.22 * look.lum * Math.exp(-d / 7) * (s.thrust > 0 ? 1 : 0));
    }
    /* 点火のときに地面をはう煙と砂ぼこり */
    for (let i = 0; i < 90; i++) {
      const te = (i / 90) * 1.5,
        age = t - te;
      if (age < 0) break;
      const a = i * 2.39996,
        sd = (i * 0.754877) % 1,
        sp = (6 + 15 * sd) * (1 - te / 2.2),
        d = 3.2 * sp * (1 - Math.exp(-age / 3.2)),
        r = 0.4 + 2.6 * (1 - Math.exp(-age * 0.9)) + 0.4 * age ** 0.7,
        w = f.set.wind * 0.8;
      put(
        sub(
          [
            Math.cos(a) * d + DOWN[0] * w * Math.max(0, age - 0.5),
            r * 0.55 + 0.25 * age * sd,
            Math.sin(a) * d + DOWN[2] * w * Math.max(0, age - 0.5),
          ],
          v.eye,
        ),
        r,
        sd > 0.5 || look.smoke < 0.5 ? [0.72, 0.65, 0.54] : wh,
        (0.7 + look.smoke) * Math.exp(-age / 14),
        sd,
        0,
        0.35 * Math.exp(-age * 2.5 - d * 0.2),
      );
    }
    if (s.thrust > 200) {
      const k = clamp(s.thrust / 6000, 0.3, 1.3),
        thin = 1 - s.p / p0,
        tail = mul(M[1], -1),
        noz = add(base, M[1], 0);
      /* 吹き出しと煙をつなぐ粒 */
      for (let i = 0; i < 84; i++) {
        const x = 0.9 * 1.041 ** i,
          j = ((t * 31 + i * 0.37) % 1) - 0.5,
          r = 0.11 + x * (0.055 + 0.1 * thin * thin);
        put(
          add(noz, tail, x * (1 + 0.1 * j)),
          r * 1.3,
          wh,
          0.42 * look.smoke * smooth(0, 1.8, x) * (1 - thin) ** 0.35 * smooth(60, 25, x),
          (i * 0.618 + Math.floor(t * 30) * 0.13) % 1,
          0,
          0.9 * look.lum * Math.exp(-x / 3),
        );
      }
      this.cone(put, s, M, base, f);
      back();
      /* 炎。空気が薄いほど広がり、暗くなる */
      for (let i = 0; i < 76; i++) {
        const x = 0.035 * 1.062 ** i,
          fl = 0.85 + 0.3 * Math.sin(t * 173 + i * 1.7) * Math.sin(t * 97 + i),
          r = 0.085 + x * (0.028 + 0.34 * thin * thin) + 0.05 * Math.sin(Math.min(3.1, x * 1.5)),
          u = x / (2.6 * look.size),
          /* 吹き出しの中に並ぶ明るい所。空気が薄くなると消える */
          gem = 1 + look.gem * (1 - thin) * (1.6 * Math.max(0, Math.cos(x * 17)) ** 3 - 0.5),
          e = (0.62 * look.lum * gem * Math.exp(-u * 1.7) * k * fl) / (1 + thin * thin * (2 + x * 3)),
          [cr, cg, cb] = look.fire;
        put(add(noz, tail, x), r, [cr, Math.max(0.1, cg - u * 0.44 * cg), Math.max(0.05, cb - u * 0.7 * cb)], e, 0, 1);
      }
      put(add(noz, tail, 0.3), 0.55 + 0.9 * thin, mul(look.fire, 0.34), 0.3 * look.lum * k * (1 - 0.5 * thin), 0, 1);
    } else {
      this.cone(put, s, M, base, f);
      back();
    }
    return list;
  }
  /** ベイパーコーン。音速の前後で機体の肩にできる。前の縁は薄く、後ろの縁ではっきり切れる */
  private cone(
    put: (p: V3, r: number, c: V3, a: number, seed: number, kind: number) => void,
    s: State,
    M: M3,
    base: V3,
    f: Flight,
  ): void {
    const a = vapor(s, f.set);
    if (a < 0.02) return;
    /* 速くなるほど後ろへずれる */
    const slide = smooth(0.92, 1.07, s.mach) * 0.7;
    for (const [y0, L, r1, w] of [
      [3.45, 1.5, 0.62, 1],
      [0.75, 0.9, 0.5, 0.75],
    ])
      for (let i = 0; i < 8; i++) {
        const u = (i + 0.5) / 8,
          n = 16,
          rr = 0.11 + (r1 - 0.11) * u ** 1.25;
        for (let j = 0; j < n; j++) {
          const t = ((j + (i % 2) * 0.5) / n) * 2 * Math.PI,
            e = 1 + 0.05 * Math.sin(s.t * 61 + j * 2.3 + i);
          put(
            add(add(add(base, M[1], y0 - slide - u * L), M[0], rr * e * Math.cos(t)), M[2], rr * e * Math.sin(t)),
            0.13 + 0.17 * u,
            [0.95, 0.96, 0.98],
            a * w * (0.08 + 0.6 * u ** 1.6) * (1 - 0.55 * smooth(0.72, 1, u)),
            (i * 0.37 + j * 0.618 + Math.floor(s.t * 24) * 0.17) % 1,
            0,
          );
        }
      }
  }
  /** 着地の砂ぼこりと、海での水しぶき。パラシュートがないときは、機体が見えなくなるまで包む */
  private dust(list: number[][], s: State, base: V3, f: Flight): void {
    const t = s.rest,
      Z = f.up,
      e1 = norm(add([1, 0, 0], Z, -Z[0])),
      e2 = cross(e1, Z),
      /* 機体の真下の地面（目から見た位置） */
      g = add(base, Z, dot(sub(f.spot, add(s.pos, FOOT)), Z)),
      fast = !f.soft,
      w = f.set.wind * 0.75,
      add1 = (n: number, t0: number, sp0: number, r0: number, a0: number, life: number, cx: number, cz: number) => {
        const age = t - t0;
        if (age < 0) return;
        for (let i = 0; i < n; i++) {
          const a = i * 2.39996,
            sd = (i * 0.754877 + 0.13) % 1,
            q = (i * 0.569841) % 1,
            d = sp0 * (0.12 + sd) * (1 - Math.exp(-age * 1.7)),
            r = r0 * (0.35 + 0.9 * (1 - Math.exp(-age * (fast ? 9 : 2.5))) + 0.16 * age),
            /* 砂ぼこりは漂って残り、水しぶきは上がってから落ちる */
            up = f.sea
              ? Math.max(0, (0.5 + q) * sp0 * (fast ? 2.4 : 1.1) * (1 - 0.6 * sd) * age - 4.9 * age * age) + r * 0.2
              : r * 0.45 + q * sp0 * 0.42 * (1 - Math.exp(-age * 1.3)) * (1 - 0.5 * sd),
            al = a0 * Math.exp(-((age / life) ** 1.7)) * (0.6 + 0.6 * q),
            lx = cx + Math.cos(a) * d + dot(DOWN, e1) * w * Math.max(0, age - 0.4),
            lz = cz + Math.sin(a) * d + dot(DOWN, e2) * w * Math.max(0, age - 0.4);
          if (al > 0.004) list.push([...add(add(add(g, e1, lx), e2, lz), Z, up), r, ...tint, al, sd, 0, 0, 0]);
        }
      },
      tint: V3 = f.sea ? [0.93, 0.95, 0.97] : [0.7, 0.62, 0.5],
      m = mul(s.ax, 1.8),
      mx = dot(m, e1),
      mz = dot(m, e2);
    if (f.sea) {
      if (fast) {
        add1(170, 0, 4.2, 0.95, 0.6, 1.6, 0, 0);
        add1(110, 0.1, 6.5, 0.6, 0.35, 1.3, 0, 0);
      } else {
        add1(34, 0, 2.6, 0.22, 0.9, 0.9, 0, 0);
        add1(44, 0.85, 3, 0.26, 0.9, 1.1, mx, mz);
      }
    } else if (fast) {
      add1(46, 0, 5, 2.6, 2.6, 3.4, mx, mz);
      add1(80, 0, 10, 2.4, 1.7, 2.8, 0, 0);
    } else {
      add1(12, 0, 1.6, 0.45, 0.55, 1.5, 0, 0);
      add1(26, 0.85, 2.4, 0.6, 0.6, 1.7, mx, mz);
    }
  }
  private puffDraw(v: View, fr: Frame, list: readonly number[][]): void {
    const { W, data: D } = this,
      { gl } = W,
      n = Math.min(MAXP, list.length);
    if (!n) return;
    for (let i = 0; i < n; i++) D.set(list[list.length - n + i], i * 12);
    const P = this.progs.puff;
    gl.useProgram(P.p);
    W.air(P);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, W.tD);
    gl.uniform1i(P.u('tD'), 2);
    gl.uniformMatrix3fv(P.u('uCam'), false, fr.cam);
    gl.uniform3fv(P.u('uUp'), fr.up);
    gl.uniform3fv(P.u('uSky'), W.sky);
    gl.uniform2f(P.u('uAsp'), fr.tx, fr.ty);
    gl.uniform1f(P.u('uH0'), fr.h0);
    gl.uniform1f(P.u('uPx'), (2 * v.tan) / W.h);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.bindVertexArray(this.pv);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, D, 0, n * 12);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
}
