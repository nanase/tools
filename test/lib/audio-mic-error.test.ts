import { describe, expect, it } from 'vitest';
import { micErrorMessage } from '../../src/lib/audio-input/mic-error';

const named = (name: string) => Object.assign(new Error('x'), { name });

describe('マイクのエラーの文言', () => {
  it('許可されない・見つからない・ほかのアプリが使っている', () => {
    expect(micErrorMessage(named('NotAllowedError'))).toBe(
      'マイクの使用が許可されませんでした。ブラウザの設定を確認してください。',
    );
    expect(micErrorMessage(named('SecurityError'))).toBe(
      'マイクの使用が許可されませんでした。ブラウザの設定を確認してください。',
    );
    expect(micErrorMessage(named('NotFoundError'))).toBe('マイクが見つかりません。');
    expect(micErrorMessage(named('NotReadableError'))).toBe('マイクはほかのアプリで使用中です。');
  });
  it('表にないものは名前を添える。Error でないものは文字にして添える', () => {
    expect(micErrorMessage(named('OverconstrainedError'))).toBe('マイクを使えませんでした（OverconstrainedError）。');
    expect(micErrorMessage('boom')).toBe('マイクを使えませんでした（boom）。');
  });
});
