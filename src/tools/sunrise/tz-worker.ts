/** 時間帯の読み直し用の Worker（tz.ts が、データの import() に失敗したときだけ作る。lib/ui/worker-ask.ts） */
import { serveWorker } from '@lib/ui/worker-ask';

type Lookup = (lat: number, lon: number) => string;

serveWorker<[number, number], string>(async ([lat, lon]) => {
  const m = await import('@photostructure/tz-lookup');
  return ((m.default ?? m) as Lookup)(lat, lon);
});
