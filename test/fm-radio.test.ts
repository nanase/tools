import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { sample } from '../src/lib/dsp/resample';
import { loudest } from '../src/lib/radio/clips';
import { TRACKS } from '../src/lib/radio/tracks';
import { REF_SAMPLES, STILL_SAMPLES } from '../src/tools/fm-radio/clips';
import { lowpass } from '../src/tools/fm-radio/dsp';
import { Link, type LinkParams, type Path } from '../src/tools/fm-radio/link';
import { duel, hear, measure, type Pcm, still } from '../src/tools/fm-radio/measure';
import { Phases } from '../src/tools/fm-radio/phase';
import { linkParams, Reception } from '../src/tools/fm-radio/reception';
import { SCENES, setupOf } from '../src/tools/fm-radio/scenes';
import { Sparks } from '../src/tools/fm-radio/sparks';
import { rfSpectrum } from '../src/tools/fm-radio/spectrum';
import { TERRAINS, Terrain } from '../src/tools/fm-radio/terrain';
import { REF_TRACKS } from '../src/tools/fm-radio/tracks';
import { BLOCK, RF_BLOCK } from '../src/tools/fm-radio/tx';
import { decode } from './mp3-decoder';

/* FM ラジオの送受信の計算。src/tools/fm-radio/link.ts・measure.ts */

const path = (a = 1, us = 0, ph = 0) => ({ a, us, ph, rate: 0 });

/** 同梱の断片（public/fm-radio）を 48 kHz の左右の音にする。復号の遅れの分は捨てる */
function clip(id: string): Pcm {
  const ch = decode(new Uint8Array(readFileSync(new URL(`../public/fm-radio/${id}-clip.mp3`, import.meta.url)))),
    at48k = (x: Float32Array) => Float32Array.from(sample(x.subarray(2257), 44100, 48000, false)),
    l = at48k(ch[0]);
  return [l, ch[1] ? at48k(ch[1]) : l];
}
/** 混信を測る 2 局の番組 */
const ref = (): [Pcm, Pcm] => {
  const [a, b] = REF_TRACKS.map((id) => loudest(clip(id), REF_SAMPLES));
  if (!a || !b) throw new Error('断片が短い');
  return [a, b];
};

/** 左右の音を作りながら blocks まとまり流し、各まとまりのあとに after を呼ぶ */
function run(
  p: Partial<LinkParams>,
  blocks: number,
  tone: (n: number) => number,
  after?: (l: Link, k: number, outL: Float32Array) => void,
  intf = false,
): Link {
  const l = new Link(48000),
    x = new Float32Array(BLOCK),
    zero = new Float32Array(BLOCK),
    oL = new Float32Array(BLOCK),
    oR = new Float32Array(BLOCK);
  l.set(p);
  for (let k = 0; k < blocks; k++) {
    for (let i = 0; i < BLOCK; i++) x[i] = tone(k * BLOCK + i);
    if (intf) l.process(zero, zero, oL, oR, x, x);
    else l.process(x, x, oL, oR);
    after?.(l, k, oL);
  }
  return l;
}
const sine = (f: number, a: number) => (n: number) => a * Math.sin((2 * Math.PI * f * n) / 48000);

describe('雑音', () => {
  it('CNR 10 dB より上では、モノラルの SN 比が CNR より 33 dB ほど良い', () => {
    for (const cnr of [15, 30])
      expect(measure({ cnr, mode: 'mono' }, { sec: 1 }).sinad - cnr, `${cnr} dB`).toBeCloseTo(33.5, 0);
  });

  it('CNR が 10 dB を下回ると、CNR の落ち方より急に悪くなる（しきい値）', () => {
    const at = (cnr: number) => measure({ cnr, mode: 'mono' }, { sec: 1 });
    const a = at(10),
      b = at(5),
      c = at(0);
    expect(a.sinad).toBeGreaterThan(41);
    expect(a.sinad - b.sinad).toBeGreaterThan(18);
    expect(c.sinad).toBeLessThan(10);
    expect(a.clicks).toBeLessThan(60);
    expect(c.clicks).toBeGreaterThan(5000);
  });

  it('ステレオはモノラルより 20 dB ほど雑音に弱い', () => {
    const p = { cnr: 30 };
    const d = measure({ ...p, mode: 'mono' }, { sec: 1 }).sinad - measure({ ...p, mode: 'stereo' }, { sec: 1 }).sinad;
    expect(d).toBeGreaterThan(17);
    expect(d).toBeLessThan(22);
  });

  it('自動は、電波が弱くなるほど左右の差を絞る', () => {
    const blend = [40, 8, 0].map((cnr) => measure({ cnr, mode: 'auto' }, { sec: 1.2 }).blend);
    expect(blend[0]).toBeGreaterThan(0.95);
    expect(blend[1]).toBeGreaterThan(0.5);
    expect(blend[1]).toBeLessThan(0.9);
    expect(blend[2]).toBeLessThan(0.4);
  });

  it('強い雑音のあと、ステレオに 1 秒以内に戻る', () => {
    const tone = sine(700, 0.4);
    for (const cnr of [-15, 0]) {
      const l = run({ cnr }, 1500, tone),
        x = new Float32Array(BLOCK),
        o = new Float32Array(BLOCK);
      l.set({ cnr: 50 });
      let t = 0;
      while ((l.lock < 0.5 || l.blend < 0.5) && t < 1000) {
        for (let i = 0; i < BLOCK; i++) x[i] = tone((1500 + t) * BLOCK + i);
        l.process(x, x, o, o);
        t++;
      }
      expect((t * BLOCK) / 48000, `CNR ${cnr} dB のあと`).toBeLessThan(1);
    }
  });
});

