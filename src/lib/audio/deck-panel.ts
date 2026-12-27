/**
 * 聴き比べのページの再生のパネル: 再生ボタン・試聴する音のキー・波形のパネル（位置の指定と矢印キー）・位置と時間の表示。
 * パネルの要素（#ls-pp・#ls-keys・#ls-wv・#ls-wc・#ls-ph・#ls-tm）と Deck をつなぐ。再生の中身は deck.ts の Deck。
 * 固定の id を使うので、1 ページに 1 本だけ置く
 */
import { COL, clearedSurface, drawOverview, readCols } from '@lib/gfx/wave-canvas';
import { $, $$, setText as txt } from '@lib/ui/dom';
import { onThemeChange } from '@lib/ui/theme';
import type { Deck } from './deck';

export interface DeckPanelOpts {
  /** 図の根の要素。配色を読む元で、大きさが変わったら描き直す */
  root: Element;
  /** 試聴する音のキーのクラス。省くと pcm-key（styles/pcm.css） */
  keyClass?: string;
  /** 全体の波形の色。省くと薄い文字の色。選んだ音で色を変えるページが渡す */
  color?: () => string;
  /** Deck の状態が変わったとき（再生ボタンとキーを合わせた後） */
  onState?: () => void;
  /** 再生ボタンを押したとき（Deck の切り替えの前） */
  onToggle?: () => void;
  /** 試聴する音のキーを押したとき（Deck の切り替えの後） */
  onSelect?: (e: Event) => void;
}

export class DeckPanel {
  /** 下の図を描き直す */
  dirty = true;
  /** 全体の波形（#ls-wc）を描き直す。隠れている間は、現れるまで残る */
  overview = true;
  /** 試聴する音のキー */
  readonly keys: HTMLButtonElement[];
  private readonly wv = $('#ls-wv');
  private readonly wc = $<HTMLCanvasElement>('#ls-wc');
  private seen: Float32Array | null = null;

  constructor(
    private readonly deck: Deck,
    private readonly o: DeckPanelOpts,
  ) {
    const key = `.${o.keyClass ?? 'pcm-key'}`;
    this.keys = $$<HTMLButtonElement>(`#ls-keys ${key}`);
    const { wv, keys } = this,
      pp = $<HTMLButtonElement>('#ls-pp');
    deck.onState = () => {
      const on = deck.playing || deck.starting;
      pp.classList.toggle('on', on);
      const t = on ? '一時停止' : '再生';
      pp.setAttribute('aria-label', t);
      pp.title = t;
      keys.forEach((k, i) => {
        k.setAttribute('aria-pressed', String(i === deck.sel));
      });
      this.dirty = true;
      o.onState?.();
    };
    pp.addEventListener('click', () => {
      o.onToggle?.();
      deck.toggle();
    });
    $('#ls-keys').addEventListener('click', (e) => {
      const k = (e.target as Element).closest<HTMLElement>(key);
      if (!k) return;
      deck.select(Number(k.dataset.i));
      o.onSelect?.(e);
    });
    const seekAt = (e: PointerEvent) => {
      const r = wv.getBoundingClientRect();
      deck.seek(((e.clientX - r.left) / r.width) * deck.dur);
    };
    wv.addEventListener('pointerdown', (e) => {
      wv.setPointerCapture(e.pointerId);
      seekAt(e);
    });
    wv.addEventListener('pointermove', (e) => {
      if (wv.hasPointerCapture(e.pointerId)) seekAt(e);
    });
    wv.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowLeft' ? -0.5 : e.key === 'ArrowRight' ? 0.5 : 0;
      if (d) deck.seek(deck.pos() + d);
      else if (e.key === 'Home') deck.seek(0);
      else return;
      e.preventDefault();
    });

    const recolor = () => {
      readCols(o.root);
      this.touch();
    };
    onThemeChange(recolor);
    new ResizeObserver(() => this.touch()).observe(o.root);
    readCols(o.root);
  }

  /** 下の図と全体の波形を描き直す */
  touch(): void {
    this.dirty = true;
    this.overview = true;
  }

  /** 毎フレーム: 全体の波形・再生位置・時間の表示。t は今の位置 [s]（省くと今の値） */
  paint(t = this.deck.pos()): void {
    const { deck, wv } = this,
      cur = deck.cur;
    const cv = this.wc;
    /* パネルを閉じているなど、隠れていて描けない間は描いたことにしない（現れたときに描く） */
    if ((this.overview || cur !== this.seen) && cv.getClientRects().length !== 0) {
      this.overview = false;
      this.seen = cur;
      if (cur) drawOverview(cv, cur, this.o.color?.() ?? COL.ink3);
      else clearedSurface(cv);
    }
    const d = deck.dur;
    $('#ls-ph').style.left = `${(d ? (100 * t) / d : 0).toFixed(3)}%`;
    txt('#ls-tm', `${t.toFixed(2)} / ${d.toFixed(2)} s`);
    wv.setAttribute('aria-valuemax', d.toFixed(2));
    wv.setAttribute('aria-valuenow', t.toFixed(2));
  }
}
