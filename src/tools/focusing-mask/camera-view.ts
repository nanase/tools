/**
 * フォーカシングマスクのページのカメラの映像: 今の像にトーンを掛けて拡大と中心の通りに描き、中心の拡大と、
 * 光条の解析の線・穴の像の予測を重ねる
 */

import { pixelRatio } from '@lib/gfx/canvas';
import type { Choice } from '@lib/ui/choice';
import { $, setText as txt } from '@lib/ui/dom';
import { toRgba } from './camera';
import { BASE, betaOf, RAD_AS, ZMAX, ZMIN } from './cond';
import { spot } from './geometry';
import { fitBahtinov } from './measure';
import type { Img } from './optics';
import { sig } from './params';
import { sgn } from './plot';
import { lum } from './raster';
import { extent, V } from './state';
import { zoomText } from './text';

/** カメラの映像が読むページの状態と、ほかの部分の操作（client.ts が渡す） */
export interface CameraViewCtx {
  st$: Choice<'lin' | 'asinh'>;
  cm$: Choice<'color' | 'mono'>;
  ov$: Choice<'on' | 'off'>;
  results(meas: number | null, Y: Float64Array | null, n: number): void;
}

export function createCameraView(hooks: CameraViewCtx) {
  const { st$, cm$, ov$ } = hooks,
    svc = $<HTMLCanvasElement>('#sv-c'),
    zmc = $<HTMLCanvasElement>('#zm-c'),
    ov = $<SVGSVGElement>('#sv-ov');

  /** 映像・重ねる線・計算結果（計算の結果が来るたび） */
  function draw(): void {
    const c = V.C,
      fr = V.frame;
    const noImg = c.src === 'image' && !c.obj;
    $('#sv-zm').hidden = !!c.obj || noImg;
    /* 画像を選ぶまでは拡大の操作と画素の表示を隠し、ドロップの領域と重ねない */
    $('#sv .sv-z').hidden = noImg;
    $('#sv-lab').hidden = noImg;
    if (!fr || noImg) {
      fc.width = fc.height = 1;
      levels = [];
      view();
      if (noImg) hooks.results(null, null, 0);
      return;
    }
    const n = fr.n;
    /* 露出: マスクなしで合焦した 0 等の星像の最も明るい画素を、リニアで 2500 倍飽和させる明るさを ×1 とする。
       画像は、白い所の 1 平方秒角あたりの等級から、カメラの 1 画素に入る明るさにする */
    const pk = V.ref?.peak || 1e-3,
      lin = st$.value === 'lin',
      bright = c.obj?.kind === 'raster' ? 10 ** (-0.4 * c.sb) * (betaOf(c) / RAD_AS) ** 2 : 10 ** (-0.4 * c.mag),
      gain = c.ex * bright * (lin ? 2500 / pk : 40 / pk);
    let img: Img = fr;
    if (cm$.value === 'mono') {
      const Y = lum(fr);
      img = { ...fr, r: Y, g: Y, b: Y };
    }
    const px = toRgba(img, gain, lin ? 'lin' : 'asinh');
    if (fc.width !== n) fc.width = fc.height = n;
    fc.getContext('2d')?.putImageData(new ImageData(px, n, n), 0, 0);
    levels = [fc];
    ovl.length = 0;
    if (fr.key) {
      /* 光源の像では、光条の解析と中心の拡大を使わない */
      view();
      hooks.results(null, null, n);
      return;
    }
    /* 中心の拡大（×4 の範囲を画素のまま） */
    const zn = Math.max(8, Math.round(n / 4 / 2) * 2),
      z0 = (n - zn) / 2,
      zctx = zmc.getContext('2d');
    if (zctx) {
      const sub = {
        n: zn,
        px: fr.px,
        r: new Float64Array(zn * zn),
        g: new Float64Array(zn * zn),
        b: new Float64Array(zn * zn),
      };
      for (let y = 0; y < zn; y++)
        for (let x = 0; x < zn; x++) {
          const i = (y + z0) * n + x + z0,
            o = y * zn + x;
          sub.r[o] = img.r[i];
          sub.g[o] = img.g[i];
          sub.b[o] = img.b[i];
        }
      if (zmc.width !== zn) zmc.width = zmc.height = zn;
      zctx.putImageData(new ImageData(toRgba(sub, gain / 6, lin ? 'lin' : 'asinh'), zn, zn), 0, 0);
    }

    /* 光条の解析（バーティノフ）と、穴の像の位置の予測 */
    const Y = lum(fr),
      th = c.m.th,
      blur = Math.abs(V.dz) / c.N / c.cam.pitch + (c.cam.see * 4.848e-6 * c.f * 1e3) / c.cam.pitch,
      half = Math.max(3, 0.8 * blur + 2),
      r0 = Math.max(6, (1.6 * half) / Math.sin(th)),
      r1 = n * 0.45;
    let meas: number | null = null;
    const ln = (a: number, q: number, cls: string) => {
      /* 向き a（y は上）、法線の向きの位置 q（画素）の直線を、像の端まで */
      const d = [Math.cos(a), Math.sin(a)],
        nn = [-Math.sin(a), Math.cos(a)],
        L = n,
        p = (t: number) => [n / 2 + nn[0] * q + d[0] * t, n / 2 - (nn[1] * q + d[1] * t)];
      const [x0, y0] = p(-L),
        [x1, y1] = p(L);
      ovl.push({ k: 'l', cls, x0, y0, x1, y1 });
    };
    if (c.kind === 'bahtinov' && r1 > r0 + 4) {
      const fit = fitBahtinov(Y, n, c.m.rot, th, r0, r1, half, 0.5);
      meas = fit.off * c.cam.pitch;
      ln(c.m.rot, fit.mid, 'l1');
      ln(c.m.rot + th, fit.qa, 'l2');
      ln(c.m.rot - th, fit.qb, 'l2');
      ovl.push({
        k: 'c',
        cls: 'cx',
        x0: n / 2 - Math.sin(c.m.rot) * fit.cross,
        y0: n / 2 - Math.cos(c.m.rot) * fit.cross,
      });
    } else if (c.kind === 'hartmann' || c.kind === 'scheiner' || c.kind === 'tri' || c.kind === 'carey') {
      /* 幾何光学の予測: 区画の像の位置（穴）と光条（格子） */
      for (const s of V.S) {
        const [x, y] = spot(s, c.D, c.f, V.dz).map((v) => v / c.cam.pitch);
        if (s.dir) {
          const a = Math.atan2(s.dir[1], s.dir[0]),
            q = -Math.sin(a) * x + Math.cos(a) * y;
          ln(a, q, 'l2');
        } else ovl.push({ k: 'c', cls: 'sp', x0: n / 2 + x, y0: n / 2 - y });
      }
    }
    view();
    hooks.results(meas, Y, n);
  }

  /** 重ねる線と点（カメラの像の画素の座標） */
  const ovl: { k: 'l' | 'c'; cls: string; x0: number; y0: number; x1?: number; y1?: number }[] = [];
  /** トーンを掛けたカメラの像（拡大・移動ではこれを描き直すだけ） */
  const fc = document.createElement('canvas');
  /** fc を 1/2 ずつ縮めた像（引いて 1 画素が表示の 1 画素より小さくなったときに使う。初めの要素が fc） */
  let levels: HTMLCanvasElement[] = [];
  function level(i: number): HTMLCanvasElement {
    while (levels.length <= i) {
      const a = levels[levels.length - 1],
        b = document.createElement('canvas');
      b.width = Math.max(1, Math.ceil(a.width / 2));
      b.height = Math.max(1, Math.ceil(a.height / 2));
      const ctx = b.getContext('2d');
      if (ctx) {
        /* ちょうど 1/2 の双一次は、2×2 の画素の平均になる */
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(a, 0, 0, a.width / 2, a.height / 2);
      }
      levels.push(b);
    }
    return levels[i];
  }

  /** 今の拡大と中心で、映像と重ねる線を描く。像の外は黒 */
  function view(): void {
    const fr = V.frame,
      ctx = svc.getContext('2d');
    if (!ctx) return;
    const W = Math.max(1, Math.round(svc.clientWidth * pixelRatio(2)));
    V.zoom = Math.max(ZMIN, Math.min(ZMAX, V.zoom));
    const sw = BASE / V.zoom,
      lim = Math.max(0, extent() - sw / 2);
    /* 中心を、像の外へ出ない範囲に戻す */
    V.vx = Math.max(-lim, Math.min(lim, V.vx));
    V.vy = Math.max(-lim, Math.min(lim, V.vy));
    if (svc.width !== W) svc.width = svc.height = W;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, W);
    const wx = V.vx - sw / 2,
      wy = V.vy - sw / 2,
      k = W / sw;
    if (fr && levels.length) {
      const e = fr.n * fr.s,
        x0 = Math.max(wx, fr.ox),
        y0 = Math.max(wy, fr.oy),
        x1 = Math.min(wx + sw, fr.ox + e),
        y1 = Math.min(wy + sw, fr.oy + e);
      if (x1 > x0 && y1 > y0) {
        /* 像の 1 画素が表示の 1 画素より小さいときは、縮めた像から引く */
        let lv = 0;
        while (fr.s * k * 2 ** lv < 1 && lv < 10) lv++;
        const im = level(lv),
          q = fr.s * 2 ** lv;
        /* カメラの 1 画素が 3 表示画素より大きいときは、画素のまま（ぼかさない） */
        ctx.imageSmoothingEnabled = q * k < 3;
        ctx.drawImage(
          im,
          (x0 - fr.ox) / q,
          (y0 - fr.oy) / q,
          (x1 - x0) / q,
          (y1 - y0) / q,
          (x0 - wx) * k,
          (y0 - wy) * k,
          (x1 - x0) * k,
          (y1 - y0) * k,
        );
      }
    }
    const ox = fr ? fr.ox : -sw / 2,
      oy = fr ? fr.oy : -sw / 2;
    ov.setAttribute('viewBox', `${(wx - ox).toFixed(3)} ${(wy - oy).toFixed(3)} ${sw.toFixed(3)} ${sw.toFixed(3)}`);
    const r = (4 * sw) / Math.max(1, svc.clientWidth);
    ov.innerHTML =
      ov$.value === 'on' && fr && !fr.key
        ? ovl
            .map((o) =>
              o.k === 'l'
                ? `<path class="ln ${o.cls}" d="M${o.x0.toFixed(2)} ${o.y0.toFixed(2)}L${o.x1?.toFixed(2)} ${o.y1?.toFixed(2)}"/>`
                : `<circle class="${o.cls}" cx="${o.x0.toFixed(2)}" cy="${o.y0.toFixed(2)}" r="${r.toFixed(3)}"/>`,
            )
            .join('')
        : '';
    const arcs = (betaOf(V.C) / RAD_AS).toPrecision(3),
      vis = Math.round(sw);
    txt('#sv-lab', `${vis} × ${vis} px（${sig(V.C.cam.pitch, 3)} µm）· ${arcs}″/px`);
    txt('#zm-v', `×${zoomText(V.zoom)}`);
    $<HTMLButtonElement>('#zm-in').disabled = V.zoom >= ZMAX - 1e-9;
    $<HTMLButtonElement>('#zm-out').disabled = V.zoom <= ZMIN + 1e-9;
    svc.classList.toggle('pan', lim > 0.5);
    svc.setAttribute('aria-label', `カメラの映像。ピントの位置 ${sgn(V.dz)} µm、拡大 ×${zoomText(V.zoom)}`);
  }

  return { draw, view };
}
