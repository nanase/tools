/** プレーヤーの図。単位は cm。X は右、Y は上、Z は手前 */
import { getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import { clamp } from '@lib/num/clamp';
import { ARM, armAngle, C, DISC_R, PIVOT, PIVOT_Y, REST, START, TOP, tipAt } from './arm';
import { WIDE } from './camera';
import type { Cut } from './cut';
import { FS, SCRATCH_AT, SIDE, TURN } from './disc';
import { type Locs, locs, type Mesh, mesh } from './gpu';
import type { Look } from './groove-gl';
import { add, apply, look, type M, move, mul, ortho, persp, rotX, rotY, rotZ, type V } from './mat';
import { type PartName, playerParts } from './player-parts';
import { PLAYER_FS, PLAYER_VS, SHADOW_FS, SHADOW_VS } from './player-shader';

/** 盤とアームの、いまの様子 */
export interface Scene {
  /** 盤の角度 [rad] */
  spin: number;
  /** 針先の、中心からの距離 [cm] */
  r: number;
  /** アームの上がり具合（0〜1） */
  lift: number;
  /** 反りの強さ（0〜1）と、中心のずれ [cm] */
  warp: number;
  ecc: number;
  scratch: boolean;
  dust: boolean;
  /** 回転数のつまみの角度 [rad] */
  knob: number;
}
/** 反った盤の傾き [rad]。低い側の縁がマットに触れる高さまで盤を持ち上げる */
const WARP = 0.045;
/** 上がりきったアームの傾き [rad] */
const SWEEP = 0.075;
/** 全体を見るときの視点と視野の広さ [rad] */
const FAR: Look = { yaw: 0.16, pitch: 0.92 },
  FOV = [0.62, 0.72] as const;
/** 影の地図の画素 */
const SHADOW = 2048;
/** 盤面の濃淡の刻み */
const SHADES = 1024;
/** 溝のある所の、いちばん内側の半径 [cm] */
const LAST = 6;

const mix = (a: number, b: number, k: number): number => a + (b - a) * k,
  smooth = (a: number, b: number, x: number): number => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };

/** 部品の質感。kind はシェーダの塗り分けの番号 */
interface Skin {
  kind?: number;
  color?: V;
  rough?: number;
  metal?: number;
  /** 影を落とすか */
  cast?: boolean;
}
const BLACK: V = [0.022, 0.023, 0.026],
  SILVER: V = [0.72, 0.73, 0.75];
const metal = (rough: number): Skin => ({ color: SILVER, rough, metal: 1 }),
  black = (rough: number): Skin => ({ color: BLACK, rough });
type Part = readonly [name: PartName, at: M, skin: Skin];

/** 反った盤の、角度 spin のときの点 p の下での持ち上がり */
const rise = (s: Scene, p: V): number =>
  s.warp * WARP * (DISC_R + (p[0] - C[0]) * Math.sin(s.spin) - (p[2] - C[2]) * Math.cos(s.spin));

