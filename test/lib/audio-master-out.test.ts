import { describe, expect, it } from 'vitest';
import { MasterOut } from '../../src/lib/audio/master-out';

/** つないだ順だけを記録するノードと AudioContext の代わり */
function fake() {
  const log: string[] = [];
  const param = (name: string, init = 0) => ({
    value: init,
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
  const ac = {
    currentTime: 1.5,
    destination: { name: 'out' },
    createGain: () => gain,
    createDynamicsCompressor: () => lim,
  };
  return {
    log,
    gain,
    lim,
    ac: ac as unknown as AudioContext,
    src: node('src') as unknown as AudioNode,
  };
}

describe('MasterOut', () => {
  it('音源 → 音量 → リミッタ → 出力の順につなぎ、リミッタと音量を設定する', () => {
    const f = fake();
    new MasterOut(f.ac, f.src, -20);
    expect(f.log).toEqual(['src->master', 'master->lim', 'lim->out']);
    const lim = f.lim as unknown as Record<string, { value: number }>;
    expect([lim.threshold.value, lim.knee.value, lim.ratio.value, lim.attack.value, lim.release.value]).toEqual([
      -3, 0, 20, 0.002, 0.15,
    ]);
    expect((f.gain.gain as { value: number }).value).toBe(10 ** (-20 / 20));
  });

  it('vol は現在時刻から 0.01 s の時定数で音量へ向かわせる', () => {
    const f = fake();
    const m = new MasterOut(f.ac, f.src, -20);
    f.log.length = 0;
    m.vol(-6);
    expect(f.log).toEqual([`gain.target(${(10 ** (-6 / 20)).toFixed(4)}, 1.5, 0.01)`]);
  });
});
