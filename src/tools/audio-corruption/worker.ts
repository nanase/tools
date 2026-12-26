/** 3 形式のファイル作りをメインスレッドの外で行う。MP3 の符号化に時間がかかり、画面が止まるため */
import { serveWorker } from '@lib/ui/worker-ask';
import { makeAll, type Srcs } from './model';

serveWorker<Float32Array, Srcs>(async (x) => makeAll(x));
