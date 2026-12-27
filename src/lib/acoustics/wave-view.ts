/**
 * 音の波形のパネル（components/WavePanel.astro）の制御。渡された音の波形とスペクトルを、パネルの中の表示部へ描く。
 * 表示の切り替え（#p-ov）・表示する長さ（#p-span）・横軸の範囲（#p-fmax）の選択は、ここで持つ。
 * 表示窓の上でポインタを動かすと、その位置の値を表示する（WavePanel の cursor を付けたとき）。
 * 音を作って渡す所（Worker での計算は wave-job.ts、鳴らしている音の受け取りはページ）は含まない。
 * 描く SVG の組み立ては plot.ts（DOM に依存しない）
 */

import { spectra } from '@lib/dsp/fft';
import { toDb } from '@lib/num/db';
import { fmt, fmtR, minus, plain } from '@lib/num/format';
import { Choice } from '@lib/ui/choice';
import { $, setHtml as html, setText as txt } from '@lib/ui/dom';
import { SW } from '@lib/ui/scope';
import { bindWindowCursor } from '@lib/ui/scope-input';
import { OH, specPlot, wavePlot } from './plot';

/** 波形・スペクトルのほかに出す表示（ピアノのハンマーの力）。WavePanel の slot の中に #v-<v> を置く */
export interface ExtraView {
  /** #p-ov の値。表示窓を入れる要素の id は v-<v> */
  v: string;
  /** 線と値の id の接頭辞（#<id>-cur・#<id>-rd） */
  id: string;
  /** 描く。描くものがなければ false（カーソルも動かさない） */
  draw: () => boolean;
  /** 表示窓の x の位置の値と線を表示する */
  cursor: (x: number) => void;
}

export interface WaveViewOpts {
  /** スペクトルの FFT の長さ */
  nfft: number;
  /** 渡された音の終わりから、表示する長さだけを描く（直前の音）。省くと、初めから描く。ポインタの位置の値（f1）は初めから描くときだけ使える */
  tail?: boolean;
  /** 波形の SVG の読み上げ（ピークは Pa）。省くと読み上げは変えない */
  label?: (span: number, peak: number) => string;
  /**
   * 表示窓の上のポインタの位置を値に変換する。スペクトルの値の「何倍」は、この基音の周波数 [Hz] を 1 とする
   * （0 なら出さない）。省くとポインタを受けない（WavePanel の cursor も付けない）。
   * WavePanel の cursor を付けるページは f1 も渡す（片方だけでは、値の要素が空のままになるか、動かない要素が出る）
   */
  f1?: () => number;
  extra?: ExtraView;
}

export class WaveView {
  readonly ov = new Choice($('#p-ov'), () => this.show());
  readonly span = new Choice($('#p-span'), () => this.draw());
  readonly fmax = new Choice($('#p-fmax'), () => this.draw());
  /** パネル（Collapsible）。閉じている間は、音を計算しなくてよい */
  readonly box = $<HTMLDetailsElement>('details.a-wave');
  /** 描いている音のサンプリング周波数 [Hz]。次の音を頼むときに、頼む側が先に新しい値へ変える */
  fs = 48000;
  private y: Float32Array | null = null;
  private spec: Float32Array;
  /** ポインタの位置（表示窓の x）。窓の外なら null */
  private cur: number | null = null;

  constructor(private readonly o: WaveViewOpts) {
    this.spec = new Float32Array(o.nfft / 2 + 1);
    if (o.f1) {
      const ids = ['#w-svg', '#s-svg', ...(o.extra ? [`#${o.extra.id}-svg`] : [])];
      for (const id of ids)
        bindWindowCursor($<SVGSVGElement>(id), OH, (x) => {
          this.cur = x;
          this.drawCursor();
        });
    }
  }

  /** 音 y を渡して描く。seg はスペクトルを取る範囲（省くと初めの nfft 点） */
  set(y: Float32Array, fs: number, seg: Float32Array = y.subarray(0, this.o.nfft)): void {
    const n = this.o.nfft,
      px = new Float32Array(n / 2 + 1);
    this.y = y;
    this.fs = fs;
    spectra(seg, seg, n, 'bh', px, new Float32Array(n / 2 + 1));
    this.spec = px;
    txt('#w-msg', '');
    this.draw();
  }

