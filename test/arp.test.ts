/** ARP のページ: 送信の段、2 つのテーブル、有効期間、もしもの場面、説明の文、表示、図 */
import { describe, expect, it } from 'vitest';
import {
  BCAST,
  HOSTS,
  type Id,
  jp,
  LAN,
  NEW_PR,
  type Plan,
  SCENES,
  type Scene,
  SOURCES,
  sameNet,
  TARGETS,
  TRIES,
  TTL,
  World,
  ZERO,
} from '../src/tools/arp/core';
import { moving } from '../src/tools/arp/figure';
import { houseSvg, NARROW, WIDE } from '../src/tools/arp/house';
import { STEPS } from '../src/tools/arp/how';
import { arpTable, frameRows, swTable } from '../src/tools/arp/panels';

const kinds = (p: Plan): string => p.steps.map((s) => s.k).join(' ');
const secs = (p: Plan): number => Math.round(p.steps.reduce((a, s) => a + s.dur, 0) * 10) / 10;
/** ARP テーブルの中身。「IP アドレスの末尾=MAC アドレスの末尾」の並び */
const arp = (w: World, id: Id): string =>
  [...w.live(id)].map(([k, r]) => `${k.split('.')[3]}=${r.mac.slice(-2)}`).join(' ');
const ports = (w: World): string => [...w.sw].map(([m, i]) => `${m.slice(-2)}=${i}`).join(' ');
const scene = (s: Scene): World => {
  const w = new World();
  w.setScene(s);
  return w;
};
/** 段 k のフレーム */
const frame = (p: Plan, k: string) => p.steps.find((s) => s.k === k)?.frame;

const ASK = 'look req judge rep save data done',
  HIT = 'look data done',
  ASK_WEB = 'look req judge rep save data fwd done',
  HIT_WEB = 'look data fwd done',
  NONE = 'look req wait req wait req wait fail',
  OLD = 'look data drop fail';
type Run = [steps: string, sec: number];
/** 場面・送信元・送信先ごとの、1 回目と 2 回目の段 */
function expected(s: Scene, a: Id, b: Id): [Run, Run] {
  if ((s === 'off' && b === 'pr') || (s === 'gate' && b === 'web'))
    return [
      [NONE, 11.8],
      [NONE, 11.8],
    ];
  if (s === 'swap' && a === 'pc' && b === 'pr')
    return [
      [OLD, 7.2],
      [OLD, 7.2],
    ];
  return b === 'web'
    ? [
        [ASK_WEB, 15.8],
        [HIT_WEB, 7.2],
      ]
    : [
        [ASK, 13.4],
        [HIT, 4.8],
      ];
}
const pairs = SCENES.flatMap(({ v }) =>
  SOURCES.flatMap((a) => TARGETS.filter((b) => b !== a).map((b) => [v, a, b] as const)),
);

describe('送信の段', () => {
  it.each(pairs)('%s: %s から %s', (s, a, b) => {
    const w = scene(s),
      runs = expected(s, a, b),
      asked = { [NONE]: TRIES, [OLD]: 0 }[runs[0][0]] ?? 1;
    runs.forEach((run, i) => {
      const p = w.send(a, b);
      expect([kinds(p), secs(p)]).toEqual(run);
      expect(p.ok).toBe(![NONE, OLD].includes(run[0]));
      expect(p.asked).toBe(i && asked === 1 ? 0 : asked);
    });
  });

  it('リクエストは全員へ、リプライとデータは 1 台だけへ送る', () => {
    const p = scene('normal').send('pc', 'pr');
    expect(p.steps.map((s) => s.to)).toEqual([
      undefined,
      ['pr', 'tv', 'nas', 'rt'],
      undefined,
      ['pc'],
      undefined,
      ['pr'],
      undefined,
    ]);
    expect(frame(p, 'req')).toMatchObject({ dst: BCAST, src: HOSTS.pc.mac, tpa: HOSTS.pr.ip, tha: ZERO });
    expect(frame(p, 'rep')).toMatchObject({ dst: HOSTS.pc.mac, src: HOSTS.pr.mac, spa: HOSTS.pr.ip });
  });

  it('本人だけが応答し、電源の切れた機器には届かない', () => {
    const p = scene('gate').send('pc', 'pr');
    expect(p.steps[2].marks).toEqual({ pr: 'ok', tv: 'none', nas: 'none' });
  });

  it('家の外へは、ルータの MAC アドレスと Web サーバの IP アドレスを宛先にして送る', () => {
    const p = scene('normal').send('pc', 'web');
    expect(p.hop).toBe('rt');
    expect(frame(p, 'req')?.tpa).toBe(HOSTS.rt.ip);
    expect(frame(p, 'data')).toMatchObject({ dst: HOSTS.rt.mac, tpa: HOSTS.web.ip });
    expect(frame(p, 'fwd')).toMatchObject({ dst: '', src: '', spa: HOSTS.pc.ip, tpa: HOSTS.web.ip });
  });
});

