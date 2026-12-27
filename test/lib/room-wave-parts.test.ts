import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/* 楽器のページの「残響」パネルと「波形」パネルは、共通の部品（components/RoomPanel.astro・WavePanel.astro）で作る。design/components.md */
const SRC = new URL('../../src/', import.meta.url);
const read = (p: string) => readFileSync(new URL(p, SRC), 'utf8');
/** ツールのフォルダの .ts をまとめて読む（client.ts を役割ごとのファイルに分けたページがある） */
const readTool = (p: string) =>
  readdirSync(new URL(`tools/${p}/`, SRC))
    .filter((f) => f.endsWith('.ts'))
    .map((f) => read(`tools/${p}/${f}`))
    .join('\n');
const PAGES = ['piano', 'organ', 'guitar', 'trumpet', 'violin'];

describe('楽器のページの「残響」パネル・「波形」パネル', () => {
  it('ページに「残響」パネル（hd-room）と「波形」パネル（hd-wave）を手書きせず、部品を使う', () => {
    for (const p of PAGES) {
      const s = read(`pages/${p}.astro`);
      expect(s, p).not.toMatch(/hid="hd-(room|wave)"/);
      expect(s, p).toContain('<RoomPanel ');
      expect(s, p).toContain('<WavePanel ');
    }
  });

  it('部屋の選択と表示値は bindRoom で結び、ページで roomOf・acoustics から作り直さない', () => {
    for (const p of PAGES) {
      const s = readTool(p);
      expect(s, p).toContain('bindRoom(');
      expect(s, p).not.toMatch(/\broomOf\(|\bacoustics\(/);
    }
  });

  it('「波形」パネルのないオルゴールも、「残響」パネルには部品を使う', () => {
    const s = read('pages/music-box.astro');
    expect(s).not.toMatch(/hid="hd-room"/);
    expect(s).toContain('<RoomPanel ');
    expect(readTool('music-box')).toContain('bindRoom(');
  });

  it('波形の表示（#w-t1・#s-t1）はページで描かず、WaveView に任せる', () => {
    for (const p of PAGES) {
      const s = readTool(p);
      expect(s, p).toContain('new WaveView(');
      expect(s, p).not.toMatch(/#(w|s)-t1/);
    }
  });
});
