/**
 * AudioWorkletGlobalScope の名前（TypeScript の DOM の型にはない）。ワークレットのモジュールで使う。
 * 型はプロジェクト全体に適用されるが、主スレッドにはこれらの名前がない。主スレッドのコードからは使わない
 */
declare const sampleRate: number;
declare const currentTime: number;
declare const currentFrame: number;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(name: string, ctor: new () => AudioWorkletProcessor): void;