describe('テーブル', () => {
  it('問い合わせた機器と応答した機器だけが互いを保存する', () => {
    const w = scene('normal'),
      p = w.send('pc', 'pr');
    expect(LAN.map((i) => arp(w, i))).toEqual(['20=3C', '10=A4', '', '', '']);
    expect(ports(w)).toBe('A4=pc 3C=pr');
    expect(p.steps.map((s) => s.arp.size)).toEqual([0, 0, 0, 0, 1, 1, 1]);
    expect(kinds(w.send('pr', 'pc'))).toBe(HIT);
  });

  it('4 か所へ送った後の中身', () => {
    const w = scene('normal');
    for (const b of ['pr', 'tv', 'nas', 'web'] as const) w.send('pc', b);
    expect(LAN.map((i) => arp(w, i))).toEqual(['20=3C 30=E1 40=58 1=07', '10=A4', '10=A4', '10=A4', '10=A4']);
    expect(ports(w)).toBe('A4=pc 3C=pr E1=tv 58=nas 07=rt');
  });

  it('登録のある機器は、ほかの機器への問い合わせでも送信元の有効期間を延ばす', () => {
    const w = scene('normal');
    w.send('pc', 'pr');
    w.now = 30;
    w.send('pc', 'tv');
    expect(w.arp.pr.get(HOSTS.pc.ip)?.exp).toBe(30 + TTL);
  });

  it('有効期間の終わった登録は、ほかの機器への問い合わせでは復活しない', () => {
    const w = scene('normal');
    w.send('pc', 'pr');
    w.now = TTL + 1;
    w.send('pc', 'tv');
    expect(arp(w, 'pr')).toBe('');
  });

  it('有効期間の 60 秒が過ぎると削除する', () => {
    const w = scene('normal');
    for (const b of ['pr', 'tv', 'nas', 'web'] as const) w.send('pc', b);
    w.now = 59.9;
    expect(w.live('pc').size).toBe(4);
    w.now = 60.1;
    expect(w.live('pc').size).toBe(0);
  });

  it('消去すると調べ直す。スイッチのテーブルは残る', () => {
    const w = scene('normal');
    w.send('pc', 'pr');
    w.clear();
    expect(LAN.every((i) => !w.arp[i].size)).toBe(true);
    expect(ports(w)).toBe('A4=pc 3C=pr');
    expect(kinds(w.send('pc', 'pr'))).toBe(ASK);
  });
});

describe('2 つのテーブルの関係', () => {
  it('ARP テーブルにある機器は、スイッチのテーブルにも必ずある', () => {
    for (const { v } of SCENES) {
      const w = scene(v);
      for (const a of SOURCES)
        for (const b of TARGETS) {
          if (a === b) continue;
          w.send(a, b);
          w.now += 7;
          for (const i of LAN)
            for (const r of w.live(i).values())
              if (LAN.some((x) => w.macOf(x) === r.mac)) expect(w.sw.has(r.mac)).toBe(true);
        }
    }
  });
});