/** 部品を並べる */
function layout(s: Scene): Part[] {
  const spin = rotY(-s.spin),
    k = s.warp * WARP,
    tilt = mul(rotX(k * Math.cos(s.spin)), rotZ(k * Math.sin(s.spin))),
    a = armAngle(s.r),
    up = rise(s, tipAt(s.r)) * (1 - Math.min(1, s.lift)),
    pivot = move(PIVOT[0], PIVOT_Y, PIVOT[2]),
    arm = mul(pivot, mul(rotY(-a), rotZ(s.lift * SWEEP + up / ARM))),
    head = mul(arm, mul(move(ARM, 0, 0), rotY(-0.38))),
    down = TOP - PIVOT_Y,
    rest = armAngle(REST),
    rx = PIVOT[0] + 12.2 * Math.cos(rest),
    rz = PIVOT[2] + 12.2 * Math.sin(rest),
    feet = [-20, 20].flatMap((x) => [-14.5, 14.5].map((z): Part => ['foot', move(x, 0, z), black(0.6)]));
  return [
    ['desk', move(0, 0, 0), { kind: 4, cast: false }],
    ['box', move(0, 1.1, 0), { kind: 1 }],
    ...feet,
    ['plat', mul(move(C[0], 6.9, C[2]), spin), { kind: 3, color: [0.5, 0.51, 0.53], rough: 0.32, metal: 1 }],
    ['mat', move(C[0], 8.8, C[2]), { color: [0.02, 0.02, 0.022], rough: 0.85 }],
    ['disc', mul(move(C[0], TOP + k * DISC_R, C[2]), mul(tilt, mul(spin, move(s.ecc, 0, 0)))), { kind: 2 }],
    ['pin', move(C[0], TOP, C[2]), metal(0.18)],
    ['knob', mul(move(18.6, 6.7, 13.2), rotY(-s.knob)), metal(0.3)],
    ['base', move(PIVOT[0], 6.7, PIVOT[2]), black(0.35)],
    ['hub', mul(pivot, rotY(-a)), metal(0.22)],
    ['arm', arm, metal(0.16)],
    ['back', arm, metal(0.2)],
    ['wt', mul(arm, mul(move(-3.2, 0, 0), rotZ(Math.PI / 2))), black(0.28)],
    ['ring', mul(head, mul(move(-4.5, 0, 0), rotZ(-Math.PI / 2))), metal(0.2)],
    ['shell', mul(head, move(-1.2, -0.12, 0)), black(0.3)],
    ['lift', mul(head, move(0.3, 0.02, 0.7)), metal(0.2)],
    ['cart', mul(head, move(-0.9, -1.5, 0)), { color: [0.55, 0.5, 0.42], rough: 0.35, metal: 0.6 }],
    ['need', mul(head, move(-0.42, -1.9, 0)), { color: [0.62, 0.09, 0.05], rough: 0.4 }],
    ['stem', mul(head, move(0, down, 0)), metal(0.25)],
    ['tip', mul(head, move(0, down, 0)), { color: [0.78, 0.9, 0.98], rough: 0.2, metal: 0.25 }],
    ['rest', move(rx, 6.7, rz), black(0.4)],
    ['fork', mul(move(rx, 10.4, rz), rotY(-rest)), black(0.4)],
  ];
}
/** 音の出る角度で、傷がちょうど針の下を通るように置く。1 回転を 1 とした角度 */
const scratchAt = (r: number): number => {
  const t = tipAt(r);
  return Math.atan2(t[2] - C[2], t[0] - C[0]) / (2 * Math.PI) - SCRATCH_AT;
};

/** 盤面の濃淡（外から内へ、1 回転ごとの振れの大きさ）と、片面に入る曲の数（試験用の音は 0） */
export function shades(cut: Cut | null): { map: Uint8Array; songs: number } {
  const w = cut?.loud ?? new Float32Array([0.5]),
    sec = cut ? cut.L.length / FS : 0;
  return {
    map: Uint8Array.from({ length: SHADES }, (_, i) => {
      const k = (((i / SHADES) * SIDE) / TURN) % w.length,
        a = w[Math.floor(k)],
        b = w[(Math.floor(k) + 1) % w.length];
      return Math.round(255 * (0.25 + 0.75 * (a + (b - a) * (k % 1))));
    }),
    songs: sec > 2 * TURN ? SIDE / sec : 0,
  };
}

interface Gpu {
  gl: WebGL2RenderingContext;
  main: { p: WebGLProgram; u: Locs };
  shadow: { p: WebGLProgram; u: Locs; map: WebGLTexture; to: WebGLFramebuffer };
  label: WebGLTexture;
  shade: WebGLTexture;
  parts: Record<PartName, Mesh>;
}

export class PlayerView {
  private gpu: Gpu | null = null;
  private readonly cam: Look = { ...FAR };
  private fov: number = FOV[0];
  private vp: M = new Float32Array(16);
  private eye: V = [0, 0, 0];
  private songs = 0;
  /** 針先の位置 */
  tip: V = [0, 0, 0];
  /** 前に描いたときの条件。同じなら描き直さない */
  private key = '';
  W = 1;
  H = 1;

