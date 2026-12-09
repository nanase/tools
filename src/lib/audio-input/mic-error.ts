/** getUserMedia が失敗したときに画面へ出す文言（マイクを使うページが同じ表を使う） */

const MIC_ERR: Record<string, string> = {
  NotAllowedError: 'マイクの使用が許可されませんでした',
  SecurityError: 'マイクの使用が許可されませんでした',
  NotFoundError: 'マイクが見つかりません',
  NotReadableError: 'マイクをほかのアプリが使っています',
};

/** 失敗の理由（DOMException の name）から出す文言を返す。表にないものは名前を添える */
export function micErrorMessage(e: unknown): string {
  const n = e instanceof Error ? e.name : String(e);
  return MIC_ERR[n] || `マイクを使えませんでした（${n}）`;
}
