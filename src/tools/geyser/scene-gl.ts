/** 立体の図を描く（WebGL2）。空・地面・切り口・木と人・粒の順に重ねる。シェーダは shaders.ts にある */
import { pixelRatio, resizeCanvas } from '@lib/gfx/canvas';
import { getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import { clamp } from '@lib/num/clamp';
import { type Camera, TAN } from './camera';
import { DEPTH, sliceAt } from './conduit';
import { type Moment, USUAL } from './model';
import type { Particles } from './particles';
import * as GLSL from './shaders';
import { BOARD_FLOATS, boards, cutMesh, groundMesh } from './terrain';

/** 深さごとの形と水のようすを渡すテクスチャの幅 */
const SHAPE_W = 256,
  PROFILE_W = 128;
/** 1 度に描ける粒の数と、粒 1 つの数の個数 */
const SPRITES = 9000,
  SPRITE_FLOATS = 10;
/** 粒の種類 */
const DROP = 0,
  STEAM = 1,
  BUBBLE = 2,
  FOAM = 3;
/** 色を付ける水温の範囲 [°C]。凡例と合わせる */
export const COLD = 80,
  HOT = 118;
const tint = (t: number): number => clamp((t - COLD) / (HOT - COLD), 0, 1);

interface Program {
  p: WebGLProgram;
  at: Record<string, WebGLUniformLocation | null>;
}
interface Shape {
  vao: WebGLVertexArrayObject;
  count: number;
}
type Attribute = readonly [slot: number, size: number, offset: number];

export class SceneGL {
  private readonly gl: WebGL2RenderingContext;
  private readonly programs: Record<'sky' | 'ground' | 'cut' | 'board' | 'sprite', Program>;
  private readonly ground: Shape;
  private readonly cut: Shape;
  private readonly board: Shape;
  private readonly sprite: Shape;
  private readonly spriteBuffer: WebGLBuffer;
  private readonly sprites = new Float32Array(SPRITES * SPRITE_FLOATS);
  private count = 0;
  private readonly shapeTexture: WebGLTexture;
  private readonly profileTexture: WebGLTexture;
  /** 図に出している水温と泡の割合・水面・噴出の度合い。急に変わらないようにならす */
  private readonly profile = new Float32Array(PROFILE_W * 4);
  private level = 0;
  private erupting = 0;
  private fresh = true;
  /** 画素の数を減らす割合。描くのが遅い端末で下げる */
  scale = 1;

  /** WebGL2 を使えなければ投げる（getGL2）。描けるようになるのは prepare の後 */
  constructor(private readonly canvas: HTMLCanvasElement) {
    const gl = getGL2(canvas, { alpha: false, antialias: true });
    this.gl = gl;
    const start = (vert: string, frag: string): Program => ({ p: startProgram(gl, vert, frag), at: {} });
    this.programs = {
      sky: start(GLSL.SKY_VERT, GLSL.SKY_FRAG),
      ground: start(GLSL.GROUND_VERT, GLSL.GROUND_FRAG),
      cut: start(GLSL.CUT_VERT, GLSL.CUT_FRAG),
      board: start(GLSL.BOARD_VERT, GLSL.BOARD_FRAG),
      sprite: start(GLSL.SPRITE_VERT, GLSL.SPRITE_FRAG),
    };
    const mesh = groundMesh();
    this.ground = this.shape(mesh.data, 6, [
      [0, 3, 0],
      [1, 3, 3],
    ]);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.index, gl.STATIC_DRAW);
    this.ground.count = mesh.index.length;
    this.cut = this.shape(cutMesh(), 3, [[0, 3, 0]]);
    this.board = this.quads();
    const list = boards();
    this.instances(gl.createBuffer(), BOARD_FLOATS, [
      [1, 4, 0],
      [2, 3, 4],
    ]);
    gl.bufferData(gl.ARRAY_BUFFER, list, gl.STATIC_DRAW);
    this.board.count = list.length / BOARD_FLOATS;
    this.sprite = this.quads();
    this.spriteBuffer = gl.createBuffer();
    this.instances(this.spriteBuffer, SPRITE_FLOATS, [
      [1, 4, 0],
      [2, 4, 4],
      [3, 2, 8],
    ]);
    gl.bindVertexArray(null);
    this.shapeTexture = this.texture();
    const shape = new Float32Array(SHAPE_W * 4);
    for (let i = 0; i < SHAPE_W; i++) {
      const s = sliceAt((i / (SHAPE_W - 1)) * DEPTH);
      shape.set([s.south, s.north, s.span], i * 4);
    }
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, SHAPE_W, 1, 0, gl.RGBA, gl.FLOAT, shape);
    this.profileTexture = this.texture();
  }

  /** シェーダの準備を待つ */
  async prepare(): Promise<void> {
    const { gl } = this;
    await Promise.all(
      Object.values(this.programs).map(async (o) => {
        await programReady(gl, o.p);
        const n = gl.getProgramParameter(o.p, gl.ACTIVE_UNIFORMS) as number;
        for (let i = 0; i < n; i++) {
          const name = gl.getActiveUniform(o.p, i)?.name;
          if (name) o.at[name] = gl.getUniformLocation(o.p, name);
        }
      }),
    );
  }

  /** 次の絵を、ならさずに今の値で描く（条件を変えたとき） */
  jump(): void {
    this.fresh = true;
  }

  /* ---------- 準備 ---------- */
  private point(stride: number, list: readonly Attribute[], per = 0): void {
    const { gl } = this;
    for (const [slot, size, offset] of list) {
      gl.enableVertexAttribArray(slot);
      gl.vertexAttribPointer(slot, size, gl.FLOAT, false, stride * 4, offset * 4);
      gl.vertexAttribDivisor(slot, per);
    }
  }
  private shape(data: Float32Array, stride: number, list: readonly Attribute[]): Shape {
    const { gl } = this,
      vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    this.point(stride, list);
    return { vao, count: data.length / stride };
  }
  /** 四角形 1 枚の頂点配列 */
  private quads(): Shape {
    return this.shape(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), 2, [[0, 2, 0]]);
  }
  /** いまの頂点配列に、1 枚ごとに変わる属性を足す */
  private instances(buffer: WebGLBuffer, stride: number, list: readonly Attribute[]): void {
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, buffer);
    this.point(stride, list, 1);
  }
  private texture(): WebGLTexture {
    const { gl } = this,
      t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    return t;
  }

  /* ---------- 描画 ---------- */
  private use({ p, at }: Program, cam: Camera, time: number): Program['at'] {
    const { gl } = this;
    gl.useProgram(p);
    if (at.M) gl.uniformMatrix4fv(at.M, false, cam.matrix);
    if (at.eye) gl.uniform3f(at.eye, ...cam.eye);
    if (at.tm) gl.uniform1f(at.tm, time % 500);
    return at;
  }

  /** 図に出す値を m に寄せる。dt は前の絵からの見た目の秒 */
  private follow(m: Moment, dt: number): void {
    const slow = (rate: number): number => (this.fresh ? 1 : 1 - Math.exp(-rate * dt)),
      erupting = m.phase === 'erupt';
    this.erupting += ((erupting ? 1 : 0) - this.erupting) * slow(4);
    this.level += (m.level - this.level) * slow(12);
    const k = slow(10),
      { profile } = this;
    for (let i = 0; i < PROFILE_W; i++) {
      const x = ((1 - i / (PROFILE_W - 1)) * DEPTH) / m.dz - 0.5,
        a = clamp(Math.floor(x), 0, m.n - 1),
        b = Math.min(m.n - 1, a + 1),
        u = clamp(x - a, 0, 1),
        upper = x > m.n - 1 && !erupting,
        warm = upper ? tint(m.upperTemp) : tint(m.temp[a]) * (1 - u) + tint(m.temp[b]) * u,
        froth = upper ? m.lift : m.bubbles[a] * (1 - u) + m.bubbles[b] * u;
      profile[i * 4] += (warm - profile[i * 4]) * k;
      profile[i * 4 + 1] += (froth - profile[i * 4 + 1]) * k;
    }
    this.fresh = false;
  }

  draw(m: Moment, cam: Camera, grains: Particles, dt: number): void {
    const { gl, canvas, programs } = this,
      { time } = grains;
    resizeCanvas(canvas, canvas.clientWidth, canvas.clientHeight, pixelRatio(2) * this.scale, 2);
    const W = canvas.width,
      H = canvas.height;
    cam.update(W / H);
    this.follow(m, dt);
    gl.viewport(0, 0, W, H);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    let at = this.use(programs.sky, cam, time);
    const wide = (TAN * W) / H;
    gl.depthMask(false);
    gl.uniform3f(at.F, ...cam.forward);
    gl.uniform3f(at.R, cam.right[0] * wide, cam.right[1] * wide, cam.right[2] * wide);
    gl.uniform3f(at.U, cam.up[0] * TAN, cam.up[1] * TAN, cam.up[2] * TAN);
    /* 頂点は番号から作るので、中身のある頂点配列なら何でもよい */
    gl.bindVertexArray(this.cut.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthMask(true);

    at = this.use(programs.ground, cam, time);
    gl.uniform1f(at.wet, grains.wet);
    gl.bindVertexArray(this.ground.vao);
    gl.drawElements(gl.TRIANGLES, this.ground.count, gl.UNSIGNED_INT, 0);

    at = this.use(programs.cut, cam, time);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.profileTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, PROFILE_W, 1, 0, gl.RGBA, gl.FLOAT, this.profile);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.shapeTexture);
    gl.uniform1i(at.shp, 0);
    gl.uniform1i(at.prf, 1);
    gl.uniform1f(at.lev, this.level);
    gl.uniform1f(at.lift, m.lift);
    gl.uniform1f(at.er, this.erupting);
    gl.uniform1f(at.heat, Math.min(1.5, Math.sqrt(m.c.heat / USUAL.heat)));
    gl.uniform1f(at.side, m.c.side ? 1 : 0);
    gl.uniform1f(at.neck, m.c.neck > 0.3 ? 1 : 0);
    gl.uniform1f(at.px, (((cam.aim?.dist ?? 0) * TAN) / H) * 2.2);
    gl.bindVertexArray(this.cut.vao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, this.cut.count);

    at = this.use(programs.board, cam, time);
    gl.uniform3f(at.R, ...cam.right);
    gl.bindVertexArray(this.board.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.board.count);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    at = this.use(programs.sprite, cam, time);
    gl.uniform3f(at.R, ...cam.right);
    gl.uniform3f(at.U, ...cam.up);
    gl.uniform2f(at.vp, W, H);
    this.drawGrains(grains);
    gl.depthMask(true);
  }

  private put(...v: number[]): void {
    if (this.count < SPRITES) this.sprites.set(v, this.count++ * SPRITE_FLOATS);
  }
  private flush(): void {
    const { gl, count } = this;
    this.count = 0;
    if (!count) return;
    gl.bindVertexArray(this.sprite.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.spriteBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.sprites.subarray(0, count * SPRITE_FLOATS), gl.DYNAMIC_DRAW);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
  }
  private drawGrains({ puffs, drops, bubbles, falls }: Particles): void {
    const { gl } = this;
    for (const p of puffs) {
      const a = 0.42 * Math.min(1, p.age * 2.5) * (1 - p.age / p.life) ** 1.3 * Math.min(1, p.thick);
      this.put(p.x, p.y, p.z, a, ...p.look, p.size, STEAM, 1);
    }
    for (const d of drops)
      if (d.foam) {
        const a = 0.5 * Math.max(0, 1 - d.age / 4.5);
        this.put(d.x, d.y, d.z, a, d.seed, (d.seed * 3.1) % 1, (d.seed * 7.7) % 1, d.size, FOAM, 3);
      }
    for (const d of drops) if (!d.foam) this.put(d.x, d.y, d.z, 0.6, d.vx, d.vy, d.vz, d.size, DROP, 1);
    this.flush();
    /* 縦穴の中の粒は、切り口の手前に重ねる */
    gl.disable(gl.DEPTH_TEST);
    for (const b of bubbles) this.put(b.x, 0, -b.depth, 0.9, 0, 0, 0, b.size, BUBBLE, 1);
    for (const f of falls) this.put(f.x, 0, -f.depth, 0.75, f.vx, 0, -f.v - 1, 0.018, DROP, 1);
    this.flush();
  }
}
