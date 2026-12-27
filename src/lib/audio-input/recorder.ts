/**
 * マイクで数秒を録る。雑音を消す・音量をそろえる処理（ブラウザの既定）は切り、未加工のサンプルをそのまま集める。
 * 録っている間は鳴らさない（スピーカへはつながない）ので、ハウリングは起きない。
 * bindRecorder は、録音のボタンとメッセージを Recorder につなぐ。
 * 押して始め、押すか上限で終わる 1 回の録音で、capture.ts の AudioIn（マイクを受け続けて解析器へ流す入力）とは別のもの
 */
import { setText } from '@lib/ui/dom';
import { micErrorMessage } from './mic-error';
import workletUrl from './recorder-worklet.ts?worker&url';

export class Recorder {
  on = false;
  msg = '';
  /** 録った長さ [s] */
  sec = 0;
  private chunks: Float32Array[] = [];
  private n = 0;
  private st: MediaStream | null = null;
  private node: AudioWorkletNode | null = null;
  private loaded = new WeakSet<AudioContext>();
  /** マイクの準備の回ごとの ID。準備していないときと、やめたときは null */
  private pending: object | null = null;
  /** start を呼んだ回数 */
  private starts = 0;
  onChange: () => void = () => {};
  /** 録り終えたとき（max 秒に達したときも） */
  onDone: (x: Float32Array, fs: number) => void = () => {};

  constructor(
    private readonly ac: () => AudioContext | null,
    readonly max: number,
  ) {}

  /** マイクを準備している（start を呼んでから、録り始めるまで） */
  get preparing(): boolean {
    return this.pending !== null;
  }

  /** このあとに start を呼んだかを返す関数を作る */
  since(): () => boolean {
    const n = this.starts;
    return () => this.starts !== n;
  }

  async start(): Promise<void> {
    this.starts++;
    const ac = this.ac();
    if (!ac || !navigator.mediaDevices?.getUserMedia || !ac.audioWorklet) {
      this.msg = 'この環境ではマイクを使えません。';
      this.onChange();
      return;
    }
    this.msg = 'マイクを準備中…';
    const turn = {};
    this.pending = turn;
    this.onChange();
    let st: MediaStream;
    try {
      await ac.resume();
      if (!this.loaded.has(ac)) {
        await ac.audioWorklet.addModule(workletUrl);
        this.loaded.add(ac);
      }
      if (this.pending !== turn) return;
      st = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
    } catch (e) {
      if (this.pending !== turn) return;
      this.pending = null;
      this.msg = micErrorMessage(e);
      this.onChange();
      return;
    }
    /* 許可を待つ間にやめていたら、マイクを手放す */
    if (this.pending !== turn) {
      for (const t of st.getTracks()) t.stop();
      return;
    }
    this.pending = null;
    let node: AudioWorkletNode;
    try {
      const src = ac.createMediaStreamSource(st);
      node = new AudioWorkletNode(ac, 'mic-rec', { numberOfOutputs: 0 });
      src.connect(node);
    } catch (e) {
      /* 組み立てられなければ、取ったマイクを手放す */
      for (const t of st.getTracks()) t.stop();
      this.msg = micErrorMessage(e);
      this.onChange();
      return;
    }
    this.st = st;
    const fs = ac.sampleRate,
      lim = Math.round(fs * this.max);
    this.chunks = [];
    this.n = 0;
    this.sec = 0;
    node.port.onmessage = (e: MessageEvent<Float32Array>) => {
      if (!this.on) return;
      this.chunks.push(e.data);
      this.n += e.data.length;
      this.sec = this.n / fs;
      if (this.n >= lim) this.stop();
      else this.onChange();
    };
    this.node = node;
    this.on = true;
    this.msg = '';
    this.onChange();
  }

  /** 録音を終える。準備中なら、録り始めずにやめる */
  stop(): void {
    if (this.pending) {
      this.pending = null;
      this.msg = '';
      this.onChange();
      return;
    }
    if (!this.on) return;
    this.on = false;
    const ac = this.ac();
    this.node?.port.close();
    this.node?.disconnect();
    this.node = null;
    for (const t of this.st?.getTracks() ?? []) t.stop();
    this.st = null;
    const fs = ac?.sampleRate ?? 48000,
      x = new Float32Array(Math.min(this.n, Math.round(fs * this.max)));
    let o = 0;
    for (const c of this.chunks) {
      if (o >= x.length) break;
      x.set(c.subarray(0, x.length - o), o);
      o += c.length;
    }
    this.chunks = [];
    this.onChange();
    if (x.length > fs * 0.5) this.onDone(x, fs);
    else {
      this.msg = '録音が短すぎます。0.5 秒以上録音してください。';
      this.onChange();
    }
  }
}

export interface RecorderUi {
  /** 録音のボタン。aria-pressed に録っているかを入れ、押すと録り始める・止める（準備中はやめる） */
  button: Element;
  /** メッセージを出す要素 */
  msg: Element;
  /** 録り終えたものの長さ [s]。まだ無ければ null */
  have: () => number | null;
  /** 録り始める前に呼ぶ（鳴らしているものを止める） */
  before: () => void;
}

/**
 * Recorder の onChange にボタンの状態とメッセージ（録音中・録った長さ・まだ無いとき・失敗）を表示させ、ボタンを押したときの
 * 録り始めと止め（準備中はやめる）を担当する。onDone は呼び出し側で入れ、録った音をしまってから rec.onChange() を呼ぶ
 */
export function bindRecorder(rec: Recorder, ui: RecorderUi): void {
  rec.onChange = () => {
    ui.button.setAttribute('aria-pressed', String(rec.on));
    const had = ui.have(),
      s =
        rec.msg ||
        (rec.on
          ? `録音中 ${rec.sec.toFixed(1)} / ${rec.max} 秒`
          : had !== null
            ? `${had.toFixed(1)} 秒`
            : 'まだ録音がありません');
    setText(ui.msg, s);
  };
  ui.button.addEventListener('click', () => {
    if (rec.on || rec.preparing) rec.stop();
    else {
      ui.before();
      void rec.start();
    }
  });
}
