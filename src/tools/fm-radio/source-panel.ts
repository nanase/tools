/** 「音源と再生」の枠。曲のボタン・ファイル・再生・再生位置・音量 */
import { autoPause } from '@lib/music/auto-pause';
import { minus } from '@lib/num/format';
import { $, $$, setText } from '@lib/ui/dom';
import { Toggle } from '@lib/ui/toggle';
import { clock } from './clock';
import type { Player, PlayerError } from './player';
import { type TrackId, trackOf } from './tracks';

/** 音量のつまみの左端 [dB]。ここまで下げると消音 */
const MUTE = -40;
export const VOL_DEF = -12;
/** つまみの値を音量 [dB] にする */
export const volume = (v: number): number => (v <= MUTE ? -120 : v);
export const isVolume = (v: number): boolean => Number.isInteger(v) && v >= MUTE && v <= 0;

export interface SourcePanelOptions {
  player: Player;
  vol: number;
  /** 曲かファイルを替えた */
  onSource: () => void;
  /** 止めた・止めている間に再生位置を動かした */
  onRest: () => void;
  onVolume: (v: number) => void;
}

export class SourcePanel {
  private readonly seek = $<HTMLInputElement>('#fr-seek');
  private readonly playKey: Toggle;
  private seeking = false;
  private shown = '';
  /** 音を出せなかったことの知らせ。この枠を閉じていても読めるように、「電波の届き方」の枠に出す */
  private trouble = '';

  constructor(private readonly o: SourcePanelOptions) {
    const { player } = o;
    this.playKey = new Toggle($('#fr-play'), { onChange: () => this.toggle() });
    $('#fr-pp').addEventListener('click', () => this.toggle());
    autoPause(player, { pause: () => player.playing && this.pause(), hidden: () => undefined });
    this.bindSource();
    this.bindSeek();
    this.bindVolume();
    this.showSource();
  }

  play(): void {
    this.trouble = '';
    this.showSource();
    this.o.player.play();
  }
  /** 知らせ。番組を鳴らせないことを、B 局の番組を読めないことより先に出す */
  private showTrouble(): void {
    setText('#snd-msg', this.trouble || (this.o.player.intfLost ? 'B 局の音源を読み込めません。' : ''));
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
      input = $<HTMLInputElement>('#fr-file'),
      box = $('.fr-music');
    $('#fr-src').addEventListener('click', (e) => {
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
    for (const b of $$('#fr-src button')) b.setAttribute('aria-pressed', String(b.dataset.id === source));
    if (source === 'file') this.note(file?.name ?? '', '');
    else {
      const t = trackOf(source);
      this.note(t.title, t.by);
    }
  }
  private note(title: string, sub: string, bad = false): void {
    const p = $('#fr-now');
    p.classList.toggle('bad', bad);
    setText($('b', p), title);
    setText($('span', p), sub);
  }

  /** 鳴らせなかった */
  fail(e: PlayerError): void {
    const { source, file } = this.o.player,
      mine = source === 'file';
    if (e === 'audio') this.trouble = '音を出せませんでした';
    else {
      this.trouble = mine ? 'このファイルは再生できません。' : '音源を読み込めません。';
      this.note(this.trouble, mine ? (file?.name ?? '') : '', true);
    }
    this.showTrouble();
  }

  /* ---------- 再生位置と音量 ---------- */
  private bindSeek(): void {
    const { player } = this.o,
      at = () => (Number(this.seek.value) / 1000) * player.duration;
    this.seek.addEventListener('input', () => {
      this.seeking = true;
      setText('#fr-t0', clock(at()));
      this.fill(this.seek, Number(this.seek.value) / 10);
    });
    this.seek.addEventListener('change', () => {
      this.seeking = false;
      player.seek(at());
      if (!player.playing) this.o.onRest();
    });
  }
  private bindVolume(): void {
    const el = $<HTMLInputElement>('#fr-vol'),
      show = () => {
        const v = Number(el.value),
          text = v <= MUTE ? '消音' : `${minus(String(v))} dB`;
        this.fill(el, ((v - MUTE) / -MUTE) * 100);
        setText('#fr-vol-o', text);
        el.setAttribute('aria-valuetext', text);
      };
    el.value = String(this.o.vol);
    show();
    el.addEventListener('input', () => {
      show();
      this.o.onVolume(Number(el.value));
    });
  }
  private fill(el: HTMLElement, percent: number): void {
    el.style.setProperty('--fr-p', `${percent.toFixed(1)}%`);
  }

  /** 再生の状態が変わった */
  state(): void {
    const { playing } = this.o.player,
      pp = $('#fr-pp');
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
    setText('#fr-t0', clock(time));
    setText('#fr-t1', clock(duration));
    this.seek.setAttribute('aria-valuetext', text);
  }
}
