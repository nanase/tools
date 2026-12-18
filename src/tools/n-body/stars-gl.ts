/**
 * 多数の星の面（WebGL2）。光を半精度の面に足し込み、1 − e^(−x) で白へ飽和させる。
 * 残像は前のコマの面を視点の動きに合わせて写し直しながら薄め、その上に 1 コマ分の移動を線で足す
 */
import { buildProgram, getGL2 } from '@lib/gfx/gl';

/** 星の配列（視点の座標、Float32）。cur・prev は [x, y]、col は [r, g, b]、sk は [大きさ, 0] */
export interface StarBuf {
  n: number;
  cur: Float32Array;
  prev: Float32Array;
  col: Float32Array;
  sk: Float32Array;
}

/** 1 コマの描き方 */
export interface StarFrame {
  /** 視点の中心と倍率（px / 長さ） */
  cx: number;
  cy: number;
  s: number;
  trail: 'long' | 'short' | 'none';
  /** 時刻が進んだ（残像を薄めて移動の線を足す） */
  advance: boolean;
  gain: number;
}

export interface StarGL {
  readonly kind: 'webgl2';
  resize(w: number, h: number): void;
  upload(G: StarBuf, sk: boolean): void;
  frame(o: StarFrame): void;
  clearTrails(): void;
  blank(): void;
}

const SEG_V = `#version 300 es
layout(location=0) in vec2 c;layout(location=1) in vec2 p0;layout(location=2) in vec2 p1;layout(location=3) in vec3 col;layout(location=4) in vec2 sk;
uniform vec2 cam;uniform float sc;uniform vec2 res;uniform float gain;
out vec3 vC;out float vS;
void main(){vec2 a=(p0-cam)*sc,b=(p1-cam)*sc,d=b-a;float L=length(d);vec2 u=L>1e-3?d/L:vec2(1.,0.),n=vec2(-u.y,u.x);
 float w=max(1.1,sk.x*.6);vec2 p=mix(a,b,c.x)+n*w*c.y;gl_Position=vec4(p*2./res,0.,1.);
 vC=col*gain*.075*pow(2.*w/(L+2.*w),.45);vS=c.y;}`;
const SEG_F = `#version 300 es
precision mediump float;in vec3 vC;in float vS;out vec4 o;void main(){float k=1.-vS*vS;o=vec4(vC*k,1.);}`;
const PT_V = `#version 300 es
layout(location=2) in vec2 p;layout(location=3) in vec3 col;layout(location=4) in vec2 sk;
uniform vec2 cam;uniform float sc;uniform vec2 res;uniform float gain;uniform float dpr;
out vec3 vC;out float vR;
void main(){vec2 a=(p-cam)*sc;gl_Position=vec4(a*2./res,0.,1.);float r=sk.x*dpr;float s=max(r*4.,4.);gl_PointSize=s;vR=r/(s*.5);vC=col*gain;}`;
const PT_F = `#version 300 es
precision mediump float;in vec3 vC;in float vR;out vec4 o;
void main(){vec2 q=gl_PointCoord*2.-1.;float d2=dot(q,q);if(d2>1.)discard;float core=exp(-d2/(vR*vR)*1.6);o=vec4(vC*core*1.25,1.);}`;
const FS_V = `#version 300 es
out vec2 uv;void main(){vec2 v=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));uv=v;gl_Position=vec4(v*2.-1.,0.,1.);}`;
const FADE_F = `#version 300 es
precision highp float;in vec2 uv;uniform sampler2D tex;uniform float k;uniform vec2 off;uniform float f;out vec4 o;
void main(){vec2 q=(uv-.5)*k+.5+off;if(q.x<0.||q.y<0.||q.x>1.||q.y>1.){o=vec4(0.);return;}o=vec4(texture(tex,q).rgb*f,1.);}`;
const COMP_F = `#version 300 es
precision highp float;in vec2 uv;uniform sampler2D tr;uniform sampler2D fr;uniform float ex;uniform float tg;out vec4 o;
void main(){vec3 x=(texture(tr,uv).rgb*tg+texture(fr,uv).rgb)*ex;vec3 c=1.-exp(-x);float l=dot(c,vec3(.3,.5,.2));c=mix(c,vec3(l),-.08);o=vec4(c,1.);}`;

interface Prog {
  p: WebGLProgram;
  u: Record<string, WebGLUniformLocation | null>;
}

