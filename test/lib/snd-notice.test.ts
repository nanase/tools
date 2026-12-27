import { describe, expect, it } from 'vitest';
import { sndNotice } from '../../src/lib/ui/snd-notice';

/** textContent だけを持つ要素の代わり */
const el = () => ({ textContent: '' }) as unknown as HTMLElement;

describe('音のメッセージの出力先', () => {
  it('操作盤が出ていなければ音のパネルに出し、操作盤には出さない', () => {
    const panel = el(),
      float = el();
    sndNotice(panel, float, () => false).say('この環境では音を鳴らせません。');
    expect(panel.textContent).toBe('この環境では音を鳴らせません。');
    expect(float.textContent).toBe('');
  });

  it('操作盤が出ていれば、音のパネルが画面の外でも見えるように操作盤に出し、音のパネルには出さない', () => {
    const panel = el(),
      float = el();
    sndNotice(panel, float, () => true).say('この環境では音を鳴らせません。');
    expect(float.textContent).toBe('この環境では音を鳴らせません。');
    expect(panel.textContent).toBe('');
  });

  it('出している間に操作盤が出入りしたら、メッセージをその出力先へ移して 2 か所に出さない', () => {
    const panel = el(),
      float = el();
    let shown = false;
    const n = sndNotice(panel, float, () => shown);
    n.say('失敗');
    shown = true;
    n.sync();
    expect([panel.textContent, float.textContent]).toEqual(['', '失敗']);
    shown = false;
    n.sync();
    expect([panel.textContent, float.textContent]).toEqual(['失敗', '']);
  });

  it('空にすると、どちらからも消す', () => {
    const panel = el(),
      float = el();
    let shown = true;
    const n = sndNotice(panel, float, () => shown);
    n.say('失敗');
    shown = false;
    n.say('');
    expect([panel.textContent, float.textContent]).toEqual(['', '']);
  });
});
