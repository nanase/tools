/** 「1 本の管」: 長さ・叩く位置・吊す位置・ふたを変えて、1 本の管を叩く */
import { bufferOf, type StruckSound } from '@lib/audio/struck-sound';
import { pixelRatio } from '@lib/gfx/canvas';
import { noteName } from '@lib/music/note';
import { nowS } from '@lib/num/clock';
import { Choice } from '@lib/ui/choice';
import { $, $$, setText } from '@lib/ui/dom';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { kana, NT } from './chimes';
import { type Grip, LabView } from './lab-view';
import { HANGAT, HIT, type LabKey, LEN } from './params';
import { type Hammer, type Partial, render, strike } from './tone';
import { A4, fitLen, makeTube, pitchOf, TUBE, type Tube } from './tube';

/** 音の番号。楽器の管の次 */
const VOICE = NT;
/** 叩いてから、図を動かしておく時間 [s] */
const LINGER = 14;
/** 音名のボタンで選べる長さ [cm]。数値欄と同じ桁に丸める */
const lengthOf = (n: number): number => Math.round(fitLen(n) * 1000) / 10;

export interface LabHooks {
  sound: StruckSound;
  /** 音を出せたかを画面に出す */
  say: (ok: boolean) => void;
  /** 図を描き直す */
  redraw: () => void;
}
export class Lab {
  private readonly cv = $<HTMLCanvasElement>('#tbl-lab');
  private readonly view = new LabView(this.cv);
  private readonly notes = $$<HTMLButtonElement>('#tbl-note button');
  private tube: Tube = makeTube(LEN.v / 100);
  private ps: Partial[];
  private s = HIT.v / 100;
  private hang = HANGAT.v / 100;
  private cap = true;
  private ring: { t: number; ps: Partial[] } | null = null;
  /** 最後に作った波形。値を変えるたびに増えるので、1 つだけ覚える */
  private made: { key: string; wave: AudioBuffer } | null = null;
  private grip: Grip | null = null;
  /** 値を変えても鳴らさない。保存した値を戻す間と、続けて鳴らす操作の間 */
  private quiet = true;
  private readonly rows: ParamGroup<LabKey>;

  constructor(
    private ham: Hammer,
    private readonly on: LabHooks,
  ) {
    this.ps = strike(this.tube, ham, this.s, this.hang);
    this.rows = new ParamGroup<LabKey>([LEN, HIT, HANGAT], (v, k) => {
      this.s = v.hit / 100;
      this.hang = v.hang / 100;
      this.change(v.len / 100);
      if (k) this.again();
    });
    new Choice<'on' | 'off'>($('#p-cap'), (v) => {
      this.cap = v === 'on';
      this.change();
      this.again();
    });
    for (const b of this.notes) b.addEventListener('click', () => this.play(Number(b.dataset.v)));
    $('#tbl-hit').addEventListener('click', () => this.hit());
    $('#tbl-stop').addEventListener('click', () => {
      on.sound.damp(VOICE, on.sound.now, 0.09);
      this.hush();
    });
    this.bind();
    queueMicrotask(() => {
      this.quiet = false;
    });
  }
  /** 管を作り直し、聞こえる高さを書く */
  private change(L = this.tube.L): void {
    const cap = this.cap ? TUBE.cap : 0;
    if (this.tube.L !== L || this.tube.cap !== cap) this.tube = makeTube(L, 16, cap);
    this.ps = strike(this.tube, this.ham, this.s, this.hang);
    const f = pitchOf(this.tube),
      x = 69 + 12 * Math.log2(f / A4),
      n = Math.round(x),
      c = Math.round((x - n) * 100);
    setText('#tbl-l-name', kana(n));
    setText('#tbl-l-abc', noteName(n));
    setText('#tbl-l-hz', f.toFixed(0));
    setText('#tbl-l-cent', c ? `より ${Math.abs(c)} セント${c > 0 ? '高い' : '低い'}` : 'ちょうど');
    for (const b of this.notes) {
      const same = this.cap && Math.abs(L * 100 - lengthOf(Number(b.dataset.v))) < 0.05;
      b.setAttribute('aria-pressed', String(same));
    }
    this.on.redraw();
  }
  /** 条件を変えたら、もう一度鳴らして違いを聴かせる。つまみをドラッグしている間は、離したときに鳴らす */
  private again(): void {
    if (!this.quiet && !this.grip) this.hit();
  }
  hit(v = 1): void {
    const { sound, say, redraw } = this.on,
      { tube, ham, s, hang, ps } = this,
      ac = sound.open();
    say(!!ac);
    if (ac) {
      const key = ['lab', tube.L.toFixed(4), tube.cap, s.toFixed(3), hang.toFixed(3), ham.id].join('/');
      if (this.made?.key !== key) this.made = { key, wave: bufferOf(render(ps, ham)) };
      sound.play(VOICE, this.made.wave, 0, v, 0);
    }
    this.ring = { t: nowS(), ps };
    redraw();
  }
  /** 図の揺れを止める */
  hush(): void {
    this.ring = null;
    this.on.redraw();
  }
  /** 長さを、楽器の音 n の管に合わせる */
  setNote(n: number): void {
    const was = this.quiet;
    this.quiet = true;
    this.rows.set('len', lengthOf(n));
    this.quiet = was;
  }
  play(n: number, v = 1): void {
    this.setNote(n);
    this.hit(v);
  }
  setHammer(h: Hammer): void {
    this.ham = h;
    this.change();
  }

