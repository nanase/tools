/**
 * 番組を鳴らす: <audio>（番組・B 局）→ worklet.ts（放送から受信まで）→ 音量 → 制限器 → 出力。
 * 音楽のファイルは、再生するまで要求しない。届いた分から鳴らし、全体は復号しない。
 * - 番組は、再生を押したときに選んでいる 1 曲だけを読む。止まっている間に替えた曲は、次の再生で読む
 * - B 局の番組は、B 局が出ていて再生している間だけ読む。それまでは無音の短い音で、口だけ使える状態にしておく
 * - 読めなかった音源は外しておき、次の再生で読み直す。B 局の番組が読めなくても、A 局は鳴らし続ける
 * - 止まっている間に動かした再生位置は控えておき、次の再生で合わせる
 */
import { makeContext, WorkletHost } from '@lib/audio/context';
import { MasterOut } from '@lib/audio/master-out';
import { EDGE_FROM, edgeTaps, type Filters, ifTaps, type LinkParams } from './link';
import { type Snap, snapBuffers } from './measure';
import { intfTrack, musicUrl, type TrackId, trackOf } from './tracks';
import { UP } from './tx';
import type { LinkMsg } from './worklet';
import workletUrl from './worklet.ts?worker&url';

const BASE = import.meta.env.BASE_URL;
/** 止めてから AudioContext を休ませるまで [ms]。音の終わりを切らない */
const SUSPEND_MS = 150;
/** 無音の短い音（8 kHz・8 bit・8 標本の WAV） */
const SILENCE = 'data:audio/wav;base64,UklGRiwAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQgAAACAgICAgICAgA==';

export type PlayerError = 'audio' | 'media';

export interface PlayerOptions {
  /** 始めに選んでいる番組 */
  source: TrackId;
  /** 始めの音量 [dB] */
  db: number;
  /** 表示用の断片が届いた。次の断片まで使うなら true を返す */
  onSnap: (s: Snap) => boolean;
  /** 再生・一時停止・長さ・B 局の番組を読めたかが変わった */
  onState: () => void;
  /** 鳴らせなかった。audio は AudioContext、media は音源の読み込み */
  onError: (e: PlayerError) => void;
}

/** 音を鳴らす <audio>。再生するまで読み込まない */
function media(): HTMLAudioElement {
  const el = new Audio();
  el.preload = 'none';
  el.loop = true;
  return el;
}

export class Player {
  /** AudioContext がブラウザや OS に止められたとき（lib/music/auto-pause.ts） */
  onLost: (() => void) | null = null;
  /** 選んでいる番組。file は利用者のファイル */
  source: TrackId | 'file';
  file: File | null = null;