describe('自動車の雑音', () => {
  it('決めた回数だけ出る', () => {
    const dt = BLOCK / 48000,
      sec = 120;
    for (const rate of [10, 50, 100, 200]) {
      const sparks = new Sparks(),
        I = new Float32Array(RF_BLOCK),
        Q = new Float32Array(RF_BLOCK);
      let n = 0;
      for (let k = 0; k < sec / dt; k++) if (sparks.add(I, Q, rate, dt, 1)) n++;
      expect(Math.abs(n / sec / rate - 1), `${rate} 回/秒`).toBeLessThan(0.05);
    }
  });

  it('電波が強いほど目立たない', () => {
    const at = (cnr: number) => measure({ cnr, impulse: 50 }, { sec: 3 }).sinad;
    const reference = at(48.6);
    expect(reference).toBeGreaterThan(29);
    expect(reference).toBeLessThan(35);
    expect(at(75)).toBeGreaterThan(reference + 10);
    expect(at(20)).toBeLessThan(reference - 5);
  });

  it('強い B 局を聴くときは、A 局の弱さに引きずられない', () => {
    const p: LinkParams = { ...new Link(48000).p, cnr: 42, intf: { a: 10 ** (39 / 20), off: 0 } },
      b = hear({ p: { ...p, impulse: 50 }, own: true }, null, 3).sinad;
    expect(b).toBeGreaterThan(45);
    expect(b).toBeCloseTo(measure({ cnr: 81, impulse: 50 }, { sec: 3 }).sinad, 1);
  });

  it('振幅制限を切っても、大きいパルスで出力が跳ね上がらない', () => {
    let peak = 0;
    run({ cnr: 0, impulse: 100, limiter: false }, 2000, sine(1000, 0.5), (_, k, o) => {
      if (k > 200) for (const v of o) peak = Math.max(peak, Math.abs(v));
    });
    expect(peak).toBeLessThan(8);
  });
});

describe('ステレオ', () => {
  it('左右が 40 dB 以上分かれ、パイロットに同期する', () => {
    const m = measure({ cnr: 80, mode: 'stereo' }, { sec: 1.5, left: true });
    expect(m.right).toBeGreaterThan(40);
    expect(m.lock).toBeGreaterThan(0.95);
  });

  it('モノラルの放送では同期しない', () => {
    expect(measure({ cnr: 60, stereo: false }).lock).toBeLessThan(0.01);
  });
});

describe('多重経路', () => {
  const at = (a: number, us: number) =>
    measure({ cnr: 60, mode: 'stereo', paths: [path(), path(a, us, 3.1)] }, { sec: 1 }).sinad;

  it('反射波が強いほど、遅れが大きいほど歪む', () => {
    expect(at(0.3, 5)).toBeCloseTo(47, 0);
    expect(at(0.7, 5)).toBeCloseTo(33.8, 0);
    expect(at(0.5, 1)).toBeCloseTo(65.4, 0);
    expect(at(0.5, 20)).toBeCloseTo(27.3, 0);
  });

  it('遅れのない経路を足しても歪まない', () => {
    expect(at(0.5, 0)).toBeGreaterThan(60);
  });
});

