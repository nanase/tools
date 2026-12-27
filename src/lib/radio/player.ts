/**
 * ラジオのページの番組を鳴らす土台: <audio>（番組・混信の局）→ ワークレット（放送から受信まで）→ 音量 → 制限器 → 出力。
 * FM ラジオと AM ラジオで使う。ワークレットへ送る中身は、ページごとの子のクラスが決める。
 * 音楽のファイルは、再生するまで要求しない。届いた分から鳴らし、全体は復号しない。
 * - 番組は、再生を押したときに選んでいる 1 曲だけを読む。止まっている間に替えた曲は、次の再生で読む
 * - 混信の局の番組は、その局が出ていて再生している間だけ読む。それまでは無音の短い音で、口だけ使える状態にしておく
 * - 読めなかった音源は外しておき、次の再生で読み直す。混信の局の番組が読めなくても、番組は鳴らし続ける
 * - 止まっている間に動かした再生位置は記録しておき、次の再生で合わせる
 */
import { makeContext, WorkletHost } from '@lib/audio/context';
import { MasterOut } from '@lib/audio/master-out';
import { musicUrl, type TrackId, trackOf } from './tracks';

const BASE = import.meta.env.BASE_URL;
/** 止めてから AudioContext を休ませるまで [ms]。音の終わりを切らない */
const SUSPEND_MS = 150;
/** 無音の短い音（8 kHz・8 bit・8 サンプルの WAV） */
const SILENCE = 'data:audio/wav;base64,UklGRiwAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQgAAACAgICAgICAgA==';

export type PlayerError = 'audio' | 'media';
export type Source = TrackId | 'file';

export interface PlayerOptions<S> {
  /** 始めに選んでいる番組 */
  source: TrackId;
  /** 始めの音量 [dB] */
  db: number;
  /** 表示用の断片が届いた。次の断片まで使うなら true を返す */
  onSnap: (s: S) => boolean;
  /** 再生・一時停止・長さ・混信の局の番組を読めたかが変わった */
  onState: () => void;
  /** 鳴らせなかった。audio は AudioContext、media は音源の読み込み */
  onError: (e: PlayerError) => void;
}

/** 音を鳴らす <audio>。再生するまで読み込まない */
export function media(): HTMLAudioElement {
  const el = new Audio();
  el.preload = 'none';
  el.loop = true;
  return el;
}

/** 混信の局の番組を鳴らす口 */
interface Side {
  el: HTMLAudioElement;
  /** 入れている音源の URL。入れていなければ ''（無音の短い音のときも ''） */
  url: string;
  /** 読めなかった番組の URL。次の再生か、その局を出し直すまで読み直さない */
  bad: string;
}

/**
 * 番組 1 つと混信の局 sides 局ぶんの <audio> を、1 つのワークレットへつなぐ。
 * 子のクラスは、ワークレットの名前・混信の局の番組・ワークレットへ送る中身を決める。M はワークレットへ送るメッセージ、
 * S はワークレットから届く表示用の断片
 */
export abstract class RadioPlayer<M, S> {
  /** AudioContext がブラウザや OS に止められたとき（lib/music/auto-pause.ts） */
  onLost: (() => void) | null = null;
  /** 選んでいる番組。file は利用者のファイル */
  source: Source;
  file: File | null = null;

  private readonly el = media();
  protected readonly sides: Side[];
  private readonly host: WorkletHost;
  private inputs: MediaElementAudioSourceNode[] = [];
  protected node: AudioWorkletNode | null = null;
  private master: MasterOut | null = null;
  private db: number;
  private want = false;
  /** AudioContext が動き出すのを待っている */
  private starting = false;
  /** el に入れている音源の URL。読み込んでいなければ '' */
  private url = '';
  /** 表示に使っている断片。次の断片が届いたら、入れ物をワークレットへ返す */
  private held: S | null = null;
  private blob = '';
  /** 次の再生で合わせる位置 [s] */
  private at: number | null = null;
  private rest: ReturnType<typeof setTimeout> | undefined;

