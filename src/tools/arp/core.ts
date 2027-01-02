/** ARP の計算: 機器・フレーム・ARP テーブル・スイッチの MAC アドレステーブル。画面には触らない。値の出典は SOURCES.md にある */
export type Id = 'pc' | 'pr' | 'tv' | 'nas' | 'rt' | 'web';
export interface Host {
  name: string;
  ip: string;
  mac: string;
}
/** 説明用に予約された MAC アドレス（RFC 9542） */
const mac = (v: string): string => `00-00-5E-00-53-${v}`;
/** IP アドレスも説明用に予約された範囲（RFC 5737）から選んだ。Web サーバの MAC アドレスは家の中に届かないので表示しない */
export const HOSTS: Readonly<Record<Id, Host>> = {
  pc: { name: 'パソコン', ip: '192.0.2.10', mac: mac('A4') },
  pr: { name: 'プリンタ', ip: '192.0.2.20', mac: mac('3C') },
  tv: { name: 'テレビ', ip: '192.0.2.30', mac: mac('E1') },
  nas: { name: 'NAS', ip: '192.0.2.40', mac: mac('58') },
  rt: { name: 'ルータ', ip: '192.0.2.1', mac: mac('07') },
  web: { name: 'Web サーバ', ip: '203.0.113.80', mac: '' },
};
/** 家の中の機器。並びはスイッチのポート番号の順 */
export const LAN: readonly Id[] = ['pc', 'pr', 'tv', 'nas', 'rt'];
/** 送信元と送信先に選べる機器 */
export const SOURCES = ['pc', 'tv', 'nas'] as const satisfies readonly Id[];
export const TARGETS = ['pc', 'pr', 'tv', 'nas', 'web'] as const satisfies readonly Id[];
/** ネットワークの範囲を決める上位のビット数 */
export const MASK = 24;
export const BCAST = 'FF-FF-FF-FF-FF-FF';
/** 調べる前のターゲット MAC */
export const ZERO = '00-00-00-00-00-00';
/** 交換した後のプリンタの MAC アドレス */
export const NEW_PR = mac('D6');
/** ARP テーブルの有効期間 [s] */
export const TTL = 60;
/** 応答がないときに問い合わせる回数 */
export const TRIES = 3;
/** 「プリンタを交換」で、交換前のプリンタの MAC アドレスを登録してから経った時間 [s] */
const SWAP_AGE = 15;

/** 差し込んだ語の前後で、半角の英数字と和文が隣り合うときに空白を入れる */
export function jp(parts: TemplateStringsArray, ...vals: readonly (string | number)[]): string {
  const half = /[A-Za-z0-9]/,
    wide = /[ぁ-んァ-ヶー一-龠]/;
  let s = parts[0];
  const add = (t: string): void => {
    const a = s.slice(-1),
      b = t.slice(0, 1);
    s += ((half.test(a) && wide.test(b)) || (wide.test(a) && half.test(b)) ? ' ' : '') + t;
  };
  vals.forEach((v, i) => {
    add(String(v));
    add(parts[i + 1]);
  });
  return s;
}

const num = (ip: string): number => ip.split('.').reduce((a, v) => a * 256 + Number(v), 0);
/** 上位 bits ビットが一致すれば、同じネットワークにある */
export const sameNet = (a: string, b: string, bits = MASK): boolean => {
  const k = 2 ** (32 - bits);
  return Math.floor(num(a) / k) === Math.floor(num(b) / k);
};

export type Tone = 'req' | 'rep' | 'data';
/** イーサネットのフレーム。空の MAC アドレスは、ルータより先のアドレスを示す */
export interface Frame {
  tone: Tone;
  /** 宛先 MAC と送信元 MAC */
  dst: string;
  src: string;
  /** 送信元 IP と、宛先 IP。ARP では調べる IP（リクエスト）とターゲット IP（リプライ） */
  spa: string;
  tpa: string;
  /** ターゲット MAC。ARP だけが使う */
  tha?: string;
}

export type Scene = 'normal' | 'off' | 'swap' | 'gate';
export const SCENES: readonly { v: Scene; name: string; note: string }[] = [
  { v: 'normal', name: '通常', note: 'すべての機器の電源がオン' },
  { v: 'off', name: 'プリンタの電源がオフ', note: 'プリンタへの ARP リクエストに応答がない' },
  { v: 'swap', name: 'プリンタを交換', note: 'MAC アドレスだけが変わった' },
  { v: 'gate', name: 'ルータの電源がオフ', note: '家の外へ転送する機器がない' },
];