describe('経路の入れ替わり', () => {
  /** 2 本の経路を流し、途中で next に切り替えた時点の、電波の 1 サンプルごとの動きの大きさ（ふだんの最大に対する比） */
  function jump(first: Path[], next: Path[]): number {
    const at = 40;
    let step = 0,
      usual = 0;
    run(
      { cnr: 140, stereo: false, dev: 20000, paths: first },
      at + 2,
      () => 0.8,
      (l, k) => {
        if (k === at - 1) l.cap.nRf = 0;
        if (k === at) l.set({ paths: next });
        if (k !== at + 1) return;
        const { I, Q } = l.cap,
          d = (i: number) => Math.hypot(I[i] - I[i - 1], Q[i] - Q[i - 1]);
        step = d(RF_BLOCK);
        for (let i = 1; i < RF_BLOCK; i++) usual = Math.max(usual, d(i));
      },
    );
    return step / usual;
  }
  const a = { id: 0, us: 0, ph: 0, rate: 0 },
    b = { id: 7, us: 31, ph: 2, rate: 0 };

  it('強さの順が替わっても、電波に段差が出ない', () => {
    const first = [
        { ...a, a: 1 },
        { ...b, a: 0.99 },
      ],
      next = [
        { ...b, a: 1 },
        { ...a, a: 0.99 },
      ],
      bare = (list: Path[]) => list.map(({ id: _, ...p }) => p);
    expect(jump(first, next)).toBeLessThan(1.2);
    /* 番号がなければ、並び順で同じ経路とみなすので段差が出る */
    expect(jump(bare(first), bare(next))).toBeGreaterThan(5);
  });

  it('届かなくなった経路は、なめらかに消える', () => {
    const first = [
      { ...a, a: 1 },
      { ...b, a: 0.9 },
    ];
    expect(jump(first, first.slice(0, 1))).toBeLessThan(1.2);
  });
});

describe('混信', () => {
  const [a, b] = ref();
  const db = (du: number, off: number, mode: LinkParams['mode'], own = false) =>
    duel({ ...new Link(48000).p, cnr: 60, mode, intf: { a: 10 ** (-du / 20), off }, tune: own ? off : 0 }, a, b, own)
      .db;

  it('同じ周波数では、強いほうだけが聞こえる（捕獲効果）', () => {
    expect(db(6, 0, 'mono')).toBeGreaterThan(14);
    expect(db(-6, 0, 'mono')).toBeLessThan(-20);
    expect(db(-6, 0, 'mono', true)).toBeGreaterThan(10);
  });

  it('25〜50 kHz ずれると、強さが 10 dB 違ってもステレオの音を乱す', () => {
    expect(db(10, 25000, 'stereo')).toBeLessThan(10);
    expect(db(10, 50000, 'stereo')).toBeLessThan(10);
    expect(db(10, 50000, 'mono')).toBeGreaterThan(30);
  });

  it('150 kHz 以上離れた局は、10 dB 強くても聞こえない', () => {
    for (const off of [150000, 200000]) expect(db(-10, off, 'stereo'), `${off} Hz`).toBeGreaterThan(50);
  });

  it('離れた B 局の電波が、反対側の周波数で受信されない', () => {
    const dc = (p: Partial<LinkParams>) => {
      let s = 0,
        n = 0;
      run(
        { cnr: 50, mode: 'mono', ...p },
        400,
        sine(1000, 0.3),
        (l, k) => {
          if (k < 200) return;
          for (const v of l.mpx) s += v;
          n += l.mpx.length;
        },
        true,
      );
      return Math.abs((s / n) * 75);
    };
    /* 折り返すと、400 kHz 離れた局が −80 kHz に出る */
    expect(dc({ tune: -200000, intf: { a: 2, off: 200000 } })).toBeLessThan(1);
    /* A 局と 200 kHz 離れた B 局に合わせれば、B 局を受信する */
    expect(dc({ tune: 200000, intf: { a: 1, off: 200000 } })).toBeLessThan(1);
  });
});

describe('表示用のスペクトル', () => {
  it('B 局の電波が、反対側の端に折り返して出ない', () => {
    const power = new Float64Array(2048);
    run(
      { cnr: 80, intf: { a: 10, off: 200000 } },
      300,
      (n) => sine(800, 0.5)(n) + sine(4000, 0.3)(n),
      (l, k) => {
        if (k % 12 === 3 && k > 60) {
          const sp = rfSpectrum(l.cap.I, l.cap.Q);
          for (let i = 0; i < sp.length; i++) power[i] += 10 ** (sp[i] / 10);
        }
        if (k % 12 === 11) l.cap.nRf = l.cap.nMpx = 0;
      },
      true,
    );
    const peak = (khz: number) => {
      const c = Math.round(1024 + (khz / 480) * 2048);
      return 10 * Math.log10(Math.max(...power.subarray(c - 8, c + 8)) / 20);
    };
    expect(peak(200)).toBeGreaterThan(0);
    expect(peak(-200)).toBeLessThan(-80);
    expect(peak(-220)).toBeLessThan(-60);
  });

  it('無変調の搬送波が 0 dB になる', () => {
    const I = new Float32Array(2048).fill(1),
      sp = rfSpectrum(I, new Float32Array(2048));
    expect(sp[1024]).toBeCloseTo(0, 5);
    expect(sp[1200]).toBeLessThan(-100);
  });
});

