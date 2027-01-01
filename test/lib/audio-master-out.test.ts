import { describe, expect, it } from 'vitest';
import { MasterOut, SETTLE } from '../../src/lib/audio/master-out';

/** つないだ順だけを記録するノードと AudioContext の代わり */
function fake() {
  const log: string[] = [];
  const param = (name: string, init = 0) => ({
    value: init,
    setValueAtTime: (v: number, t: number) => log.push(`${name}.set(${v}, ${t})`),
    setTargetAtTime: (v: number, t: number, k: number) => log.push(`${name}.target(${v.toFixed(4)}, ${t}, ${k})`),
  });
  const node = (name: string) => {
    const n: Record<string, unknown> = {
      connect: (to: { name: string }) => {
        log.push(`${name}->${to.name}`);
        return to;
      },
      name,
    };
    return n;
  };
  const gain = Object.assign(node('master'), { gain: param('gain') });
  const lim = Object.assign(node('lim'), {
    threshold: param('threshold'),
    knee: param('knee'),
    ratio: param('ratio'),
    attack: param('attack'),
    release: param('release'),
  });
  const tone = Object.assign(node('tone'), {
    offset: param('offset'),
    start: () => log.push('tone.start()'),
    stop: (t: number) => log.push(`tone.stop(${t})`),
  });
  const ac = {
    currentTime: 1.5,
    destination: { name: 'out' },
    createGain: () => gain,
    createDynamicsCompressor: () => lim,
    createConstantSource: () => tone,
  };
  return {
    log,
    gain,
    lim,
    tone,
    ac: ac as unknown as AudioContext,
    src: node('src') as unknown as AudioNode,
  };
}

describe('MasterOut', () => {
  it('音源 → 音量 → リミッタ → 出力の順につなぎ、リミッタと音量を設定する', () => {
    const f = fake();
    new MasterOut(f.ac, f.src, -20);
    expect(f.log.filter((l) => l.includes('->'))).toEqual(['tone->lim', 'src->master', 'master->lim', 'lim->out']);
    const lim = f.lim as unknown as Record<string, { value: number }>;
    expect([lim.threshold.value, lim.knee.value, lim.ratio.value, lim.release.value]).toEqual([-3, 0, 20, 0.15]);
    expect((f.gain.gain as { value: number }).value).toBe(10 ** (-20 / 20));
  });

  it('作った時刻から SETTLE 秒の間だけアタックを長くして、最初の音の頭を小さくしない', () => {
    const f = fake();
    new MasterOut(f.ac, f.src, -20);
    expect((f.lim.attack as { value: number }).value).toBe(1);
    expect(f.log).toContain(`attack.set(0.002, ${1.5 + SETTLE})`);
  });

  it('無音の間もリミッタの計算が進むように、聞こえない大きさの音を SETTLE 秒より長く通す', () => {
    const f = fake();
    new MasterOut(f.ac, f.src, -20);
    const level = (f.tone.offset as { value: number }).value;
    expect(level).toBeGreaterThan(0);
    expect(level).toBeLessThanOrEqual(1e-5);
    expect(f.log).toContain('tone.start()');
    const end = Number(f.log.find((l) => l.startsWith('tone.stop('))?.slice(10, -1));
    expect(end).toBeGreaterThan(1.5 + SETTLE);
    expect(end).toBeLessThan(2);
    /* 途中でチャンネル数が変わると、リミッタが最初の状態に戻る */
    expect(f.lim).toMatchObject({ channelCount: 2, channelCountMode: 'explicit' });
  });

  it('vol は現在時刻から 0.01 s の時定数で音量へ向かわせる', () => {
    const f = fake();
    const m = new MasterOut(f.ac, f.src, -20);
    f.log.length = 0;
    m.vol(-6);
    expect(f.log).toEqual([`gain.target(${(10 ** (-6 / 20)).toFixed(4)}, 1.5, 0.01)`]);
  });
});
