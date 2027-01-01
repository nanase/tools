/** 旧サイトに置く単独 HTML を、共通の URL から作る。 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { renderTransfer } from './lib/tools-transfer';

const template = readFileSync(new URL('./tools-transfer.template.html', import.meta.url), 'utf8');
const html = renderTransfer(template);
mkdirSync(new URL('../handoff/tools-transfer/', import.meta.url), { recursive: true });
writeFileSync(new URL('../handoff/tools-transfer/index.html', import.meta.url), html);
