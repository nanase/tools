/** 打ち上げの条件と例 */
import { linDef, type ParamDef } from '@lib/ui/param-def';
import { KINDS, type Kind, type Setup, STD } from './flight';

type Key = 'fuel' | 'dry' | 'burn' | 'elev' | 'wind' | 'temp';
const def = <T extends Key>(k: T, o: Omit<Parameters<typeof linDef>[0], 'k' | 'sym' | 'v'>): ParamDef & { k: T } => ({
  ...linDef({ ...o, k, sym: '', v: STD[k] }),
  k,
});
const pre = (...v: number[]): [number, string][] => v.map((q) => [q, String(q).replace('-', '−')]);
/** 推進薬の種類の名前 */
export const KIND: readonly (readonly [Kind, string])[] = [
  ['al', '固体'],
  ['low', '固体（低煙）'],
  ['hyb', 'ハイブリッド'],
  ['liq', '液体'],
];
export const FUEL = def('fuel', {
  nm: '推進薬',
  name: '推進薬の量',
  sub: '燃えた分だけ機体が軽くなります。',
  unit: 'kg',
  min: 10,
  max: 100,
  ph: '例 60',
  step: 5,
  big: 20,
  pre: pre(20, 40, 60, 80, 100),
});
export const DRY = def('dry', {
  nm: '機体の重さ',
  name: '機体の重さ',
  sub: '推進薬は含みません。機体の構造・エンジン・観測機器・パラシュートを合わせた重さです。',
  unit: 'kg',
  min: 40,
  max: 150,
  ph: '例 60',
  step: 5,
  big: 20,
  pre: pre(40, 60, 80, 100, 150),
});
export const BURN = def('burn', {
  nm: '燃焼時間',
  name: '燃焼時間',
  sub: '推進薬の量が同じなら短いほど推力が大きくなります。推進薬の種類を変えると、燃焼時間もその種類の標準の値に変わります。',
  unit: 's',
  min: 5,
  max: 45,
  ph: '例 25',
  step: 1,
  big: 5,
  pre: pre(5, 15, 25, 35, 45),
});
export const ELEV = def('elev', {
  nm: '発射角',
  name: '発射角',
  sub: '水平から測った発射台の角度です。90° が真上です。',
  unit: '°',
  min: 60,
  max: 90,
  ph: '例 85',
  step: 1,
  big: 5,
  pre: pre(60, 70, 80, 85, 90),
});
export const WIND = def('wind', {
  nm: '風',
  name: '地上の風',
  sub: 'プラスは追い風、マイナスは向かい風です。機首が風上を向くため、強い追い風では発射の向きと反対側へ飛びます。',
  unit: 'm/s',
  min: -12,
  max: 12,
  ph: '例 3',
  step: 1,
  big: 3,
  pre: pre(-10, -5, 0, 5, 10),
  sign: 'any',
});
export const TEMP = def('temp', {
  nm: '気温',
  name: '地上の気温',
  sub: '低いほど上空の気圧が下がり、空気抵抗が減って少し高くまで上がります。音速の前後で機体を包むベイパーコーンは出にくくなります。',
  unit: '°C',
  min: -10,
  max: 45,
  ph: '例 25',
  step: 1,
  big: 5,
  pre: pre(-10, 0, 15, 25, 40),
  sign: 'any',
});
export const VOL = linDef({
  k: 'vol',
  sym: '',
  nm: '音量',
  name: '音量',
  sub: '「音」をオンにしたときの音量です。',
  unit: 'dB',
  min: -40,
  max: 0,
  v: -15,
  ph: '例 -15',
  step: 1,
  big: 5,
  pre: [],
});
export const DEFS = [FUEL, DRY, BURN, ELEV, WIND, TEMP] as const;
export const EXAMPLES: readonly { name: string; set: Partial<Setup> }[] = [
  { name: '標準', set: {} },
  { name: '推進薬を半分に', set: { fuel: 30 } },
  { name: '推進薬を 100 kg に', set: { fuel: 100 } },
  { name: '重い機体', set: { dry: 110 } },
  { name: 'ハイブリッド', set: { kind: 'hyb', burn: KINDS.hyb.burn } },
  { name: '液体', set: { kind: 'liq', burn: KINDS.liq.burn } },
  { name: '燃焼時間を 5 秒に', set: { burn: 5 } },
  { name: '斜めに発射', set: { elev: 70 } },
  { name: '強い向かい風', set: { wind: -10 } },
  { name: '強い追い風', set: { wind: 10 } },
  { name: 'パラシュートなし', set: { chute: false } },
];
const num = (v: number) => String(v).replace('-', '−');
/** 同じ条件か */
export const same = (a: Setup, b: Setup): boolean => (Object.keys(a) as (keyof Setup)[]).every((k) => a[k] === b[k]);
/** 標準と違う条件だけを並べた名前 */
export function nameOf(s: Setup): string {
  const d: string[] = [];
  if (s.kind !== STD.kind) d.push(KIND.find((k) => k[0] === s.kind)?.[1] ?? '');
  if (s.fuel !== STD.fuel) d.push(`推進薬 ${s.fuel} kg`);
  if (s.dry !== STD.dry) d.push(`機体 ${s.dry} kg`);
  if (s.burn !== STD.burn) d.push(`燃焼 ${s.burn} 秒`);
  if (s.elev !== STD.elev) d.push(`発射角 ${s.elev}°`);
  if (s.wind !== STD.wind)
    d.push(s.wind === 0 ? '無風' : `${s.wind < 0 ? '向かい風' : '追い風'} ${num(Math.abs(s.wind))}\u00a0m/s`);
  if (s.temp !== STD.temp) d.push(`${num(s.temp)} ℃`);
  if (!s.chute) d.push('パラシュートなし');
  return d.join('・') || '標準';
}
