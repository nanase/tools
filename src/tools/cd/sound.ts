/**
 * CD から聞こえる音。FM ラジオのページと同じ音源（lib/radio/tracks.ts）を、線速度に合わせた速さで鳴らす。
 * 音源は長いので、鳴らすときに読み始め、届いた分から <audio> で鳴らす
 */
import { makeContext } from '@lib/audio/context';
import { MasterOut } from '@lib/audio/master-out';
import { media, type PlayerError } from '@lib/radio/player';
import { musicUrl, type TrackId, trackOf } from '@lib/radio/tracks';

const BASE = import.meta.env.BASE_URL;
/** 音を小さくしてから止めるまで [ms]。急に切ると雑音が出る */
const REST_MS = 150;

export interface Heard {
  /** 規格どおりの線速度を 1 とする速さ。0 なら曲が止まる */
  speed: number;
  /** 音量 [dB]。音が出ないときは null */
  db: number | null;
}

export class Sound {
  /** AudioContext がブラウザや OS に止められたとき（lib/music/auto-pause.ts） */
  onLost: (() => void) | null = null;
  private readonly el = media();
  private ac: AudioContext | null = null;
  /** 音源ごとの大きさをそろえる倍率 */
  private level: GainNode | null = null;
  private out: MasterOut | null = null;
  private on = false;
  /** AudioContext が動き出すのを待っている */
  private starting = false;
  /** el に入れている音源の URL。入れていなければ '' */
  private url = '';
  private heard: Heard = { speed: 1, db: null };
  private rest: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private id: TrackId,
    /** 鳴らせなかった。audio は AudioContext、media は音源の読み込み */
    private readonly onError: (e: PlayerError) => void,
  ) {
    /* 速さと一緒に音の高さも変える */
    this.el.preservesPitch = false;
    this.el.addEventListener('error', () => {
      if (!this.url) return;
      /* 読めなかったものは外し、次に鳴らすときに読み直す */
      this.url = '';
      this.el.removeAttribute('src');
      this.fail('media');
    });
  }

  private fail(e: PlayerError): void {
    if (!this.on) return;
    this.stop();
    this.onError(e);
  }
  private open(): AudioContext | null {
    const ac = makeContext();
    if (!ac) return null;
    this.level = ac.createGain();
    this.level.gain.value = trackOf(this.id).gain;
    ac.createMediaElementSource(this.el).connect(this.level);
    this.out = new MasterOut(ac, this.level, Number.NEGATIVE_INFINITY);
    ac.addEventListener('statechange', () => {
      if (ac.state !== 'running' && this.on && !this.starting) this.onLost?.();
    });
    return ac;
  }

  /** 鳴らし始める。iPhone の Safari のため、押した操作の中で、待たずに呼ぶ */
  start(): void {
    this.on = true;
    try {
      this.ac ??= this.open();
    } catch {
      /* 数の上限などで作れない */
    }
    const { ac } = this;
    if (!ac) {
      this.fail('audio');
      return;
    }
    this.starting = true;
    void ac
      .resume()
      .catch(() => undefined)
      .then(() => {
        this.starting = false;
        if (ac.state !== 'running') this.fail('audio');
      });
    this.sync();
  }
  /** 止める。次は続きから鳴らす */
  stop(): void {
    this.on = false;
    this.sync();
  }
  suspend(): void {
    void this.ac?.suspend();
  }
  /** 音源を替え、初めから鳴らす */
  select(id: TrackId): void {
    this.id = id;
    if (this.level) this.level.gain.value = trackOf(id).gain;
    this.sync();
  }
  tune(h: Heard): void {
    this.heard = h;
    this.sync();
  }

  private sync(): void {
    if (!this.out) return;
    const { el } = this,
      { speed, db } = this.heard,
      go = this.on && speed > 0;
    this.out.vol(go && db !== null ? db : Number.NEGATIVE_INFINITY);
    clearTimeout(this.rest);
    if (!go) {
      this.rest = setTimeout(() => {
        el.pause();
        if (!this.on) this.suspend();
      }, REST_MS);
      return;
    }
    const url = musicUrl(BASE, this.id);
    if (url !== this.url) {
      this.url = url;
      el.src = url;
    }
    /* 音源を入れ直すと、速さは defaultPlaybackRate に戻る */
    if (el.playbackRate !== speed) el.defaultPlaybackRate = el.playbackRate = speed;
    if (!el.paused) return;
    /* 替えて取り消された再生は、次の play が引き継ぐ。読めない音源は error で知らせる */
    el.play().catch((e: DOMException) => {
      if (e.name === 'NotAllowedError') this.fail('audio');
    });
  }
}
