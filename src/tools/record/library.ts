/** 盤を選んで溝を用意する。曲は初めて必要になったときに読み、溝ができたら渡す */
import { TRACKS, trackOf } from '@lib/radio/tracks';
import { type Disc, isTrack, type Pcm, pressFile, type SourceId, toneDisc, trackDisc } from './source';

export interface LibraryOpts {
  base: string;
  /** 溝ができた */
  ready: (d: Disc) => void;
  /** 用意の途中か（待ちの表示） */
  busy: (on: boolean) => void;
  /** 曲を読めなかった */
  fail: (why: 'load' | 'press') => void;
}
/** 溝ができる前から分かる、ラベルに書くこと */
export type Title = Pick<Disc, 'title' | 'by' | 'mono'>;

export class Library {
  id: SourceId = TRACKS[0].id;
  /** 選んだファイルから刻んだ盤 */
  file: Disc | null = null;
  /** 今の盤の溝ができているか */
  done = false;
  private job: AbortController | null = null;

  constructor(private readonly o: LibraryOpts) {}

  get title(): Title {
    if (this.id === 'file') return this.file ?? { title: '', by: '', mono: false };
    if (isTrack(this.id)) return { title: trackOf(this.id).title, by: trackOf(this.id).by, mono: false };
    return toneDisc(this.id);
  }
  /** 盤を選ぶ。曲はまだ読まない */
  pick(id: SourceId): void {
    this.cancel();
    this.id = id;
    this.done = false;
    if (!isTrack(id)) this.want();
  }
  private cancel(): void {
    this.job?.abort();
    this.job = null;
    this.o.busy(false);
  }
  private give(d: Disc): void {
    this.done = true;
    this.o.ready(d);
  }
  /** 今の盤の溝が要る。できているか用意の途中なら何もしない */
  want(): void {
    const { id } = this;
    if (this.done || this.job) return;
    if (id === 'file') {
      if (this.file) this.give(this.file);
    } else if (isTrack(id)) void this.make((s) => trackDisc(this.o.base, id, s), 'load');
    else this.give(toneDisc(id));
  }
  /** 選んだファイルを刻む */
  async press(pcm: Pcm, name: string): Promise<void> {
    this.cancel();
    const d = await this.make((s) => pressFile(pcm, name, s), 'press', false);
    if (!d) return;
    this.file = d;
    this.id = 'file';
    this.give(d);
  }
  private async make(f: (s: AbortSignal) => Promise<Disc>, why: 'load' | 'press', give = true): Promise<Disc | null> {
    const job = new AbortController();
    this.job = job;
    this.o.busy(true);
    try {
      const d = await f(job.signal);
      if (this.job !== job) return null;
      this.job = null;
      this.o.busy(false);
      if (give) this.give(d);
      return d;
    } catch {
      if (this.job === job) {
        this.job = null;
        this.o.busy(false);
        this.o.fail(why);
      }
      return null;
    }
  }
}