describe('標本化周波数', () => {
  it('44.1 kHz の AudioContext でも、ステレオで受信できる', () => {
    const l = new Link(44100),
      x = new Float32Array(BLOCK),
      z = new Float32Array(BLOCK),
      oL = new Float32Array(BLOCK),
      oR = new Float32Array(BLOCK);
    l.set({ cnr: 50 });
    let eL = 0,
      eR = 0;
    for (let k = 0; k < 700; k++) {
      for (let i = 0; i < BLOCK; i++) x[i] = 0.6 * Math.sin((2 * Math.PI * 1000 * (k * BLOCK + i)) / 44100);
      l.process(x, z, oL, oR);
      if (k > 500)
        for (let i = 0; i < BLOCK; i++) {
          eL += oL[i] ** 2;
          eR += oR[i] ** 2;
        }
    }
    expect(l.lock).toBeGreaterThan(0.95);
    expect(10 * Math.log10(eL / eR)).toBeGreaterThan(30);
  });
});

describe('場面の SINAD', () => {
  const programs = ref();
  /* オーナーが選んだ試作の値 [dB]。番組の断片で測る混信の 3 場面は、断片の切り出し方で少し動く */
  const want: Record<string, number> = {
    町の放送局: 57.7,
    受信できる限界: 23.5,
    山の陰: 6.2,
    盆地の外の局: -20.6,
    峰を越える電波: -4.3,
    ビルの反射: 14.8,
    海の向こうの島: 46.6,
    '同じ周波数の 2 局': 10,
    'わずかに違う周波数の 2 局': 3.8,
    隣の周波数の局: -19.4,
    飛行機の反射: 21.8,
    沖まで届く大きな局: 41.2,
  };
  it.each(SCENES.map((s) => [s.name, s] as const))('%s', (name, s) => {
    const t = new Terrain(TERRAINS[s.terrain]),
      setup = setupOf(s, t.def),
      o = new Reception(t, setup).read(setup.rx.x, new Phases()),
      p = { ...new Link(48000).p, ...linkParams(setup, o) };
    expect(Math.abs(hear({ p, own: o.own }, programs).sinad - want[name])).toBeLessThan(s.tx2 ? 1.5 : 0.6);
  });
});

describe('停止中の図', () => {
  it('番組の断片から、電波と音とスペクトルを作る', () => {
    const pcm = loudest(clip('jazz'), STILL_SAMPLES);
    expect(pcm).not.toBeNull();
    if (!pcm) return;
    const s = still({ ...new Link(48000).p }, pcm, null);
    expect([s.I, s.L, s.rf, s.mpx, s.sent].map((x) => x.length)).toEqual([2048, 2048, 2048, 2048, 2048]);
    expect(Math.hypot(...s.L) / Math.sqrt(2048)).toBeGreaterThan(0.05);
    /* 19 kHz のパイロット */
    const at = (khz: number) => Math.round((khz * 4096) / 480);
    expect(s.mpx[at(19)]).toBeGreaterThan(-25);
    expect(s.mpx[at(19)]).toBeGreaterThan(s.mpx[at(17)] + 20);
  });

  it('どの番組の断片も、測定に足りる長さがある', () => {
    for (const t of TRACKS) expect(loudest(clip(t.id), REF_SAMPLES), t.id).not.toBeNull();
  });
});

describe('部品', () => {
  it('低域通過フィルタは、直流の利得が 1 で、左右対称', () => {
    const h = lowpass(95, 1 / 3, 60);
    expect(h.reduce((a, b) => a + b)).toBeCloseTo(1, 5);
    for (let i = 0; i < 47; i++) expect(h[i]).toBe(h[94 - i]);
  });

  it('短すぎる音からは断片を取らない', () => {
    const x = new Float32Array(100);
    expect(loudest([x, x], 128)).toBeNull();
  });
});