  constructor(private readonly cv: HTMLCanvasElement) {}

  get ready(): boolean {
    return !!this.gpu;
  }
  async init(): Promise<void> {
    const gl = getGL2(this.cv, { antialias: true, alpha: false }),
      a = startProgram(gl, PLAYER_VS, PLAYER_FS),
      b = startProgram(gl, SHADOW_VS, SHADOW_FS);
    await programReady(gl, a);
    await programReady(gl, b);
    const map = gl.createTexture(),
      to = gl.createFramebuffer(),
      shapes = Object.entries(playerParts()).map(([k, d]) => [k, mesh(gl, d)] as const);
    gl.bindTexture(gl.TEXTURE_2D, map);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW, SHADOW);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, to);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, map, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.gpu = {
      gl,
      main: { p: a, u: locs(gl, a) },
      shadow: { p: b, u: locs(gl, b), map, to },
      label: gl.createTexture(),
      shade: gl.createTexture(),
      parts: Object.fromEntries(shapes) as Record<PartName, Mesh>,
    };
    this.key = '';
  }
  drop(): void {
    this.gpu = null;
  }

  /** ラベルの絵と、盤面の濃淡を替える */
  press(label: HTMLCanvasElement, cut: Cut | null): void {
    if (!this.gpu) return;
    const { gl } = this.gpu,
      { map, songs } = shades(cut);
    this.songs = songs;
    this.key = '';
    gl.bindTexture(gl.TEXTURE_2D, this.gpu.label);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, label);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    const fine = gl.getExtension('EXT_texture_filter_anisotropic');
    if (fine) gl.texParameterf(gl.TEXTURE_2D, fine.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    gl.bindTexture(gl.TEXTURE_2D, this.gpu.shade);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, map.length, 1, 0, gl.RED, gl.UNSIGNED_BYTE, map);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  }
  size(w: number, h: number, d: number): void {
    this.W = w;
    this.H = h;
    this.cv.width = Math.round(w * d);
    this.cv.height = Math.round(h * d);
    this.key = '';
  }

  /** dist は注視点までの距離、near は寄ったときに溝に沿って見る向き（溝の図と同じ取り方） */
  draw(s: Scene, dist: number, near: Look): void {
    const key = [...Object.values(s), dist, near.yaw, near.pitch].join();
    if (!this.gpu || key === this.key) return;
    this.key = key;
    const q = Math.log(WIDE / dist),
      asp = this.W / this.H,
      /* 影の地図も、寄るほど狭い範囲を細かく写す */
      lk = clamp(dist / 34, 0.02, 1),
      at = this.aim(s, dist, near, asp),
      lc: V = [mix(at[0], 0, lk), mix(at[1], 0, lk), mix(at[2], 0, lk)],
      light = mul(ortho(36 * lk, 30 * lk, 10, 160), look(add(lc, [-42, 82, -30]), lc)),
      list = layout(s);
    this.castShadow(this.gpu, list, light);
    const {
      gl,
      main: { p, u },
      parts,
    } = this.gpu;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.cv.width, this.cv.height);
    gl.clearColor(0.02, 0.017, 0.016, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(p);
    for (const [i, name, t] of [
      [0, 'uSh', this.gpu.shadow.map],
      [1, 'uLab', this.gpu.label],
      [2, 'uLoud', this.gpu.shade],
    ] as const) {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.uniform1i(u(name), i);
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.uniformMatrix4fv(u('uVP'), false, this.vp);
    gl.uniformMatrix4fv(u('uL'), false, light);
    gl.uniform3fv(u('uE'), this.eye);
    gl.uniform2f(u('uScr'), s.scratch ? scratchAt(START) : 99, scratchAt(LAST));
    for (const [k, v] of [
      ['uDust', +s.dust],
      ['uBias', lk],
      ['uRt', s.r],
      ['uHue', smooth(3.4, 5.6, q)],
      ['uGap', this.songs],
    ] as const)
      gl.uniform1f(u(k), v);
    for (const [name, m, skin] of list) {
      gl.uniformMatrix4fv(u('uM'), false, m);
      gl.uniform1i(u('uK'), skin.kind ?? 0);
      gl.uniform3fv(u('uC'), skin.color ?? [1, 1, 1]);
      gl.uniform1f(u('uRough'), skin.rough ?? 0.5);
      gl.uniform1f(u('uMet'), skin.metal ?? 0);
      gl.bindVertexArray(parts[name].vao);
      gl.drawArrays(gl.TRIANGLES, 0, parts[name].n);
    }
  }

  /** 視点を決める。寄るほど注視点を針先へ移し、向きを溝の図に合わせる。注視点を返す */
  private aim(s: Scene, dist: number, near: Look, asp: number): V {
    const tip = tipAt(s.r),
      up = rise(s, tip),
      q = Math.log(WIDE / dist),
      k = smooth(0.2, 3.4, q),
      far = dist / WIDE,
      th = Math.atan2(tip[2] - C[2], tip[0] - C[0]),
      yaw = mix(FAR.yaw, near.yaw - th, k),
      /* カートリッジの中へ入らないよう、針の軸の下へ来るまでは真上から見ない */
      pitch = mix(FAR.pitch, Math.min(near.pitch, mix(0.8, 1.52, smooth(5.3, 5.7, q))), k),
      d = dist * mix(Math.max(1, 1.32 / asp), Math.max(1, 1.25 / asp), k),
      off = far ** 1.6,
      fwd = 0.076 * d * k,
      at: V = [
        mix(tip[0], 0.4, off) + Math.sin(th) * fwd,
        mix(TOP + up, 6, off),
        mix(tip[2], 0.2, off) - Math.cos(th) * fwd,
      ],
      cp = Math.cos(pitch);
    this.tip = [tip[0], TOP + up * (1 - Math.min(1, s.lift)) + s.lift * SWEEP * ARM, tip[2]];
    this.cam.yaw = yaw;
    this.cam.pitch = pitch;
    this.fov = mix(FOV[0], FOV[1], k);
    this.eye = add(at, [Math.sin(yaw) * cp * d, Math.sin(pitch) * d, Math.cos(yaw) * cp * d]);
    this.vp = mul(persp(this.fov, asp, Math.min(8, d * 0.1), Math.max(420, d * 4)), look(this.eye, at));
    return at;
  }

  private castShadow({ gl, shadow: { p, u, to }, parts }: Gpu, list: readonly Part[], light: M): void {
    gl.enable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, to);
    gl.viewport(0, 0, SHADOW, SHADOW);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(p);
    gl.uniformMatrix4fv(u('uL'), false, light);
    for (const [name, m, skin] of list) {
      if (skin.cast === false) continue;
      gl.uniformMatrix4fv(u('uM'), false, m);
      gl.bindVertexArray(parts[name].vao);
      gl.drawArrays(gl.TRIANGLES, 0, parts[name].n);
    }
  }

  /** 図の点の、画面の座標 */
  at(p: V): [number, number] {
    const q = apply(this.vp, p);
    return [((q[0] + 1) / 2) * this.W, ((1 - q[1]) / 2) * this.H];
  }
  /** 画面の点を、高さ h の面の上の点へ戻す */
  pick(x: number, y: number, h: number): V {
    const { yaw, pitch } = this.cam,
      f: V = [-Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)],
      right: V = [Math.cos(yaw), 0, -Math.sin(yaw)],
      up: V = [-Math.sin(yaw) * Math.sin(pitch), Math.cos(pitch), -Math.cos(yaw) * Math.sin(pitch)],
      t = Math.tan(this.fov / 2),
      a = ((2 * x) / this.W - 1) * t * (this.W / this.H),
      b = (1 - (2 * y) / this.H) * t,
      d = add(add(f, right, a), up, b);
    return add(this.eye, d, (h - this.eye[1]) / d[1]);
  }
}
