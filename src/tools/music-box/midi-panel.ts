/** MIDI の曲のどこを円筒に入れるかを選ぶ所: 曲の全体の図・始まりの小節・小節の数・取り込みの結果 */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { type Choice, MidiFileBox } from '@lib/music/midi-file-box';
import type { Smf } from '@lib/music/smf';
import { clamp } from '@lib/num/clamp';
import { $, setText } from '@lib/ui/dom';
import { ParamGroup } from '@lib/ui/param';
import { cssVars, onThemeChange } from '@lib/ui/theme';
import { BARS, FROM } from './params';
import { barAt, barsIn, shiftFor, type Taken, take } from './take';
import { HIGH, LOW, REV_MAX, type Work } from './work';

/** 円筒に入れた所と、選んだパート */
export interface Range {
  from: number;
  bars: number;
  choice: Choice;
  say: string;
}
/** 1 周に入れる長さの初めの値 [秒] */
const FIRST_SEC = 31;

export interface MidiHost {
  /** 取り込んだ曲を円筒に入れる。fresh はファイルを開いた直後 */
  put: (w: Work, fresh: boolean) => void;
}
/** 取り込みの結果の文 */
export function report(t: Taken): string {
  const lost = [
      ...(t.noTooth ? [`歯が足りない ${t.noTooth} 音`] : []),
      ...(t.tooClose ? [`同じ歯で間が短すぎる ${t.tooClose} 音`] : []),
    ],
    x = Math.max(t.speed, 1 / t.speed);
  return [
    `${t.all} 音のうち ${t.work.pins.length} 音をピンにしました。`,
    lost.length ? `${lost.join('と')}は省いています。` : '',
    t.folded ? `音域から外れる ${t.folded} 音はオクターブを変えています。` : '',
    x > 1.15
      ? `1 周の時間に限りがあるため、元の曲の約 ${x.toFixed(1)} 倍${t.speed > 1 ? 'の速さで' : 'の時間をかけて'}演奏します。`
      : '',
  ].join('');
}

export class MidiPanel {
  range: Range | null = null;
  readonly file: MidiFileBox;
  private from = 0;
  private bars = 8;
  private opened: Smf | null = null;
  private readonly cv = $<HTMLCanvasElement>('#mbx-map');
  private readonly rows: ParamGroup<'from' | 'bars'>;

