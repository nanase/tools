/**
 * ラジオのページの「音源と再生」。曲のボタン・ファイル・再生・再生位置。音量は数値の行（ページの client.ts の ParamGroup）。
 * 要素の id と CSS の変数は、ページの接頭辞（FM ラジオは fr）を付けた名前で探す
 */
import { autoPause } from '@lib/music/auto-pause';
import { $, $$, setText } from '@lib/ui/dom';
import { Toggle } from '@lib/ui/toggle';
import { clock } from './clock';
import type { PlayerError, RadioPlayer } from './player';
import { type TrackId, trackOf } from './tracks';

/** この欄が使う、番組を鳴らす側（RadioPlayer）の分 */
export type PanelPlayer = Pick<
  RadioPlayer<unknown, unknown>,
  | 'source'
  | 'file'
  | 'playing'
  | 'time'
  | 'duration'
  | 'play'
  | 'pause'
  | 'suspend'
  | 'select'
  | 'useFile'
  | 'seek'
  | 'onLost'
>;

export interface SourcePanelOptions {
  /** 要素の id と CSS の変数の接頭辞 */
  prefix: string;
  player: PanelPlayer;
  /** 混信の局の番組を読めないときのメッセージ。読めていれば '' */
  lost: () => string;
  /** 曲かファイルを替えた */
  onSource: () => void;
  /** 止めた・止めている間に再生位置を動かした */
  onRest: () => void;
}

export class SourcePanel {
  private readonly seek: HTMLInputElement;
  private readonly playKey: Toggle;
  private seeking = false;
  private shown = '';
  /** 音を出せなかったことのメッセージ。この欄を閉じていても読めるように、ページの上の #snd-msg に出す */
  private trouble = '';

  constructor(private readonly o: SourcePanelOptions) {
    const { player } = o;
    this.seek = this.$<HTMLInputElement>('seek');
    this.playKey = new Toggle(this.$('play'), { onChange: () => this.toggle() });
    this.$('pp').addEventListener('click', () => this.toggle());
    autoPause(player, { pause: () => player.playing && this.pause(), hidden: () => undefined });
    this.bindSource();
    this.bindSeek();
    this.showSource();
  }

  /** ページの接頭辞を付けた id の要素 */
  private $<T extends HTMLElement = HTMLElement>(name: string): T {
    return $<T>(`#${this.o.prefix}-${name}`);
  }

  play(): void {
    this.trouble = '';
    this.showSource();
    this.o.player.play();
  }
  /** メッセージ。番組を鳴らせないことを、混信の局の番組を読めないことより先に出す */
  private showTrouble(): void {
    setText('#snd-msg', this.trouble || this.o.lost());
  }
  private pause(): void {
    this.o.player.pause();
    this.o.onRest();
  }
  private toggle(): void {
    if (this.o.player.playing) this.pause();
    else this.play();
  }

  /* ---------- 曲とファイル ---------- */
  private bindSource(): void {
    const { player } = this.o,
      input = this.$<HTMLInputElement>('file'),
      box = $(`.${this.o.prefix}-music`);
    this.$('src').addEventListener('click', (e) => {
      const id = (e.target as Element).closest<HTMLElement>('button')?.dataset.id;
      if (!id) return;
      if (id === 'file') {
        input.click();
        return;
      }
      if (id === player.source) return;
      player.select(id as TrackId);
      this.changed();
    });
    input.addEventListener('change', () => {
      this.take(input.files?.[0]);
      input.value = '';
    });
    /* ファイルは、ページのどこへ落としても受ける */
    let depth = 0;
    const mark = (on: boolean) => box.classList.toggle('drop', on),
      files = (e: DragEvent) => e.dataTransfer?.types.includes('Files') ?? false;
    addEventListener('dragenter', (e) => {
      if (!files(e)) return;
      depth++;
      mark(true);
    });
    addEventListener('dragleave', (e) => {
      if (!files(e)) return;
      depth = Math.max(0, depth - 1);
      if (!depth) mark(false);
    });
    addEventListener('dragover', (e) => {
      if (files(e)) e.preventDefault();
    });
    addEventListener('drop', (e) => {
      if (!files(e)) return;
      e.preventDefault();
      depth = 0;
      mark(false);
      this.take(e.dataTransfer?.files[0]);
    });
  }
  private take(f: File | undefined): void {
    if (!f) return;
    this.o.player.useFile(f);
    this.changed();
    if (!this.o.player.playing) this.play();
  }
  private changed(): void {
    this.trouble = '';
    this.showTrouble();
    this.showSource();
    this.o.onSource();
  }

  private showSource(): void {
    const { source, file } = this.o.player;
    for (const b of $$(`#${this.o.prefix}-src button`)) b.setAttribute('aria-pressed', String(b.dataset.id === source));
    if (source === 'file') this.note(file?.name ?? '', '');
    else {
      const t = trackOf(source);
      this.note(t.title, t.by);
    }
  }
  private note(title: string, sub: string, bad = false): void {
    const p = this.$('now');
    p.classList.toggle('bad', bad);
    setText($('b', p), title);
    setText($('span', p), sub);
  }

  /** 鳴らせなかった */
  fail(e: PlayerError): void {
    const { source, file } = this.o.player,
      mine = source === 'file';
    if (e === 'audio') this.trouble = '音を出せませんでした。';
    else {
      this.trouble = mine ? 'このファイルは再生できません。' : '音源を読み込めません。';
      this.note(this.trouble, mine ? (file?.name ?? '') : '', true);
    }
    this.showTrouble();
  }

  /* ---------- 再生位置 ---------- */
  private bindSeek(): void {
    const { player } = this.o,
      at = () => (Number(this.seek.value) / 1000) * player.duration;
    this.seek.addEventListener('input', () => {
      this.seeking = true;
      setText(this.$('t0'), clock(at()));
      this.fill(this.seek, Number(this.seek.value) / 10);
    });
    this.seek.addEventListener('change', () => {
      this.seeking = false;
      player.seek(at());
      if (!player.playing) this.o.onRest();
    });
  }
  private fill(el: HTMLElement, percent: number): void {
    el.style.setProperty(`--${this.o.prefix}-p`, `${percent.toFixed(1)}%`);
  }

  /** 再生の状態が変わった */
  state(): void {
    const { playing } = this.o.player,
      pp = this.$('pp');
    pp.classList.toggle('on', playing);
    pp.setAttribute('aria-label', playing ? '一時停止' : '再生');
    this.playKey.set(playing);
    this.showTrouble();
  }
  /** 再生位置。コマごとに呼ぶ */
  tick(): void {
    if (this.seeking) return;
    const { time, duration } = this.o.player,
      at = duration ? Math.round((time / duration) * 1000) : 0,
      text = `${clock(time)} / ${clock(duration)}`;
    if (this.seek.value !== String(at)) {
      this.seek.value = String(at);
      this.fill(this.seek, at / 10);
    }
    if (text === this.shown) return;
    this.shown = text;
    setText(this.$('t0'), clock(time));
    setText(this.$('t1'), clock(duration));
    this.seek.setAttribute('aria-valuetext', text);
  }
}