  private readonly el = media();
  private readonly el2 = media();
  private readonly host = new WorkletHost({
    url: workletUrl,
    make: () => this.open(),
    build: (ac) => this.build(ac),
  });
  private inputs: MediaElementAudioSourceNode[] = [];
  private node: AudioWorkletNode | null = null;
  private master: MasterOut | null = null;
  private db: number;
  private want = false;
  /** AudioContext が動き出すのを待っている */
  private starting = false;
  private params: Partial<LinkParams> = {};
  private rawOn = false;
  /** el に入れている音源の URL。読み込んでいなければ '' */
  private url = '';
  private url2 = '';
  /** 読めなかった B 局の番組。次の再生か、B 局を出し直すまで読み直さない */
  private bad2 = '';
  /** 表示に使っている断片。次の断片が届いたら、入れ物をワークレットへ返す */
  private held: Snap | null = null;
  /** ワークレットへ送ったフィルタの係数の条件 */
  private ifbw = Number.NaN;
  private edge = Number.NaN;
  private blob = '';
  /** 次の再生で合わせる位置 [s] */
  private at: number | null = null;
  private rest: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly o: PlayerOptions) {
    this.source = o.source;
    this.db = o.db;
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
    this.el2.addEventListener('error', () => {
      if (!this.url2) return;
      this.bad2 = this.url2;
      this.url2 = '';
      this.el2.removeAttribute('src');
      this.el2.load();
      o.onState();
    });
  }

  /** 再生中か（読み込みを待つ間を含む） */
  get playing(): boolean {
    return this.want;
  }
  /** B 局が出ているのに、その番組を読めなかった */
  get intfLost(): boolean {
    return this.want && !!this.params.intf && this.bad2 === this.intfUrl;
  }
  private get intfUrl(): string {
    return musicUrl(BASE, intfTrack(this.source));
  }
  /** 計算の標本化周波数 [Hz]。表示用の断片もこの速さ */
  get rate(): number {
    return (this.host.ac?.sampleRate ?? 48000) * UP;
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
    this.inputs = [this.el, this.el2].map((el) => ac.createMediaElementSource(el));
    ac.addEventListener('statechange', () => {
      if (ac.state !== 'running' && this.want && !this.starting) this.onLost?.();
    });
    return ac;
  }

  private build(ac: AudioContext): boolean {
    const node = new AudioWorkletNode(ac, 'fm-link', { numberOfInputs: 2, outputChannelCount: [2] });
    node.port.onmessage = ({ data }: MessageEvent<Snap>) => this.take(data);
    this.inputs.forEach((s, i) => {
      s.connect(node, 0, i);
    });
    this.node = node;
    this.master = new MasterOut(ac, node, this.db);
    this.post({ set: { ...this.params, gain: this.gain }, filters: this.filters() });
    this.post({ raw: this.rawOn });
    return true;
  }

  private post(m: LinkMsg, transfer: ArrayBuffer[] = []): void {
    this.node?.port.postMessage(m, transfer);
  }

  /** 表示用の断片を渡し、使い終えた入れ物を返す */
  private take(s: Snap): void {
    const used = this.o.onSnap(s) ? this.held : s;
    if (used !== s) this.held = s;
    if (used) this.post({ back: used }, snapBuffers(used));
  }

  /** 条件が変わって作り直す分の、フィルタの係数。音のスレッドで作らないように、ここで作って送る */
  private filters(): Partial<Filters> {
    const { ifbw, intf } = this.params,
      f: Partial<Filters> = {};
    if (ifbw !== undefined && ifbw !== this.ifbw) {
      this.ifbw = ifbw;
      f.ifTaps = ifTaps(ifbw, this.rate);
    }
    if (intf && Math.abs(intf.off) >= EDGE_FROM && intf.off !== this.edge) {
      this.edge = intf.off;
      f.edge = edgeTaps(intf.off, this.rate);
    }
    return f;
  }

  /** 押した操作の中で呼ぶ。iPhone の Safari のため、<audio> の再生も待たずに始める */
  play(): void {
    clearTimeout(this.rest);
    this.want = true;
    this.starting = true;
    const ready = this.host.ready();
    this.startMain();
    this.bad2 = '';
    this.unlockIntf();
    this.syncIntf();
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
    this.el2.pause();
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

  private change(source: TrackId | 'file', file: File | null): void {
    this.unload();
    if (this.blob) URL.revokeObjectURL(this.blob);
    this.blob = file ? URL.createObjectURL(file) : '';
    this.file = file;
    this.source = source;
    this.post({ set: { gain: this.gain } });
    if (this.want) this.startMain();
    this.syncIntf();
    this.o.onState();
  }

  /** 再生位置を動かす。止まっている間は読み込まず、次の再生で合わせる */
  seek(s: number): void {
    this.at = s;
    if (this.want) this.applyAt();
  }

  /**
   * B 局の口を、押した操作の中で 1 度鳴らしておく。iPhone の Safari は、操作の中で鳴らしたことのない <audio> を、
   * あとから（再生中に B 局を出したときに）鳴らせない
   */
  private unlockIntf(): void {
    if (this.url2) return;
    this.el2.src = SILENCE;
    this.el2.play().catch(() => undefined);
  }

  /** B 局の番組を、要る間だけ鳴らす */
  private syncIntf(): void {
    if (!this.params.intf && this.bad2) {
      this.bad2 = '';
      this.o.onState();
    }
    if (!this.want || !this.params.intf) {
      this.el2.pause();
      return;
    }
    const url = this.intfUrl;
    if (url === this.bad2) return;
    if (url !== this.url2) {
      this.url2 = url;
      this.el2.src = url;
    } else if (!this.el2.paused) return;
    this.el2.play().catch(() => undefined);
  }

  /** 変調・電波・受信機の条件を替える */
  set(p: Partial<LinkParams>): void {
    Object.assign(this.params, p);
    if (this.node) this.post({ set: p, filters: this.filters() });
    this.syncIntf();
  }

  /** 原音を出す（true）か、受信した音を出すか */
  raw(on: boolean): void {
    this.rawOn = on;
    this.post({ raw: on });
  }

  /** 音量 [dB] */
  vol(db: number): void {
    this.db = db;
    this.master?.vol(db);
  }
}