describe('プリンタを交換', () => {
  it('交換前の MAC アドレスが残り 45 秒で入っている', () => {
    const w = scene('swap');
    expect(arp(w, 'pc')).toBe('20=3C');
    expect(w.arp.pc.get(HOSTS.pr.ip)?.exp).toBe(45);
    expect(ports(w)).toBe('A4=pc');
  });

  it('全ポートに送られ、4 台とも破棄する', () => {
    const p = scene('swap').send('pc', 'pr');
    expect(p.steps[1].to).toEqual(['pr', 'tv', 'nas', 'rt']);
    expect(p.steps[2].marks).toEqual({ pr: 'no', tv: 'no', nas: 'no', rt: 'no' });
  });

  it('30 秒では届かず、60 秒進めるか消去すると新しい MAC アドレスで届く', () => {
    const w = scene('swap');
    w.now = 30;
    expect(w.send('pc', 'pr').ok).toBe(false);
    w.now = 60;
    expect(kinds(w.send('pc', 'pr'))).toBe(ASK);
    expect(w.arp.pc.get(HOSTS.pr.ip)?.mac).toBe(NEW_PR);
    const v = scene('swap');
    v.clear();
    expect(v.send('pc', 'pr').ok).toBe(true);
  });
});

describe('同じネットワークかの判断', () => {
  it('上位 24 ビットが一致すれば同じネットワークにある', () => {
    expect(sameNet('192.0.2.10', '192.0.2.200')).toBe(true);
    expect(sameNet('192.0.2.10', '192.0.3.10')).toBe(false);
    expect(sameNet('192.0.2.10', '203.0.113.80')).toBe(false);
    expect(sameNet('192.0.2.10', '192.0.3.10', 23)).toBe(true);
  });
});

describe('説明の文', () => {
  const says = [
    ...new Set(
      pairs.flatMap(([s, a, b]) => {
        const w = scene(s);
        return [w.send(a, b), w.send(a, b)].flatMap((p) => p.steps.map((x) => x.say));
      }),
    ),
  ];

  it('英数字と和文の間に空白を 1 つ入れ、文の初めと余分な所には入れない', () => {
    for (const s of says) {
      expect(s).not.toMatch(/[A-Za-z0-9][ぁ-んァ-ヶ一-龠]|[ぁ-んァ-ヶ一-龠][A-Za-z0-9]/);
      expect(s).not.toMatch(/ {2}|^ |。 |[ぁ-んァ-ヶ一-龠] [ぁ-んァ-ヶ一-龠]/);
    }
    expect(says).toContain('192.0.2.40 は NAS のアドレスです。ほかの機器は応答しません。');
    expect(says).toContain('データが Web サーバに届きました。');
    expect(says).toContain('NAS は同じネットワーク内にあります。NAS の MAC アドレスを調べます。');
  });

  it('句読点の隣には空白を入れない', () => {
    expect(jp`${'NAS'}、${'Web サーバ'}。${'NAS'}`).toBe('NAS、Web サーバ。NAS');
  });
});

