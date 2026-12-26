/** 解説。段を送ると、文に合わせて図の条件を変える */

/** 解説の実演で動かすもの */
export interface Demo {
  /** 送り方を選び、変圧器と変換器を付ける */
  show(mode: 'ac' | 'both'): void;
  example(v: 'std' | 'many' | 'far' | 'max'): void;
  /** 送る電圧をすぐに変える */
  volt(v: number): void;
  /** 送る電圧を、wait 秒待ってから sec 秒かけて変える */
  glide(v: number, sec?: number, wait?: number): void;
}
export interface Say {
  /** 文。太字だけを HTML で書く */
  t: string;
  demo(d: Demo): void;
}
export const TALK: readonly Say[] = [
  {
    t: '家で使う電力が同じなら、送る電圧を上げるほど、家へ送る電流は少なくて済みます。1 km ほどの電線では、必要な電力が届いていれば、電圧を<b> 2 倍</b>にすると損失は<b> 4 分の 1 以下</b>に減ります。',
    demo(d) {
      d.show('ac');
      d.example('std');
      d.volt(200);
      d.glide(400, 2.4, 1.2);
    },
  },
  {
    t: '電圧が低いまま多くの電力を使うと、途中の電線で<b>電圧が下がりすぎて</b>、必要な電力が家に届きません。',
    demo(d) {
      d.show('ac');
      d.example('many');
      d.glide(100);
    },
  },
  {
    t: '1 km ほどの短い電線なら、<b>交流と直流の損失はほとんど同じ</b>です。交流は変圧器で、直流は変換器で電圧を変えます。',
    demo(d) {
      d.show('both');
      d.example('std');
      d.glide(400);
    },
  },
  {
    t: '電線が長い交流では、電線そのものに電気が出入りします。この<b>充電電流</b>は電圧が高いほど多く、電線を熱くします。100 km では約 4,400 V で損失が最小になり、それより上げるとかえって増えます。',
    demo(d) {
      d.show('both');
      d.example('far');
      d.volt(1600);
      d.glide(4400, 2, 0.9);
      d.glide(6600, 2, 4.4);
    },
  },
  {
    t: '直流では充電電流がほとんど流れず、1,000 km でも電圧を上げれば損失が減ります。長い海底ケーブルなどで<b>直流が選ばれる</b>理由の 1 つです。',
    demo(d) {
      d.show('both');
      d.example('max');
      d.volt(3300);
      d.glide(6600, 2.4, 0.9);
    },
  },
  {
    t: 'ここでは家 1 軒の電力だけを送るため、充電電流の割合が実際よりずっと大きくなります。実際の送電線は多くの家の電力をまとめて送り、途中の設備で<b>充電電流を打ち消す</b>ので、長い送電にも交流が広く使われています。',
    demo() {},
  },
  {
    t: '実際の大型の風車は数百 V で発電し、変圧器で数万 V に上げて送ります。変電所で 6,600 V まで下げ、家の近くの電柱の変圧器で 100 V や 200 V にします。',
    demo(d) {
      d.show('ac');
      d.example('std');
      d.glide(6600, 2.4);
    },
  },
];
/** 高さを取っておくための、いちばん長い文 */
export const LONGEST = TALK.map(({ t }) => t.replace(/<\/?b>/g, '')).reduce((a, b) => (b.length > a.length ? b : a));