  /**
   * url はワークレットのモジュール、processor はその中の registerProcessor の名前、sides は混信の局の数
   */
  constructor(
    protected readonly o: PlayerOptions<S>,
    private readonly processor: string,
    url: string,
    sides: number,
  ) {
    this.source = o.source;
    this.db = o.db;
    this.sides = Array.from({ length: sides }, () => ({ el: media(), url: '', bad: '' }));
    this.host = new WorkletHost({ url, make: () => this.open(), build: (ac) => this.build(ac) });
    for (const t of ['play', 'pause', 'durationchange']) this.el.addEventListener(t, o.onState);
    this.el.addEventListener('loadedmetadata', () => this.applyAt());
    this.el.addEventListener('error', () => {
      if (!this.url) return;
      /* 読めなかったものは外し、次の再生で読み直す */
      const { time } = this;
      this.pause();
      this.unload();
      this.at = time;
      o.onError('media');
    });
    for (const side of this.sides)
      side.el.addEventListener('error', () => {
        if (!side.url) return;
        side.bad = side.url;
        side.url = '';
        side.el.removeAttribute('src');
        side.el.load();
        o.onState();
      });
  }

  /** k 番の混信の局で鳴らす番組の URL。いまその局が要らなければ '' */
  protected abstract sideUrl(k: number): string;
  /** k 番の混信の局の番組を読み始めたとき、合わせる再生位置 [s]。0 なら先頭から */
  protected sideStart(_k: number): number {
    return 0;
  }
  /** ノードを作った直後に、それまでに受けた条件を送る */
  protected abstract configure(): void;
  /** 使い終えた表示用の断片を、ワークレットへ返す */
  protected abstract recycle(s: S): void;
  /** 番組を替えた。番組の倍率などを送る */
  protected abstract sourceChanged(): void;

  /** 再生中か（読み込みを待つ間を含む） */
  get playing(): boolean {
    return this.want;
  }
  /** k 番の混信の局が出ているのに、その番組を読めなかった */
  protected sideLost(k: number): boolean {
    const url = this.sideUrl(k);
    return this.want && !!url && this.sides[k].bad === url;
  }
  /** AudioContext の標本化周波数 [Hz]。作る前は 48 kHz とする */
  protected get acRate(): number {
    return this.host.ac?.sampleRate ?? 48000;
  }
  /** 送信機へ入れる倍率 */
  get gain(): number {
    return this.source === 'file' ? 1 : trackOf(this.source).gain;
  }
  /** 再生位置 [s] */
  get time(): number {
    return this.at ?? (this.url ? this.el.currentTime : 0);
  }
  /** 長さ [s]。同梱の番組は読み込む前から分かる。ファイルは読むまで 0 */
  get duration(): number {
    if (this.source !== 'file') return trackOf(this.source).sec;
    const d = this.el.duration;
    return this.url && Number.isFinite(d) ? d : 0;
  }

  /** 音を出す AudioContext と、そこへつなぐ <audio> の口。押した操作の中で呼ばれる */
  private open(): AudioContext | null {
    const ac = makeContext({ sampleRate: 48000 });
    if (!ac) return null;
    this.inputs = [this.el, ...this.sides.map((s) => s.el)].map((el) => ac.createMediaElementSource(el));
    ac.addEventListener('statechange', () => {
      if (ac.state !== 'running' && this.want && !this.starting) this.onLost?.();
    });
    return ac;
  }

  private build(ac: AudioContext): boolean {
    const node = new AudioWorkletNode(ac, this.processor, {
      numberOfInputs: 1 + this.sides.length,
      outputChannelCount: [2],
    });
    node.port.onmessage = ({ data }: MessageEvent<S>) => this.take(data);
    this.inputs.forEach((s, i) => {
      s.connect(node, 0, i);
    });
    this.node = node;
    this.master = new MasterOut(ac, node, this.db);
    this.configure();
    return true;
  }

  protected post(m: M, transfer: ArrayBuffer[] = []): void {
    this.node?.port.postMessage(m, transfer);
  }

  /** 表示用の断片を渡し、使い終えた入れ物を返す */
  private take(s: S): void {
    const used = this.o.onSnap(s) ? this.held : s;
    if (used !== s) this.held = s;
    if (used) this.recycle(used);
  }

