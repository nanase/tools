/** 月の地名の読み直し用の Worker（client.ts が、import() に失敗したときだけ作る。lib/ui/worker-ask.ts） */
import { serveWorker } from '@lib/ui/worker-ask';

serveWorker<null, unknown>(async () => (await import('./features.json')).default);