  /* ---------- 図の操作 ---------- */
  private put(k: Grip, v: number): void {
    const { min, max } = this.rows.def(k);
    this.rows.set(k, Math.max(min, Math.min(max, Math.round(v * 2) / 2)));
  }
  private bind(): void {
    const { cv, view } = this;
    /** 長さのつまみを、つかんだ位置からずらさない量 [px] と、最後に叩いた位置 */
    let slip = 0,
      last = 0,
      /** つまみの外に触れた指。画面のスクロールかもしれないので、離れるまで叩かない */
      tap = -1;
    const strikeAt = (y: number): void => {
      this.grip = 'hit';
      this.put('hit', view.percentAt(y));
      last = this.s;
      this.hit();
    };
    /* 図の上からも画面をスクロールできるよう、つまみと管に触れたときだけ止める */
    cv.addEventListener(
      'touchstart',
      (e) => {
        const r = cv.getBoundingClientRect(),
          [t] = e.touches;
        if (e.touches.length === 1 && view.holds(t.clientX - r.left, t.clientY - r.top, this.hang)) e.preventDefault();
      },
      { passive: false },
    );
    cv.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      if (e.pointerType === 'touch' && !view.holds(e.offsetX, e.offsetY, this.hang)) {
        tap = e.pointerId;
        return;
      }
      this.grip = view.gripAt(e.offsetX, e.offsetY, this.hang);
      if (!this.grip) return;
      cv.setPointerCapture(e.pointerId);
      slip = e.offsetY - view.end;
      if (this.grip === 'hit') strikeAt(e.offsetY);
      this.on.redraw();
    });
    cv.addEventListener('pointermove', (e) => {
      const { grip } = this;
      if (!grip) {
        const g = view.gripAt(e.offsetX, e.offsetY, this.hang);
        cv.style.cursor = g === 'hit' ? 'pointer' : g ? 'ns-resize' : '';
      } else if (grip === 'len') this.put('len', view.cmAt(e.offsetY - slip));
      else this.put(grip, view.percentAt(e.offsetY));
    });
    for (const t of ['pointerup', 'pointercancel'] as const)
      cv.addEventListener(t, (e) => {
        if (e.pointerId === tap) {
          tap = -1;
          if (t === 'pointerup' && view.gripAt(e.offsetX, e.offsetY, this.hang)) strikeAt(e.offsetY);
          this.grip = null;
          return;
        }
        const { grip } = this;
        this.grip = null;
        if (t === 'pointerup' && grip && (grip !== 'hit' || Math.abs(this.s - last) > 0.015)) this.hit();
        this.on.redraw();
      });
    cv.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const d = { ArrowUp: -1, ArrowDown: 1 }[e.key];
      if (d) this.put('hit', this.s * 100 + d);
      else if (e.key === ' ' || e.key === 'Enter') this.hit();
      else return;
      e.preventDefault();
    });
    new ResizeObserver(() => this.on.redraw()).observe(cv);
  }
  /** 図を描く。まだ動いていれば true */
  draw(): boolean {
    const { ring } = this,
      age = ring ? nowS() - ring.t : LINGER;
    this.view.draw(
      {
        tube: this.tube,
        ps: this.ps,
        s: this.s,
        hang: this.hang,
        ham: this.ham,
        ring: ring && { ps: ring.ps, age },
        back: age < 1 ? 1 - Math.exp(-age * 9) : 1,
        grip: this.grip,
        still: RM.matches,
      },
      pixelRatio(2),
    );
    return age < LINGER;
  }
}