  /** 押した操作の中で呼ぶ。iPhone の Safari のため、<audio> の再生も待たずに始める */
  play(): void {
    clearTimeout(this.rest);
    this.want = true;
    this.starting = true;
    const ready = this.host.ready();
    this.startMain();
    for (const side of this.sides) side.bad = '';
    this.unlockSides();
    this.syncSides();
    this.o.onState();
    void ready.then((ok) => {
      this.starting = false;
      if (ok || !this.want) return;
      this.pause();
      if (!this.node) this.o.onError('audio');
    });
  }

  pause(): void {
    this.want = false;
    this.el.pause();
    for (const side of this.sides) side.el.pause();
    clearTimeout(this.rest);
    this.rest = setTimeout(() => {
      if (!this.want) this.suspend();
    }, SUSPEND_MS);
    this.o.onState();
  }

  suspend(): void {
    void this.host.ac?.suspend();
  }

  /** 選んでいる番組を、まだなら読み始めて鳴らす */
  private startMain(): void {
    const url = this.source === 'file' ? this.blob : musicUrl(BASE, this.source);
    if (url !== this.url) {
      this.url = url;
      this.el.src = url;
    } else this.applyAt();
    /* 曲を替えて取り消された再生は、次の play が引き継ぐ。読めない音源は error で知らせる */
    this.el.play().catch((e: DOMException) => {
      if (e.name === 'NotAllowedError' && this.want) this.pause();
    });
  }

  private applyAt(): void {
    if (this.at === null || this.el.readyState < HTMLMediaElement.HAVE_METADATA) return;
    this.el.currentTime = this.at;
    this.at = null;
  }

  /** 読み込みをやめて、音源を外す */
  private unload(): void {
    this.url = '';
    this.at = null;
    this.el.pause();
    this.el.removeAttribute('src');
    this.el.load();
  }

  /** 番組を替える。再生中なら続けて鳴らす */
  select(id: TrackId): void {
    this.change(id, null);
  }
  /** 利用者のファイルを番組にする */
  useFile(f: File): void {
    this.change('file', f);
  }

  private change(source: Source, file: File | null): void {
    this.unload();
    if (this.blob) URL.revokeObjectURL(this.blob);
    this.blob = file ? URL.createObjectURL(file) : '';
    this.file = file;
    this.source = source;
    this.sourceChanged();
    if (this.want) this.startMain();
    this.syncSides();
    this.o.onState();
  }

  /** 再生位置を動かす。止まっている間は読み込まず、次の再生で合わせる */
  seek(s: number): void {
    this.at = s;
    if (this.want) this.applyAt();
  }

  /**
   * 混信の局の口を、押した操作の中で 1 度鳴らしておく。iPhone の Safari は、操作の中で鳴らしたことのない <audio> を、
   * あとから（再生中に混信の局を出したときに）鳴らせない
   */
  private unlockSides(): void {
    for (const side of this.sides) {
      if (side.url) continue;
      side.el.src = SILENCE;
      side.el.play().catch(() => undefined);
    }
  }

  /** 混信の局の番組を、要る間だけ鳴らす。条件を替えたら子のクラスが呼ぶ */
  protected syncSides(): void {
    let cleared = false;
    this.sides.forEach((side, k) => {
      const url = this.sideUrl(k);
      if (!url && side.bad) {
        side.bad = '';
        cleared = true;
      }
    });
    if (cleared) this.o.onState();
    this.sides.forEach((side, k) => {
      const url = this.sideUrl(k);
      if (!this.want || !url) {
        side.el.pause();
        return;
      }
      if (url === side.bad) return;
      if (url !== side.url) {
        side.url = url;
        side.el.src = url;
        this.startAt(side.el, this.sideStart(k));
      } else if (!side.el.paused) return;
      side.el.play().catch(() => undefined);
    });
  }

  /** 読み始めた <audio> を、長さが分かったら s 秒（長さで折り返す）へ動かす */
  private startAt(el: HTMLAudioElement, s: number): void {
    if (!(s > 0)) return;
    const src = el.src;
    el.addEventListener(
      'loadedmetadata',
      () => {
        if (el.src === src && Number.isFinite(el.duration) && el.duration > 0) el.currentTime = s % el.duration;
      },
      { once: true },
    );
  }

  /** 音量 [dB] */
  vol(db: number): void {
    this.db = db;
    this.master?.vol(db);
  }
}
