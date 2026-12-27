/**
 * 聴き比べのページの入力: 試し音源・ファイル・マイクのどれかを選び、計算の Worker へ音源として渡す。
 * 入力のパネル（#ls-src・#p-src・#ls-tab・#ls-file・#ls-rec）の配線と、Worker へ送る音源のコピーを管理する。
 * 状態（種類・音源・周波数・ファイルとマイクの音）はページの状態の入れ物に置き、ページの計算もそこから読む。
 * Worker 側は lib/audio/listen-job.ts の SourceCache、計算の頼み方は lib/audio/calc-loop.ts の CalcLoop。
 * ファイルの入力は listen-file.ts、録音は recorder.ts。固定の id を使うので、1 ページに 1 本だけ置く
 */
import type { Deck } from '@lib/audio/deck';
import type { GenJob, SrcJob } from '@lib/audio/listen-job';
import { hasFreq, type SrcName } from '@lib/audio/test-source';
import { Choice } from '@lib/ui/choice';
import { asleep } from '@lib/ui/device';
import { $ } from '@lib/ui/dom';
import { bindListenFile } from './listen-file';
import { bindRecorder, Recorder } from './recorder';

export type SrcKind = 'test' | 'file' | 'mic';
export interface Rec {
  /** チャンネルごとの列 */
  x: Float32Array[];
  F: number;
}
/** ページの状態の入れ物のうち、入力が読み書く分 */
export interface ListenState {
  kind: SrcKind;
  src: SrcName;
  /** 試し音源の周波数 [Hz]（周波数を使う音源だけ） */
  f: number;
  file: Rec | null;
  mic: Rec | null;
}
export interface ListenSourceOpts {
  deck: Deck;
  /** ファイルとマイクの長さの上限 [s] */
  max: number;
  /** 入力が変わった。計算を頼み直す */
  run: () => void;
  /** 入力のパネルの data 属性にページ固有の分を足す（syncTab の中で呼ぶ） */
  tab?: (el: HTMLElement) => void;
}

export class ListenSource {
  readonly rec: Recorder;
  /** Worker へ送った音源の鍵。空にする（forget）と次の send で送り直す */
  private key = '';
  private readonly tab = $('#ls-tab');

  constructor(
    private readonly s: ListenState,
    private readonly o: ListenSourceOpts,
  ) {
    const { deck, run } = o;
    new Choice<SrcKind>($('#ls-src'), (v) => {
      s.kind = v;
      if (v !== 'mic') this.rec.stop();
      this.syncTab();
      syncFileAway();
      run();
    });
    new Choice<SrcName>($('#p-src'), (v) => {
      s.src = v;
      this.syncTab();
      run();
    });

    /* ファイル: 選ぶ・パネルへ落とす */
    const syncFileAway = bindListenFile({
      max: o.max,
      context: () => deck.ctx(),
      take: (b, n) => {
        s.file = {
          x: Array.from({ length: Math.min(2, b.numberOfChannels) }, (_, c) => b.getChannelData(c).slice(0, n)),
          F: b.sampleRate,
        };
        this.forget();
      },
      isFile: () => s.kind === 'file',
      reload: run,
      /* 読み込みを待つ間に録音を始めてマイクのままなら、ファイルへ切り替えない */
      holdSwitch: () => {
        const recorded = this.rec.since();
        return () => s.kind === 'mic' && recorded();
      },
    });

    /* マイク: 押すと録り始め、もう一度押すか上限の秒数で止める */
    const rec = new Recorder(() => deck.ctx(), o.max);
    this.rec = rec;
    bindRecorder(rec, {
      button: $('#ls-rec'),
      msg: $('#ls-micMsg'),
      have: () => (s.mic ? s.mic.x[0].length / s.mic.F : null),
      before: () => deck.pause(),
    });
    /* 録音に混ざらないように、録っている間は再生ボタンでも鳴らさない */
    deck.blocked = () => rec.on || rec.preparing;
    rec.onDone = (x, F) => {
      s.mic = { x: [x], F };
      this.forget();
      rec.onChange();
      if (s.kind === 'mic') run();
    };

    document.addEventListener('visibilitychange', () => {
      if (!asleep()) return;
      deck.suspend();
      rec.stop();
    });
  }

  /** 入力のパネルへ、音源の種類と周波数の行を使うかを書く */
  syncTab(): void {
    this.tab.dataset.src = this.s.kind;
    this.tab.dataset.freq = String(this.s.kind === 'test' && hasFreq(this.s.src));
    this.o.tab?.(this.tab);
  }

  /** Worker へ送った音源のコピーを捨てる。次の send で送り直す */
  forget(): void {
    this.key = '';
  }

  /** ファイルかマイクで選んでいる、読み込み済みの音（試し音源では null） */
  private loaded(): Rec | null {
    const { s } = this;
    return s.kind === 'file' ? s.file : s.kind === 'mic' ? s.mic : null;
  }

  /** 計算に使う音源があるか。ファイルやマイクを選んでいて、まだ音がなければ false */
  has(): boolean {
    return this.s.kind === 'test' || !!this.loaded();
  }

  /** has と同じ値を返す。音源があれば、前と違うときだけ Worker へ音源を送る */
  send(worker: Worker): boolean {
    if (!this.has()) return false;
    const { s } = this,
      rec = this.loaded();
    const key = rec ? `r${rec.x[0].length}/${rec.F}/${s.kind}` : `g${s.src}/${hasFreq(s.src) ? s.f : 0}`;
    if (key !== this.key) {
      this.key = key;
      worker.postMessage(
        (rec ? { kind: 'src', x: rec.x, F: rec.F } : { kind: 'gen', name: s.src, f: s.f }) satisfies GenJob | SrcJob,
      );
    }
    return true;
  }
}