  /** 音を作れなかった: 前の音の表示を消して知らせる（メッセージは次の set で消える） */
  fail(): void {
    this.y = null;
    for (const id of ['#w-t1', '#s-t1']) $(id).setAttribute('d', '');
    for (const id of ['#w-axes', '#s-axes']) html(id, '');
    for (const id of ['#w-vd', '#w-hd', '#w-st', '#s-x']) txt(id, '');
    if (this.o.label) $('#w-svg').setAttribute('aria-label', '音の波形');
    /* 別の表示（ハンマーの力）は音を使わないので描く。波形とスペクトルは、音がないので描かない */
    this.draw();
    /* ポインタの位置の線と値も消す */
    if (this.o.f1)
      for (const id of ['w', 's']) {
        $(`#${id}-cur`).setAttribute('d', '');
        txt(`#${id}-rd`, '');
      }
    txt('#w-msg', '波形を計算できませんでした。');
  }

  /** 表示の切り替えに合わせて表示窓を出し入れして描く */
  show(): void {
    const { extra } = this.o;
    $('#v-yt').hidden = this.ov.value !== 'yt';
    $('#v-sp').hidden = this.ov.value !== 'sp';
    if (extra) $(`#v-${extra.v}`).hidden = this.ov.value !== extra.v;
    this.cur = null;
    this.draw();
  }

  /** 今の表示を描き直す */
  draw(): void {
    const { extra, tail, label, f1 } = this.o;
    if (extra && this.ov.value === extra.v) {
      if (!extra.draw()) return;
      this.drawCursor();
      return;
    }
    const y = this.y;
    if (!y) return;
    if (this.ov.value === 'yt') {
      const sp = Number(this.span.value),
        seg = tail ? y.subarray(y.length - Math.min(y.length, Math.round(sp * this.fs))) : y,
        w = wavePlot(seg, this.fs, sp);
      $('#w-t1').setAttribute('d', w.d);
      html('#w-axes', w.axes);
      txt('#w-vd', `${plain(w.vd, 3)} Pa`);
      txt('#w-hd', fmt(w.hd, 's', 3));
      let pk = 0;
      for (const v of seg) pk = Math.max(pk, Math.abs(v));
      txt('#w-st', `PEAK ${fmtR(pk, 'Pa', 3)}`);
      if (label) $('#w-svg').setAttribute('aria-label', label(sp, pk));
    } else {
      const fm = Number(this.fmax.value),
        s = specPlot(this.spec, this.fs, this.o.nfft, fm);
      $('#s-t1').setAttribute('d', s.d);
      html('#s-axes', s.axes);
      txt('#s-x', `0–${fmt(fm, 'Hz', 3)}`);
    }
    if (f1) this.drawCursor();
  }

  /** ポインタの位置の線と値 */
  private drawCursor(): void {
    const { extra, nfft, f1 } = this.o,
      sp = this.ov.value === 'sp',
      ex = extra && this.ov.value === extra.v ? extra : null,
      id = sp ? 's' : ex ? ex.id : 'w',
      x = this.cur,
      y = this.y;
    for (const o of ['w', 's', ...(extra ? [extra.id] : [])]) if (o !== id) $(`#${o}-cur`).setAttribute('d', '');
    if (x === null || (!ex && !y)) {
      $(`#${id}-cur`).setAttribute('d', '');
      txt(`#${id}-rd`, '');
      return;
    }
    if (ex) {
      ex.cursor(x);
      return;
    }
    if (!y) return;
    if (sp) {
      const fm = Number(this.fmax.value),
        km = Math.round((fm / this.fs) * nfft),
        c = Math.round((x / SW) * km),
        spec = this.spec;
      let b = c;
      for (let i = Math.max(1, c - 6); i <= Math.min(km, c + 6); i++) if (spec[i] > spec[b]) b = i;
      const f = (b / nfft) * this.fs,
        base = f1?.() ?? 0,
        h = base ? f / base : 0,
        xb = (b / km) * SW;
      $('#s-cur').setAttribute('d', `M${xb.toFixed(1)} 0V${OH}`);
      txt(
        '#s-rd',
        `f ${fmtR(f, 'Hz', 4)}${h > 0.5 ? `（${plain(h, 4, true)} 倍）` : ''}   CH1 ${minus(toDb(spec[b]).toFixed(1))} dB`,
      );
    } else {
      const n = Math.round(Number(this.span.value) * this.fs),
        i = Math.min(y.length - 1, Math.round((x / SW) * n));
      $('#w-cur').setAttribute('d', `M${x.toFixed(1)} 0V${OH}`);
      txt(
        '#w-rd',
        `t ${i ? fmtR(i / this.fs, 's', 4) : '0'}   CH1 ${y[i] >= 0 ? '+' : '−'}${fmtR(Math.abs(y[i]), 'Pa', 4)}`,
      );
    }
  }
}
