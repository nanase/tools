/** 図の右下の説明。いちばん先に出たパケットで、時刻 t に何が起きているか */
import { backMsg, type Msg, NODES, type Probe, TARGET, type Tool } from './core';
import { FAST, type Show, spanAt } from './player';

export const nameOf = (tool: Tool, m: Msg): string =>
  m === 'req'
    ? tool === 'ping'
      ? 'エコー要求'
      : '調査用のパケット'
    : { exc: '時間超過', echo: 'エコー応答', port: 'ポート到達不能' }[m];

export interface Story {
  m: Msg;
  ttl: number;
  from: string;
  to: string;
  say: string;
  /** 送ってからの時間。届いた後は往復の時間、応答をあきらめた後は null [ms] */
  ms: number | null;
  arrived: boolean;
}

export function story(tool: Tool, s: Show, t: number): Story {
  const { p } = s,
    span = spanAt(s, t) ?? (t >= s.t1 ? undefined : s.spans[0]),
    hub = NODES[p.hub];
  /** 行き。送信元は PC、宛先はいつもサーバ */
  const go = (ttl: number, say: string) => ({ m: 'req' as Msg, ttl, from: NODES[0].addr, to: TARGET, say });
  /** 帰り。送信元は応答を作った機器、宛先は PC */
  const come = (m: Msg, ttl: number, say: string) => ({ m, ttl, from: hub.addr, to: NODES[0].addr, say });
  if (!span) {
    const last = p.steps[p.steps.length - 1];
    if (p.rtt !== null && p.m) return { ...come(p.m, p.back, doneSay(tool, p)), ms: p.rtt, arrived: true };
    const gaveUp = t >= s.tr,
      say = gaveUp ? GIVE_UP[tool] : lostSay(p),
      ttl = p.end === 'silent' ? 0 : last.ttl;
    return {
      ...(last.m === 'req' ? go(ttl, say) : come(last.m, ttl, say)),
      ms: gaveUp ? null : last.t1,
      arrived: false,
    };
  }
  const { step } = span,
    [a, b] = step ? [step.t0, step.t1] : p.wait,
    ms = a + ((b - a) * Math.max(0, t - span.t0)) / (span.t1 - span.t0);
  const now = (): Omit<Story, 'ms' | 'arrived'> => {
    if (step?.m === 'req') return go(step.ttl, sendSay(tool, s, p.steps.indexOf(step)));
    if (step)
      return come(
        step.m,
        step.ttl,
        step.m === 'exc' ? `${hub.name}からの時間超過メッセージが PC へ戻る` : 'サーバからの応答が PC へ戻る',
      );
    const m = backMsg(p) as Msg;
    if (m === 'exc')
      return go(
        0,
        `${hub.name}で TTL が 0 になり破棄。${b - a > 10 ? '中継を優先し、時間超過メッセージは後回し' : '時間超過メッセージを作って PC へ返す'}`,
      );
    /* 前半は着いた要求、後半は作った応答を見せる */
    if (t - span.t0 < (span.t1 - span.t0) / 2)
      return go(p.steps.filter((x) => x.m === 'req').at(-1)?.ttl ?? 0, 'サーバへ到着');
    return come(
      m,
      64,
      tool === 'ping' ? 'サーバがエコー応答を作成' : 'サーバのポートが閉じているので、ポート到達不能メッセージを作成',
    );
  };
  return { ...now(), ms, arrived: false };
}

/** 行きの説明。n は何番目の区間か。1 個目の ping だけルータごとに説明する。ほかは 1 区間が短いので、文を替えない */
function sendSay(tool: Tool, { p, k }: Show, n: number): string {
  if (tool === 'trace')
    return p.ttl0 === 1 ? 'TTL を 1 にして送信。1 台目のルータで 0 になる' : `TTL を ${p.ttl0} に増やして 3 個送信`;
  if (n > FAST) return '2 台のルータの間を行き来し、TTL が減り続ける';
  if (k) return `${k + 1} 個目を送信`;
  if (!n) return `TTL を ${p.ttl0} にして送信`;
  const { a, ttl } = p.steps[n];
  return `${NODES[a].name}が TTL を ${ttl + 1} から ${ttl} に減らして中継`;
}
/** 結果が届いた後の説明 */
function doneSay(tool: Tool, p: Probe): string {
  if (p.m === 'echo') return `残りの TTL は ${p.back}。帰りに ${64 - p.back} 台のルータを通った`;
  if (p.m === 'port') return 'サーバに届いたことが分かり、調査を終了';
  const who = NODES[p.at].name;
  return tool === 'ping'
    ? `${who}から時間超過メッセージが届いた。パケットはサーバに届いていない`
    : `${who}のアドレスが判明`;
}
const GIVE_UP: Record<Tool, string> = {
  ping: '1 秒待っても応答がないのでタイムアウト',
  trace: '5 秒待っても応答がないので * を表示',
};
const lostSay = (p: Probe): string =>
  p.end === 'silent'
    ? `${NODES[p.at].name}で破棄。時間超過メッセージは送られない`
    : p.end === 'lost'
      ? '海底ケーブルの混雑でパケットが失われた'
      : 'サーバからの応答がない';
