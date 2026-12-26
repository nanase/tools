/** 3 案で共通の動作: 設定 → Worker で圧縮と復元 → 画面の数値と試聴 */
import { Deck, type Track } from '@lib/audio/deck';
import { DeckPanel } from '@lib/audio/deck-panel';
import { onPick } from '@lib/audio/gesture';
import { PlayOnPick } from '@lib/audio/play-on-pick';
import { COL } from '@lib/gfx/wave-canvas';
import { comma } from '@lib/num/format';
import { initToolPage } from '@lib/page/tool-page';
import { asleep } from '@lib/ui/device';
import { $, setText as txt } from '@lib/ui/dom';
import { ParamGroup } from '@lib/ui/param';
import { PickMenu } from '@lib/ui/pick-menu';
import { BLOCKS, GAIN, METHODS, methodOf, VOL } from './params';
import { FS, LISTEN, SOUNDS, type SoundId } from './sounds';
import type { Job, Out } from './worker';

export type Res = Required<Omit<Out, 'err'>> & { method: string };

export interface EngineOpts {
  root: HTMLElement;
  /** 試聴する音。Deck に渡す列を作る */
  tracks: (r: Res) => Track[];
  onRes: (r: Res) => void;
  /** 見本の音ごとの大きさ（WAV を 1 とした比） */
  onRate?: (src: SoundId, v: number | null) => void;
  color?: (sel: number) => string;
  sel: number;
}
export const toF = (x: Int32Array): Float32Array => Float32Array.from(x, (v) => Math.max(-1, Math.min(1, v / 32768)));

/** 残りだけの音。予測を使わなかったブロックは、書いた値そのもの */
export function residualTrack(r: Res): Float32Array[] {
  const o = r.ch.map((c) => new Float32Array(c.length));
  for (const f of r.enc.frames)
    f.subs.forEach((s, c) => {
      const raw = s.kind === 'verbatim' || s.kind === 'constant' ? s.x : s.res;
      for (let i = 0; i < f.n; i++) o[c][f.start + i] = Math.max(-1, Math.min(1, raw[i] / 32768));
    });
  return o;
}

export class Engine {
  readonly deck = new Deck();
  readonly panel: DeckPanel;
  readonly starter: PlayOnPick;
  res: Res | null = null;
  src: SoundId | 'file' = 'piano';
  method = 'auto';
  block = 4096;
  gain = 0;
  private file: Int32Array[] | null = null;
  private w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  private n = 0;
  private busy: Job | null = null;
  private dirty = false;
  private want: SoundId[] = [];
  readonly srcMenu: PickMenu<SoundId>;

