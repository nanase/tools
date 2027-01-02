/** 「ピアノの音の改良記録」のページの、バージョンの一覧と音の部品・文章・曲の対応 */
import { readdirSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { HISTORY_PIECES, LINE_VERSION, playedBy, VERSIONS } from '../src/tools/piano/history/versions';
import type { Host } from '../src/tools/piano/history/voice';
import type { PieceData } from '../src/tools/piano/score';

const ids = VERSIONS.map((v) => v.id);

describe('バージョンの一覧', () => {
  it('どのバージョンにも、音の部品 3 本と文章がある', () => {
    expect(readdirSync('public/piano-history').sort()).toEqual([...ids].sort());
    for (const id of ids)
      expect(readdirSync(`public/piano-history/${id}`).sort(), id).toEqual(['host.js', 'synth.js', 'worklet.js']);
    const notes = readFileSync('src/tools/piano/history/Notes.astro', 'utf8');
    expect([...notes.matchAll(/data-ver="([^"]+)"/g)].map((m) => m[1])).toEqual(ids);
  });
  it('公開した日の順に並ぶ', () => {
    const dates = VERSIONS.map((v) => v.date);
    expect(dates).toEqual([...dates].sort());
  });
});

describe('曲の弾き方', () => {
  const hosts = new Map<string, Host>(),
    data = new Map<string, PieceData>();
  beforeAll(async () => {
    for (const id of ids)
      hosts.set(id, await import(/* @vite-ignore */ pathToFileURL(`public/piano-history/${id}/host.js`).href));
    for (const p of HISTORY_PIECES) data.set(p.v, await p.load());
  });

  it('一覧の adds は、音の部品が弾ける曲と一致する', () => {
    for (const id of ids)
      for (const p of HISTORY_PIECES) {
        const song = hosts.get(id)?.song(p.v, data.get(p.v) as PieceData);
        expect(!!song, `${id} ${p.v}`).toBe(playedBy(id, p.v) === id);
      }
  });
  it('当時なかった曲は、その曲を弾ける一番古いバージョンの弾き方にする', () => {
    expect(playedBy('v1', 'bwv846')).toBe('v1');
    expect(playedBy('v1', 'gymno2')).toBe('v2');
    expect(playedBy('v1', 'chaconne')).toBe('v3');
    expect(playedBy('v6', 'chaconne')).toBe('v6');
  });
  it('どのバージョンも弾けない曲は、弾き方がない', () => {
    expect(playedBy('v6', 'none')).toBeUndefined();
  });
  it('目盛りのテンポは、すべての曲を弾けるバージョンのものにする', () => {
    for (const p of HISTORY_PIECES) expect(playedBy(LINE_VERSION, p.v), p.v).toBe(LINE_VERSION);
  });
});