/** WebGL2 の星の面を作る。使えなければ投げる。dpr は描くときの画素の倍率 */
export function makeStarGL(cv: HTMLCanvasElement, dpr: () => number): StarGL {
  const gl = getGL2(cv, {
    antialias: false,
    alpha: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: false,
    preserveDrawingBuffer: true,
  });
  const hf = !!gl.getExtension('EXT_color_buffer_float');
  const IF = hf ? gl.RGBA16F : gl.RGBA8,
    TY = hf ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
  const prog = (v: string, f: string): Prog => {
    const p = buildProgram(gl, v, f),
      u: Prog['u'] = {},
      nu = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < nu; i++) {
      const a = gl.getActiveUniform(p, i);
      if (a) u[a.name] = gl.getUniformLocation(p, a.name);
    }
    return { p, u };
  };
  const segP = prog(SEG_V, SEG_F),
    ptP = prog(PT_V, PT_F),
    fadeP = prog(FS_V, FADE_F),
    compP = prog(FS_V, COMP_F);
  const corner = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, corner);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, -1, 0, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
  const bPrev = gl.createBuffer(),
    bCur = gl.createBuffer(),
    bCol = gl.createBuffer(),
    bSk = gl.createBuffer();
  const attr = (loc: number, buf: WebGLBuffer, size: number, div: number): void => {
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(loc, div);
  };
  const vaoSeg = gl.createVertexArray();
  gl.bindVertexArray(vaoSeg);
  attr(0, corner, 2, 0);
  attr(1, bPrev, 2, 1);
  attr(2, bCur, 2, 1);
  attr(3, bCol, 3, 1);
  attr(4, bSk, 2, 1);
  const vaoPt = gl.createVertexArray();
  gl.bindVertexArray(vaoPt);
  attr(2, bCur, 2, 0);
  attr(3, bCol, 3, 0);
  attr(4, bSk, 2, 0);
  const vaoFs = gl.createVertexArray();
  gl.bindVertexArray(null);
  let tex: WebGLTexture[] = [],
    fbo: WebGLFramebuffer[] = [],
    w = 0,
    h = 0,
    cur = 0,
    lastCam: { x: number; y: number; s: number } | null = null,
    nUp = 0;
  const mkTarget = (): [WebGLTexture, WebGLFramebuffer] => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, IF, w, h, 0, gl.RGBA, TY, null);
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    return [t, f];
  };
  const setCommon = (pr: Prog, c: { x: number; y: number; s: number }): void => {
    gl.useProgram(pr.p);
    gl.uniform2f(pr.u.cam, c.x, c.y);
    gl.uniform1f(pr.u.sc, c.s * dpr());
    gl.uniform2f(pr.u.res, w, h);
  };
  return {
    kind: 'webgl2',
    resize(W2, H2) {
      if (W2 === w && H2 === h) return;
      w = W2;
      h = H2;
      for (const t of tex) gl.deleteTexture(t);
      for (const f of fbo) gl.deleteFramebuffer(f);
      tex = [];
      fbo = [];
      for (let i = 0; i < 3; i++) {
        const [t, f] = mkTarget();
        tex.push(t);
        fbo.push(f);
      }
      lastCam = null;
    },
    clearTrails() {
      for (let i = 0; i < 2; i++) {
        if (!fbo[i]) continue;
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo[i]);
        gl.clearColor(0, 0, 0, 1);
        gl.clear(gl.COLOR_BUFFER_BIT);
      }
      lastCam = null;
    },
    upload(G, sk) {
      gl.bindBuffer(gl.ARRAY_BUFFER, bCur);
      gl.bufferData(gl.ARRAY_BUFFER, G.cur, gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, bPrev);
      gl.bufferData(gl.ARRAY_BUFFER, G.prev, gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, bCol);
      gl.bufferData(gl.ARRAY_BUFFER, G.col, gl.DYNAMIC_DRAW);
      if (sk) {
        gl.bindBuffer(gl.ARRAY_BUFFER, bSk);
        gl.bufferData(gl.ARRAY_BUFFER, G.sk, gl.STATIC_DRAW);
      }
      nUp = G.n;
    },
    frame(o) {
      const c = { x: o.cx, y: o.cy, s: o.s },
        D = dpr();
      gl.viewport(0, 0, w, h);
      const f = { none: 0, short: 0.9, long: 0.985 }[o.trail],
        a = cur,
        b = 1 - cur;
      if (!f) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo[a]);
        gl.clearColor(0, 0, 0, 1);
        gl.clear(gl.COLOR_BUFFER_BIT);
      } else {
        const moved = !lastCam || lastCam.x !== c.x || lastCam.y !== c.y || lastCam.s !== c.s;
        if (o.advance || moved) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, fbo[b]);
          gl.disable(gl.BLEND);
          gl.useProgram(fadeP.p);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, tex[a]);
          gl.uniform1i(fadeP.u.tex, 0);
          const lc = lastCam ?? c,
            k = lc.s / c.s;
          gl.uniform1f(fadeP.u.k, k);
          gl.uniform2f(fadeP.u.off, ((c.x - lc.x) * lc.s * D) / w, ((c.y - lc.y) * lc.s * D) / h);
          gl.uniform1f(fadeP.u.f, o.advance ? f : 1);
          gl.bindVertexArray(vaoFs);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
          if (o.advance && nUp) {
            gl.enable(gl.BLEND);
            gl.blendFunc(gl.ONE, gl.ONE);
            setCommon(segP, c);
            gl.uniform1f(segP.u.gain, o.gain);
            gl.bindVertexArray(vaoSeg);
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, nUp);
          }
          cur = b;
        }
      }
      lastCam = c;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo[2]);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (nUp) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        setCommon(ptP, c);
        gl.uniform1f(ptP.u.gain, o.gain);
        gl.uniform1f(ptP.u.dpr, D);
        gl.bindVertexArray(vaoPt);
        gl.drawArrays(gl.POINTS, 0, nUp);
      }
      gl.disable(gl.BLEND);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.useProgram(compP.p);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex[cur]);
      gl.uniform1i(compP.u.tr, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, tex[2]);
      gl.uniform1i(compP.u.fr, 1);
      gl.uniform1f(compP.u.ex, 1);
      gl.uniform1f(compP.u.tg, f ? (o.trail === 'long' ? 0.55 : 1) : 0);
      gl.bindVertexArray(vaoFs);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindVertexArray(null);
    },
    blank() {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      nUp = 0;
    },
  };
}