  constructor(readonly o: EngineOpts) {
    initToolPage();
    this.deck.sel = o.sel;
    this.starter = new PlayOnPick(this.deck);
    this.panel = new DeckPanel(this.deck, {
      root: o.root,
      color: () => o.color?.(this.deck.sel) ?? COL.ink3,
      onToggle: () => this.starter.cancel(),
      onSelect: (e) => this.starter.pick(e),
    });
    this.w.onmessage = (e: MessageEvent<Out>) => this.got(e.data);
    const root = $('#fl-src');
    this.srcMenu = new PickMenu<SoundId>(root, (v) => {
      this.src = v;
      this.srcMenu.set(v);
      this.srcMenu.btn.textContent = SOUNDS.find((x) => x[0] === v)?.[1] ?? '';
      txt('#ls-fileMsg', 'まだ選んでいません');
      this.ask();
    });
    onPick($('#fl-src .pk-l'), (e) => this.starter.pick(e, true));
    const m = new PickMenu<string>($('#fl-method'), (v) => {
      this.method = v;
      m.set(v);
      m.btn.textContent = METHODS.find((x) => x[0] === v)?.[1] ?? '';
      this.ask(true);
    });
    const b = new PickMenu<string>($('#fl-block'), (v) => {
      this.block = Number(v);
      b.set(v);
      b.btn.textContent = `${BLOCKS.find((x) => x[0] === v)?.[1]} 個`;
      this.ask(true);
    });
    new ParamGroup<'gain'>([GAIN], (v) => {
      if (this.gain === v.gain) return;
      this.gain = v.gain;
      this.ask(true);
    });
    new ParamGroup<'vol'>([VOL as typeof VOL & { k: 'vol' }], (v) => this.deck.volume(v.vol));
    const inp = $<HTMLInputElement>('#ls-file');
    $('#ls-fileBtn').addEventListener('click', () => inp.click());
    inp.addEventListener('change', () => void this.read(inp.files?.[0]));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && asleep()) this.deck.suspend();
    });
    $('#ls-save').addEventListener('click', () => {
      if (!this.res) return;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([this.res.enc.bytes as BlobPart], { type: 'audio/flac' }));
      a.download = 'sample.flac';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
    this.ask(true);
  }
  private async read(f: File | undefined): Promise<void> {
    if (!f) return;
    try {
      const b = await new OfflineAudioContext(2, FS, FS).decodeAudioData(await f.arrayBuffer()),
        n = Math.min(b.length, FS * 10);
      this.file = Array.from({ length: Math.min(2, b.numberOfChannels) }, (_, c) =>
        Int32Array.from(b.getChannelData(c).subarray(0, n), (v) => Math.max(-32768, Math.min(32767, Math.round(v * 32768)))),
      );
      this.src = 'file';
      this.srcMenu.btn.textContent = 'ファイル';
      txt('#ls-fileMsg', f.name);
      this.ask();
    } catch {
      txt('#ls-fileMsg', 'このファイルは読めませんでした');
    }
  }
  /** 今の設定で計算し直す。all なら、見本の音の一覧も作り直す */
  ask(all = false): void {
    this.dirty = true;
    /* 「音による違い」に出す音から先に計算する */
    if (all && this.o.onRate) this.want = [...new Set<SoundId>(['noise', 'sine', 'voice', 'piano', 'drums', 'pad', ...SOUNDS.map((s) => s[0])])];
    this.pump();
  }
  private pump(): void {
    if (this.busy) return;
    const only = !this.dirty,
      src = only ? this.want.shift() : this.src;
    if (!src) return;
    if (!only) this.dirty = false;
    this.busy = { id: ++this.n, src, gain: 10 ** (this.gain / 20), block: this.block, method: methodOf(this.method), only };
    if (src === 'file' && this.file) this.busy.file = this.file;
    $('#ls-busy').hidden = only;
    this.w.postMessage(this.busy);
  }
  private got(m: Out): void {
    this.busy = null;
    if (m.err) console.error(m.err);
    else if (!this.dirty || !m.ch) {
      if (m.src !== 'file') this.o.onRate?.(m.src, m.flac / m.wav);
      if (m.enc && m.ch && m.dec) this.show({ ...(m as Required<Out>), method: this.method });
    }
    this.pump();
  }
  /** 試聴の列を入れ替える */
  play(t: Track[]): void {
    const k = LISTEN[this.res?.src ?? ''] ?? 1,
      f = (c: Float32Array) => (k === 1 ? c : c.map((v) => v * k));
    this.deck.set(
      t.map((x) => (x instanceof Float32Array ? f(x) : x.map(f))),
      FS,
    );
  }
  private show(r: Res): void {
    this.res = r;
    this.play(this.o.tracks(r));
    $('#ls-busy').hidden = true;
    const n = r.ch.length * r.ch[0].length,
      p = r.flac / r.wav;
    txt('#sz-w', `${comma(Math.round(r.wav / 1000))} KB`);
    txt('#sz-f', `${comma(Math.round(r.flac / 1000))} KB`);
    $('#sz-b').style.width = `${Math.min(100, 100 * p)}%`;
    txt('#sz-p', `${(100 * p).toFixed(p < 0.1 ? 1 : 0)} %`);
    txt('#sz-m', comma(r.miss));
    txt('#sz-n', comma(n));
    this.starter.ready();
    this.panel.touch();
    this.o.onRes(r);
  }
}