describe('図の横の表示', () => {
  const w = scene('normal'),
    p = w.send('pc', 'web'),
    /** 項目の名前の並び */
    names = (k: string | undefined, all: boolean): string[] =>
      [...frameRows(k ? frame(p, k) : undefined, w, all).matchAll(/<dt>(.*?)<\/dt>/g)].map((m) => m[1]);

  it('主な項目は 2 つで、リプライは答えになる送信元を出す', () => {
    expect(names('req', false)).toEqual(['宛先 MAC', '調べる IP']);
    expect(names('rep', false)).toEqual(['送信元 IP', '送信元 MAC']);
    expect(names('data', false)).toEqual(['宛先 MAC', '宛先 IP']);
    expect(names(undefined, true)).toHaveLength(2);
  });

  it('すべての項目は ARP で 7 つ、データで 5 つ', () => {
    expect([names('req', true).length, names('rep', true).length, names('data', true).length]).toEqual([7, 7, 5]);
  });

  it('MAC アドレスに機器の名前を添え、ルータより先では中継先と書く', () => {
    expect(frameRows(frame(p, 'req'), w, false)).toContain(`${BCAST}<small>全員</small>`);
    expect(frameRows(frame(p, 'data'), w, false)).toContain(`${HOSTS.rt.mac}<small>ルータ</small>`);
    expect(frameRows(frame(p, 'fwd'), w, true)).toMatch(/次の中継先のアドレス.*ルータのインターネット側のアドレス/);
  });

  it('交換前のプリンタの MAC アドレスには名前を添えない', () => {
    const v = scene('swap');
    expect(frameRows(frame(v.send('pc', 'pr'), 'data'), v, false)).toContain(`${HOSTS.pr.mac}</dd>`);
  });

  it('ARP テーブルは残り時間を切り上げ、今の行だけに色を付ける', () => {
    const h = arpTable(w.live('pc'), 30.5, HOSTS.rt.ip);
    expect(h).toContain('30 秒');
    expect(h).toContain('--p:49.2%');
    expect(h.match(/arq-on/g)).toHaveLength(1);
    expect(arpTable(w.live('pc'), TTL)).toContain('まだ登録がありません。');
  });

  it('スイッチのテーブルはポート番号と機器の名前を出す', () => {
    expect(swTable(w.sw)).toContain('5（ルータ）');
    expect(swTable(new Map())).toContain('まだ登録がありません。');
  });
});

describe('図', () => {
  const count = (s: string, k: RegExp): number => s.match(k)?.length ?? 0,
    envelopes = (s: string): number => count(s, /<ellipse/g);

  it('問い合わせはスイッチまで 1 通で、そこから 4 通に分かれる', () => {
    const p = scene('normal').send('pc', 'pr');
    for (const L of [WIDE, NARROW]) {
      expect(envelopes(moving(L, p, 1, 0.5))).toBe(1);
      expect(envelopes(moving(L, p, 1, 2))).toBe(4);
      /* 分かれた後も、問い合わせの文字は 1 つだけ */
      expect(count(moving(L, p, 1, 2), /192\.0\.2\.20 は？/g)).toBe(1);
      expect(envelopes(moving(L, p, 3, 2))).toBe(1);
    }
    expect(moving(WIDE, undefined, 0, 0)).toBe('');
  });

  it('封筒のラベルは、どの送信でも図の端からはみ出さない', () => {
    const LABEL = /translate\((\S+) \S+\)"><ellipse.*?translate\((\S+) 0\)"><rect x="(\S+)"/g;
    let n = 0;
    for (const L of [WIDE, NARROW])
      for (const [s, a, b] of pairs) {
        const p = scene(s).send(a, b);
        p.steps.forEach((x, k) => {
          for (const t of [0, 0.2, 0.4, 0.6, 0.8, 1])
            for (const [, at, shift, left] of moving(L, p, k, x.dur * t).matchAll(LABEL)) {
              const c = Number(at) + Number(shift);
              expect(c + Number(left)).toBeGreaterThanOrEqual(3);
              expect(c - Number(left)).toBeLessThanOrEqual(L.W - 3);
              n++;
            }
        });
      }
    expect(n).toBeGreaterThan(500);
  });

  it('機器は 6 台で、ルータだけは送信先に選べない', () => {
    for (const L of [WIDE, NARROW]) {
      const s = houseSvg(L, '#x');
      expect(count(s, /class="arq-d"/g)).toBe(6);
      expect(count(s, /role="button"/g)).toBe(5);
      expect(s).toContain('aria-label="NAS に送信"');
      expect(s).not.toMatch(/NaN|undefined/);
    }
  });
});

describe('しくみ', () => {
  it('6 段で、どれも図と 1 文の説明がある', () => {
    expect(STEPS).toHaveLength(6);
    for (const s of STEPS) {
      expect(s.fig).toMatch(/^<svg viewBox="0 0 160 86" role="img" aria-label="[^"]+">/);
      expect(s.fig).not.toMatch(/NaN|undefined/);
      expect(String(s.p).match(/。/g)).toHaveLength(1);
      expect(String(s.p).match(/、/g)?.length ?? 0).toBeLessThanOrEqual(1);
    }
  });
});