/** ARP テーブルの 1 件。exp は有効期間が終わる時刻 [s] */
export interface Rec {
  mac: string;
  exp: number;
}
/** IP アドレスから引く ARP テーブル */
export type Table = ReadonlyMap<string, Rec>;
/** MAC アドレスから、つながるポートの機器を引くテーブル */
export type Ports = ReadonlyMap<string, Id>;
/** 機器の上のマーク。ok は ✓、none は −、no は × */
export type Mark = 'ok' | 'none' | 'no';
export type Kind = 'look' | 'req' | 'judge' | 'rep' | 'save' | 'data' | 'fwd' | 'done' | 'wait' | 'drop' | 'fail';
/** 送信の 1 段 */
export interface Step {
  k: Kind;
  /** 長さ [s] */
  dur: number;
  say: string;
  frame?: Frame;
  /** フレームが動く段だけにある。from から to のすべてへ進む */
  from?: Id;
  to?: readonly Id[];
  marks?: Partial<Record<Id, Mark>>;
  /** この段が終わったときの、送信元の ARP テーブルとスイッチのテーブル */
  arp: Table;
  sw: Ports;
  /** この段で使った、または保存した ARP テーブルの行 */
  fresh?: string;
}
export interface Plan {
  from: Id;
  to: Id;
  /** MAC アドレスを調べる相手。家の外へ送るときはルータ */
  hop: Id;
  steps: readonly Step[];
  ok: boolean;
  /** 問い合わせた回数 */
  asked: number;
}

const marks = (ids: readonly Id[], m: (i: Id) => Mark): Partial<Record<Id, Mark>> =>
  Object.fromEntries(ids.map((i) => [i, m(i)]));

export class World {
  /** 時刻 [s] */
  now = 0;
  scene: Scene = 'normal';
  readonly arp: Readonly<Record<Id, Map<string, Rec>>> = {
    pc: new Map(),
    pr: new Map(),
    tv: new Map(),
    nas: new Map(),
    rt: new Map(),
    web: new Map(),
  };
  readonly sw = new Map<string, Id>();

  macOf(id: Id): string {
    return id === 'pr' && this.scene === 'swap' ? NEW_PR : HOSTS[id].mac;
  }
  /** 電源が入っているか */
  on(id: Id): boolean {
    return !((id === 'pr' && this.scene === 'off') || (id === 'rt' && this.scene === 'gate'));
  }
  /** 有効期間が過ぎた行を削除した ARP テーブル */
  live(id: Id): Map<string, Rec> {
    for (const [k, r] of this.arp[id]) if (r.exp <= this.now) this.arp[id].delete(k);
    return this.arp[id];
  }
  /** すべての機器の ARP テーブルを空にする */
  clear(): void {
    for (const i of LAN) this.arp[i].clear();
  }
  setScene(s: Scene): void {
    this.scene = s;
    this.clear();
    this.sw.clear();
    if (s === 'swap') {
      this.arp.pc.set(HOSTS.pr.ip, { mac: HOSTS.pr.mac, exp: this.now + TTL - SWAP_AGE });
      this.sw.set(HOSTS.pc.mac, 'pc');
    }
  }
  private learn(at: Id, ip: string, m: string): void {
    this.arp[at].set(ip, { mac: m, exp: this.now + TTL });
  }

