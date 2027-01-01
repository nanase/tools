/** 4 つのカメラの位置と向き */
import { Actors, FOOT } from './actors';
import { CUT, LEN, type Mark, zenith } from './flight';
import { TRIPOD } from './shapes';
import type { Flight, State } from './track';
import { add, clamp, cross, dot, len, mix, mul, norm, smooth, sub } from './vec';
import type { View } from './world';

export type Cam = 'down' | 'side' | 'ground' | 'chase';
/** 下の操作に隠れないよう、機体を画面の中央より上に映す分（画面の高さの半分に対する比） */
const LIFT = 0.16;
/** 視点「自動」で映すカメラ。打ち上げは地上から、上るあいだは機体から、降りるときは外から */
export function autoCam(f: Flight, t: number, ready: boolean): Cam {
  if (ready) return 'chase';
  const at = (k: Mark['k']): number => f.marks.find((m) => m.k === k)?.t ?? Number.POSITIVE_INFINITY,
    burn = at('burn'),
    top = at('top');
  if (f.stuck || t < Math.min(9, burn * 0.4)) return 'ground';
  /* 推力が弱いと、燃え終わる前に下がり始める */
  if (t < Math.min(burn + 3, Math.max(top, burn * 0.4))) return 'down';
  if (t < top - 25) return 'side';
  /* つり下がって落ち着いている間だけ、機体からの眺めを見せる */
  if (t > at('dro') + 14 && t < at('main') - 5) return 'side';
  return 'chase';
}
export interface Orbit {
  yaw: number;
  pitch: number;
  dist: number;
}
/** 振動の揺れ [rad] */
const shake = (t: number, k: number, a: number): number =>
  a * (Math.sin(t * 61 + k * 5) * 0.5 + Math.sin(t * 97.3 + k * 11) * 0.3 + Math.sin(t * 143 + k) * 0.2);
/** @param zoom 地上の視点の拡大率 */
export function view(
  c: Cam,
  s: State,
  o: Orbit,
  asp: number,
  calm: boolean,
  steady: boolean,
  floor: number,
  zoom = 1,
): View {
  const inner = c === 'down' || c === 'side',
    /* 機体の外からは、揺れる前の位置を追う。カメラまで一緒に揺れると、機体の揺れが見えない */
    base = add(inner ? s.pos : (s.calm ?? s.pos), FOOT),
    /* 遠くでは、発射地点の真上と、その場の真上がずれる */
    up0 = zenith(s.pos),
    /* 回転を止めているときも、着地した後は機体の本当の向きへ戻す（カメラが地面に埋まらないように） */
    turn = Math.atan2(Math.sin(s.roll - 0.6), Math.cos(s.roll - 0.6)),
    [x, y, z] = Actors.frame(steady ? { ...s, roll: 0.6 + turn * smooth(0, 1.2, s.rest) } : s),
    /* 縦長の画面では、横の画角が狭くなりすぎないように縦を広げる */
    wide = (h: number) => (asp > 1.25 ? h : Math.min(1.35, h * (1.25 / asp) ** 0.62));
  if (inner) {
    const amp = calm ? 0 : clamp(s.thrust / 5000, 0, 1) * 0.0035 + clamp(s.q / 2e5, 0, 1) * 0.004,
      a = shake(s.t, 1, amp),
      b = shake(s.t, 2, amp);
    if (c === 'down') {
      const eye = add(add(base, y, 1.95), x, 0.17),
        f = norm(add(add(mul(y, -1), x, 0.2 + a), z, b)),
        u = norm(cross(cross(f, x), f));
      return { eye, f, u, tan: wide(0.74) };
    }
    const eye = add(add(base, y, 2.75), x, 0.13),
      f = norm(add(add(x, y, -0.2 + a), z, b));
    return { eye, f, u: norm(cross(cross(f, y), f)), tan: wide(0.62) };
  }
  /* 着地した後は、つり下がった所から横たわる機体へ見る所を移す */
  const lie = smooth(0.1, 2.6, s.rest),
    hang = LEN * 0.42 + (4.5 - LEN * 0.42) * Math.min(1, s.dro) * (1 - lie),
    /* つり下がって揺れている間は、カメラまで一緒に揺れないように真上を基準にする */
    Y = norm(mix(y, up0, Math.min(1, s.dro) * (1 - lie))),
    /* 傘とひもを引き出している間から、少しずつ下がって全体を映す */
    small = 0.6 * smooth(0, 1, s.payD) + 0.4 * s.dro,
    large = 0.6 * smooth(0, 1, s.payM) + 0.4 * s.main,
    mid = add(base, Y, s.sep > 0 ? hang + (CUT * 0.5 - LEN * 0.42) * lie : hang);
  if (c === 'ground') {
    const d = sub(mid, TRIPOD),
      D = len(d),
      f = norm(d),
      /* 打ち上げの前は観客ごと広く写し、飛び始めたら機体が画面の高さの 1/5 ほどに見える画角へ寄せる */
      tele = clamp((LEN * 2.6) / D, 0.0016, 0.03),
      tan = Math.min(0.6, (tele * (0.1 / tele) ** (1 - smooth(0.4, 3.6, s.t)) * (asp > 1 ? 1 : 1.35)) / zoom),
      r = norm(cross(f, [0, 1, 0.0001]));
    /* 初めは発射台と地面も写るよう、少し下を向く */
    const g = norm(
      add(f, cross(r, f), -LIFT * tan * clamp(s.pos[1] / 150, 0, 1) - 0.12 * tan * clamp(1 - s.pos[1] / 150, 0, 1)),
    );
    return { eye: TRIPOD, f: g, u: cross(r, g), tan };
  }
  const big = 1 + 0.5 * s.sep * (1 - s.dro) + (1.6 * small + 1.4 * large) * (1 - 0.9 * lie),
    /* パラシュートなしで着いた直後は、砂ぼこりの外まで下がって全体を映す */
    away = s.sep > 0 ? 0 : smooth(0, 0.3, s.rest) * (1 - smooth(2, 7, s.rest)),
    p = o.pitch,
    /* その場の水平な 2 方向と真上で、カメラの向きを決める */
    e1 = norm(add([1, 0, 0], up0, -up0[0])),
    e2 = cross(e1, up0),
    dir = add(add(mul(e1, Math.cos(p) * Math.sin(o.yaw)), up0, Math.sin(p)), e2, -Math.cos(p) * Math.cos(o.yaw)),
    tan = wide(0.52),
    up = s.payD > 0 ? add(mid, Y, (3 * small + 5 * large) * (1 - lie)) : mid,
    far = add(up, dir, o.dist * big * (1 + 2.2 * away)),
    clear = dot(sub(far, [s.pos[0], floor, s.pos[2]]), up0),
    eye = add(far, up0, Math.max(0, 0.6 - clear));
  const e = norm(sub(up, eye)),
    r = norm(cross(e, up0)),
    /* 縦長の画面では上の計器が場所を取るので、機体を計器の下まで下げて映す */
    f = norm(add(e, cross(r, e), -LIFT * tan * smooth(0.6, 1.1, asp)));
  return { eye, f, u: cross(r, f), tan };
}
