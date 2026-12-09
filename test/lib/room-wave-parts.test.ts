import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/* 楽器のページの残響の枠と波形の枠は、共通の部品（components/RoomPanel.astro・WavePanel.astro）で作る。design/components.md */
const SRC = new URL('../../src/', import.meta.url);
const read = (p: string) => readFileSync(new URL(p, SRC), 'utf8');
const PAGES = ['piano', 'organ', 'guitar', 'trumpet', 'violin'];

describe('楽器のページの残響の枠・波形の枠', () => {
  it('ページに残響の枠（hd-room）と波形の枠（hd-wave）を手書きせず、部品を使う', () => {
    for (const p of PAGES) {
      const s = read(`pages/${p}.astro`);
      expect(s, p).not.toMatch(/hid="hd-(room|wave)"/);
      expect(s, p).toContain('<RoomPanel ');
      expect(s, p).toContain('<WavePanel ');
    }
  });

  it('部屋の選択と読み値は bindRoom で結び、ページで roomOf・acoustics から作り直さない', () => {
    for (const p of PAGES) {
      const s = read(`tools/${p}/client.ts`);
      expect(s, p).toContain('bindRoom(');
      expect(s, p).not.toMatch(/\broomOf\(|\bacoustics\(/);
    }
  });

  it('波形の表示（#w-t1・#s-t1）はページで描かず、WaveView に任せる', () => {
    for (const p of PAGES) {
      const s = read(`tools/${p}/client.ts`);
      expect(s, p).toContain('new WaveView(');
      expect(s, p).not.toMatch(/#(w|s)-t1/);
    }
  });
});