  /** from から to へデータを 1 つ送る。テーブルは最後の状態まで進め、途中の状態は段ごとに複製して残す */
  send(from: Id, to: Id): Plan {
    const me = HOSTS[from],
      you = HOSTS[to],
      inside = sameNet(me.ip, you.ip),
      hop: Id = inside ? to : 'rt',
      h = HOSTS[hop],
      others = LAN.filter((i) => i !== from && this.on(i)),
      steps: Step[] = [],
      add = (k: Kind, dur: number, say: string, more: Partial<Step> = {}): void => {
        steps.push({ k, dur, say, ...more, arp: new Map(this.arp[from]), sw: new Map(this.sw) });
      },
      end = (ok: boolean, asked: number): Plan => ({ from, to, hop, steps, ok, asked });

    let rec = this.live(from).get(h.ip),
      asked = 0;
    add(
      'look',
      2.2,
      (inside
        ? jp`${you.name}は同じネットワーク内にあります。`
        : jp`${you.name}は別のネットワークにあるので、ルータに渡します。`) +
        (rec ? jp`${h.name}の MAC アドレスは ARP テーブルにあります。` : jp`${h.name}の MAC アドレスを調べます。`),
      { fresh: rec && h.ip },
    );
    while (!rec && asked < TRIES) {
      const again = asked++ > 0,
        q: Frame = { tone: 'req', dst: BCAST, src: this.macOf(from), spa: me.ip, tpa: h.ip, tha: ZERO };
      this.sw.set(q.src, from);
      add(
        'req',
        again ? 1.5 : 2.4,
        again
          ? `もう一度問い合わせます（${asked} 回目）。`
          : `ブロードキャスト（全員宛て）で ${h.ip} の MAC アドレスを問い合わせます。`,
        { frame: q, from, to: others },
      );
      if (!this.on(hop)) {
        add('wait', again ? 1 : 1.8, '応答する機器がありません。1 秒待ちます。', {
          frame: q,
          marks: marks(others, () => 'none'),
        });
        continue;
      }
      /* 調べられた機器は、応答する前に送信元を保存する。ほかの機器は、登録のある行だけを更新する（RFC 826） */
      this.learn(hop, me.ip, q.src);
      for (const i of others) if (i !== hop && this.live(i).has(me.ip)) this.learn(i, me.ip, q.src);
      add('judge', 2.2, jp`${h.ip} は${h.name}のアドレスです。ほかの機器は応答しません。`, {
        frame: q,
        marks: marks(others, (i) => (i === hop ? 'ok' : 'none')),
      });
      const r: Frame = { tone: 'rep', dst: q.src, src: this.macOf(hop), spa: h.ip, tpa: me.ip, tha: q.src };
      this.sw.set(r.src, hop);
      add('rep', 2.2, jp`${h.name}が自分の MAC アドレスを${me.name}だけに返します。`, {
        frame: r,
        from: hop,
        to: [from],
      });
      this.learn(from, h.ip, r.src);
      rec = this.arp[from].get(h.ip);
      add('save', 1.8, jp`${h.name}の MAC アドレスを ARP テーブルに保存します。`, { frame: r, fresh: h.ip });
    }
    if (!rec) {
      add('fail', 0.4, `${TRIES} 回問い合わせても応答がないため、データの送信を中止しました。`);
      return end(false, asked);
    }

    const d: Frame = { tone: 'data', dst: rec.mac, src: this.macOf(from), spa: me.ip, tpa: you.ip },
      hit = others.find((i) => this.macOf(i) === d.dst);
    this.sw.set(d.src, from);
    /* ARP テーブルにある機器は一度はフレームを送っているので、スイッチのテーブルにも必ずある */
    if (!hit) {
      /* 宛先がスイッチのテーブルにないので、送信元を除く全ポートに送られる */
      add('data', 2.2, 'ARP テーブルにある MAC アドレス宛てにデータを送信します。', { frame: d, from, to: others });
      add(
        'drop',
        2.4,
        'この MAC アドレスは交換前のプリンタのものです。スイッチが全ポートに送信しても、受け取る機器はありません。',
        { frame: d, marks: marks(others, () => 'no') },
      );
      add('fail', 0.4, '有効期間が過ぎて ARP テーブルから削除されると、次の送信で MAC アドレスを調べ直します。');
      return end(false, asked);
    }
    add(
      'data',
      2.2,
      asked
        ? jp`${h.name}の MAC アドレス宛てにデータを送信します。`
        : 'ARP リクエストを送らずに、すぐデータを送信します。',
      { frame: d, from, to: [hit] },
    );
    if (!inside)
      add(
        'fwd',
        2.4,
        'ルータが外のネットワークへ転送します。宛先 IP は変わらず、宛先 MAC は次の機器のものに変わります。',
        { frame: { ...d, src: '', dst: '' }, from: 'rt', to: ['web'] },
      );
    add('done', 0.4, jp`データが${you.name}に届きました。`, { frame: inside ? d : undefined, marks: { [to]: 'ok' } });
    return end(true, asked);
  }
}
