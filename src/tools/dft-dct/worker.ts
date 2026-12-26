/** 計算（core.ts）を画面の外で動かす */
import { connect, take } from './core';
import type { Ask } from './msg';

connect((m, move) => self.postMessage(m, { transfer: move }));
self.onmessage = (e: MessageEvent<Ask>) => take(e.data);