  constructor(
    sel: HTMLSelectElement,
    private readonly o: MidiHost,
  ) {
    this.file = new MidiFileBox(sel, {
      pick: 'many',
      inst: 'オルゴール',
      range: () => [LOW, HIGH],
      shiftOf: (ps) => {
        const smf = this.file.smf;
        return smf
          ? shiftFor(
              smf,
              ps.flatMap((p) => p.notes),
              this.from,
              this.bars,
            )
          : 0;
      },
      defaults: (ps) => new Map(ps.filter((p) => !p.drum).map((p) => [p.id, true] as const)),
      changed: () => this.fill(false),
      say: (m) => setText($('#mbx-midi-msg'), m),
    });
    this.rows = new ParamGroup<'from' | 'bars'>(
      [FROM, BARS],
      (v, k) => {
        const { smf } = this.file;
        if (!k || !smf) return;
        this.from = clamp(v.from - 1, 0, smf.starts.length - 1);
        this.bars = clamp(v.bars, 1, barsIn(smf, this.from, REV_MAX));
        this.numbers();
        if (this.range?.from !== this.from || this.range.bars !== this.bars) this.fill(false);
      },
      null,
      { save: false },
    );
    this.bind();
    new ResizeObserver(() => this.draw()).observe(this.cv);
    onThemeChange(() => this.draw());
  }
  /** 新しく開いたファイルか。真なら、曲の先頭から取り込む */
  openFresh(): boolean {
    const { smf } = this.file;
    if (!smf || this.opened === smf) return false;
    this.opened = smf;
    this.from = 0;
    this.bars = barsIn(smf, 0, FIRST_SEC);
    this.rows.update('from', { max: smf.starts.length });
    this.numbers();
    this.fill(true);
    return true;
  }
  /** 取り消しで、円筒に入れた所の表示も戻す */
  restore(r: Range): void {
    this.range = r;
    this.from = r.from;
    this.bars = r.bars;
    this.file.choice = new Map(r.choice);
    this.file.redraw();
    this.limits();
    this.numbers();
    setText($('#mbx-took'), r.say);
    this.draw();
  }
  /** 始まりの小節で変わる、小節の数の上限と初めの値 */
  private limits(): void {
    const { smf } = this.file;
    if (smf) this.rows.update('bars', { v: barsIn(smf, this.from, FIRST_SEC), max: barsIn(smf, this.from, REV_MAX) });
  }
  private numbers(): void {
    this.rows.set('from', this.from + 1, { silent: true });
    this.rows.set('bars', this.bars, { silent: true });
  }
  private notes() {
    return this.file
      .selected()
      .filter((p) => !p.drum)
      .flatMap((p) => p.notes);
  }
  private fill(fresh: boolean): void {
    const { file, from, bars } = this,
      { smf } = file;
    if (!smf) return;
    file.redraw();
    const t = take(smf, this.notes(), file.shift, from, bars),
      say = report(t);
    this.o.put(t.work, fresh);
    this.range = { from, bars, choice: new Map(file.choice), say };
    setText($('#mbx-took'), say);
    this.limits();
    this.draw();
  }
  draw(): void {
    const { cv, from, bars } = this,
      { smf } = this.file,
      w = cv.clientWidth,
      h = cv.clientHeight,
      g = w && h && smf ? fitContext(cv, w, h, pixelRatio(2)) : null;
    if (!g || !smf) return;
    const css = cssVars(),
      end = barAt(smf, smf.starts.length),
      X = (b: number): number => (b / end) * w,
      a = X(barAt(smf, from)),
      b = X(barAt(smf, from + bars)),
      wide = Math.max(3, b - a),
      ns = this.notes();
    let lo = 127,
      hi = 0;
    for (const { n } of ns) {
      lo = Math.min(lo, n);
      hi = Math.max(hi, n);
    }
    g.fillStyle = css('--screen');
    g.fillRect(0, 0, w, h);
    g.fillStyle = css('--grid-2');
    g.fillRect(a, 0, wide, h);
    const [on, off] = [css('--ch1'), css('--ink-3')];
    for (const n of ns) {
      const x = X(n.t);
      g.fillStyle = x >= a - 0.01 && x < b ? on : off;
      g.fillRect(x, 4 + ((hi - n.n) / Math.max(1, hi - lo)) * (h - 10), Math.max(1.5, X(n.d) - 0.5), 2);
    }
    g.strokeStyle = css('--ink');
    g.lineWidth = 1.5;
    g.strokeRect(a + 0.75, 0.75, wide - 1.5, h - 1.5);
  }
  /** 図をドラッグして、円筒に入れる所を動かす。離したときに取り込み直す */
  private bind(): void {
    const { cv } = this;
    /** つかんだ小節が、入れる範囲の先頭から何小節目か */
    let grip = 0;
    const barOf = (e: PointerEvent, smf: Smf): number => {
        const r = cv.getBoundingClientRect(),
          b = clamp((e.clientX - r.left) / r.width, 0, 0.9999) * barAt(smf, smf.starts.length);
        let i = 0;
        while (i < smf.starts.length - 1 && smf.starts[i + 1] <= b) i++;
        return i;
      },
      move = (i: number, smf: Smf): void => {
        this.from = clamp(i, 0, Math.max(0, smf.starts.length - this.bars));
        this.draw();
      };
    cv.addEventListener('pointerdown', (e) => {
      const { smf } = this.file;
      if (!smf || e.button) return;
      cv.setPointerCapture(e.pointerId);
      const i = barOf(e, smf);
      /* 入れる所の中を押したらつかみ、外を押したらそこを真ん中にする */
      grip = i >= this.from && i < this.from + this.bars ? i - this.from : Math.floor(this.bars / 2);
      move(i - grip, smf);
    });
    cv.addEventListener('pointermove', (e) => {
      const { smf } = this.file;
      if (smf && cv.hasPointerCapture(e.pointerId)) move(barOf(e, smf) - grip, smf);
    });
    cv.addEventListener('pointerup', () => {
      const { smf } = this.file;
      if (!smf || this.from === this.range?.from) return;
      this.bars = Math.min(this.bars, barsIn(smf, this.from, REV_MAX));
      this.numbers();
      this.fill(false);
    });
    cv.addEventListener('pointercancel', () => {
      this.from = this.range?.from ?? 0;
      this.draw();
    });
  }
}
