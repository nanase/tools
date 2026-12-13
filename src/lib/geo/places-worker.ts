/** 地名の一覧の読み直し用の Worker（site.ts の loadPlaces が、import() に失敗したときだけ作る。lib/ui/worker-ask.ts） */
import { serveWorker } from '../ui/worker-ask';
import type { Row } from './site';

serveWorker<null, Row[]>(async () => (await import('./places.json')).default as Row[]);
