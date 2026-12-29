import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { launchHeadless, parseActivePort } from '../../scripts/headless';
import { launchBrowser } from '../../scripts/page-driver';

const ID = '01234567-89ab-cdef-0123-456789abcdef';

describe('DevToolsActivePort を読む', () => {
  it('ポートと接続先を取り出す', () => {
    expect(parseActivePort(`9321\n/devtools/browser/${ID}`)).toEqual({ port: 9321, path: `/devtools/browser/${ID}` });
  });
  it('書いている途中のものは読まない', () => {
    expect(parseActivePort('')).toBeNull();
    expect(parseActivePort('9321')).toBeNull();
    expect(parseActivePort('9321\n')).toBeNull();
    expect(parseActivePort('9321\n/devtools/browser/01234567-89ab')).toBeNull();
  });
});

/* 偽のブラウザは shebang の付いたスクリプトなので、Windows では動かせない */
describe.skipIf(process.platform === 'win32')('起動と終了', () => {
  let dir: string, log: string;
  beforeEach(() => {
    dir = realpathSync(mkdtempSync(join(tmpdir(), 'headless-test-')));
    log = join(dir, 'log');
    writeFileSync(log, '');
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    rmSync(dir, { recursive: true, force: true });
  });

  /** 偽のブラウザ。起動するたびに log へプロファイルと PID を書く。body では n（何回目の起動か）・prof・open（ポートを書く）が使える */
  const fake = (body: string): string => {
    const bin = join(dir, 'browser.cjs');
    writeFileSync(
      bin,
      `#!${process.execPath}
const fs = require('node:fs'), http = require('node:http'), crypto = require('node:crypto');
const prof = process.argv.find((a) => a.startsWith('--user-data-dir=')).slice(16);
fs.appendFileSync(${JSON.stringify(log)}, prof + ' ' + process.pid + '\\n');
const n = fs.readFileSync(${JSON.stringify(log)}, 'utf8').trim().split('\\n').length;
const open = (port) => fs.writeFileSync(prof + '/DevToolsActivePort', port + '\\n/devtools/browser/${ID}');
/** WebSocket の握手だけをするサーバ */
const serve = (accept) => {
  const sv = http.createServer().listen(0, '127.0.0.1', () => open(sv.address().port));
  sv.on('upgrade', (q, s) => {
    if (!accept) return s.destroy();
    const key = crypto.createHash('sha1').update(q.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    s.write('HTTP/1.1 101 Switching Protocols\\r\\nUpgrade: websocket\\r\\nConnection: Upgrade\\r\\nSec-WebSocket-Accept: ' + key + '\\r\\n\\r\\n');
  });
};
setInterval(() => {}, 1000);
${body}
`,
    );
    chmodSync(bin, 0o755);
    return bin;
  };
  const launches = () =>
    readFileSync(log, 'utf8')
      .trim()
      .split('\n')
      .map((l) => l.split(' ') as [string, string])
      .map(([prof, pid]) => ({ prof, pid: Number(pid) }));
  const alive = (pid: number) => {
    try {
      process.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  };
  /** 起動したものがどれも止まり、プロファイルも消えている */
  const allGone = async () => {
    await vi.waitFor(() => expect(launches().filter((l) => alive(l.pid))).toEqual([]));
    expect(launches().filter((l) => existsSync(l.prof))).toEqual([]);
  };

  it('ブラウザが選んだポートと接続先を返し、stop で止めてプロファイルを消す', async () => {
    const b = launchHeadless('test', [], fake('open(45678);'));
    expect(await b.endpoint()).toBe(`ws://127.0.0.1:45678/devtools/browser/${ID}`);
    expect(b.port).toBe(45678);
    await b.stop();
    await b.stop();
    b.close();
    await allGone();
  });

  it('port は、ブラウザがポートを書くまで待つ', async () => {
    const b = launchHeadless('test', [], fake('setTimeout(() => open(45678), 300);'));
    expect(b.port).toBe(45678);
    b.close();
    await allGone();
  });

  it('何度起動しても、プロセスの終わりに仕掛ける処理は増えない', async () => {
    const count = () => (['exit', 'SIGINT', 'SIGTERM', 'SIGHUP'] as const).map((e) => process.listenerCount(e));
    const bin = fake('open(45678);');
    await launchHeadless('test', [], bin).stop();
    const before = count();
    for (let i = 0; i < 3; i++) await launchHeadless('test', [], bin).stop();
    expect(count()).toEqual(before);
  });

  it('プロファイルを消せなかったら、次に止めるときにもう一度消す', async () => {
    const b = launchHeadless(
      'test',
      [],
      fake("fs.mkdirSync(prof + '/busy'); fs.writeFileSync(prof + '/busy/f', ''); open(45678);"),
    );
    await b.endpoint();
    const [{ prof }] = launches() as [{ prof: string }];
    chmodSync(join(prof, 'busy'), 0o500);
    await b.stop();
    expect(existsSync(prof)).toBe(true);
    chmodSync(join(prof, 'busy'), 0o700);
    b.close();
    await allGone();
  });

  it('起動の途中で終わったら、新しいプロファイルで 1 回だけやり直し、だめなら何も残さない', async () => {
    await expect(launchBrowser('test', fake('process.exit(3);'))).rejects.toThrow('起動の途中で終わりました（3）');
    expect(new Set(launches().map((l) => l.prof)).size).toBe(2);
    await allGone();
  });

  it('CDP の接続を断られても、ブラウザを残さない', async () => {
    await expect(launchBrowser('test', fake('serve(false);'))).rejects.toThrow('つながりません');
    expect(launches()).toHaveLength(2);
    await allGone();
  });

  it('1 回目の起動に失敗しても、2 回目でつながれば使える', async () => {
    const b = await launchBrowser('test', fake('n === 1 ? process.exit(1) : serve(true);'));
    expect(launches()).toHaveLength(2);
    expect(b.closed).toBe(false);
    await b.stop();
    await allGone();
  });

  it('つながった後に切れたら、やり直さずに命令を失敗にする', async () => {
    const b = await launchBrowser('test', fake('serve(true);'));
    const pending = b.send('Target.createBrowserContext');
    process.kill(launches()[0]?.pid as number, 'SIGKILL');
    await expect(pending).rejects.toThrow('接続が切れました');
    expect(b.closed).toBe(true);
    await expect(b.send('Target.getTargets')).rejects.toThrow('接続が切れました');
    expect(launches()).toHaveLength(1);
    await b.stop();
    await allGone();
  });

  it('実行ファイルを動かせなければ例外にする', async () => {
    const bin = join(dir, 'not-executable');
    writeFileSync(bin, '');
    const before = readdirSync(tmpdir()).filter((f) => f.startsWith('nanase-tools-noexec-'));
    await expect(launchBrowser('noexec', bin)).rejects.toThrow('EACCES');
    const b = launchHeadless('noexec', [], bin);
    expect(() => b.port).toThrow('起動できません');
    b.close();
    expect(readdirSync(tmpdir()).filter((f) => f.startsWith('nanase-tools-noexec-'))).toEqual(before);
  });
});
