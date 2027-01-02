/** ARP のページ: 送信の段、2 つのテーブル、有効期間、もしもの場面、説明の文 */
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
