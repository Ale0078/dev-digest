import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..');

/** Real process over stdio (no build needed: tsx), with the API pointed at a closed port. */
describe('stdio server process', () => {
  it('speaks JSON-RPC only on stdout, returns E1 when the API is down, and exits 0 on stdin close', async () => {
    const child = spawn(process.execPath, ['--import', 'tsx', 'src/index.ts'], {
      cwd: ROOT,
      env: { ...process.env, DEVDIGEST_API_URL: 'http://127.0.0.1:9' },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let out = '';
    let errOut = '';
    child.stdout.on('data', (b: Buffer) => (out += b.toString()));
    child.stderr.on('data', (b: Buffer) => (errOut += b.toString()));
    const exited = new Promise<number | null>((res) => child.on('exit', (code) => res(code)));

    const send = (m: object) => child.stdin.write(`${JSON.stringify(m)}\n`);
    const lines = () => out.split('\n').filter(Boolean).map((l) => JSON.parse(l) as { id?: number; result?: any; error?: unknown; jsonrpc: string });
    const waitFor = async (id: number) => {
      for (let i = 0; i < 100; i += 1) {
        const hit = lines().find((m) => m.id === id);
        if (hit) return hit;
        await new Promise((r) => setTimeout(r, 100));
      }
      throw new Error(`no response for id ${id}. stdout=${out} stderr=${errOut}`);
    };

    send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'raw', version: '0' } } });
    const init = await waitFor(1);
    expect(init.result.protocolVersion).toBe('2025-11-25');
    expect(init.result.serverInfo.name).toBe('devdigest_mcp');
    expect(typeof init.result.instructions).toBe('string');
    send({ jsonrpc: '2.0', method: 'notifications/initialized' });

    send({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'list_agents', arguments: {} } });
    const call = await waitFor(2);
    expect(call.result.isError).toBe(true);
    expect(call.result.content[0].text).toBe(
      'DevDigest API is not reachable at http://127.0.0.1:9. Start it with ./scripts/dev.sh (or set DEVDIGEST_API_URL), then retry.',
    );

    // every stdout line is a JSON-RPC 2.0 message (lines() already JSON.parses them)
    for (const m of lines()) expect(m.jsonrpc).toBe('2.0');

    const t0 = Date.now();
    child.stdin.end();
    const code = await Promise.race([exited, new Promise<string>((r) => setTimeout(() => r('timeout'), 2000))]);
    expect(code).toBe(0);
    expect(Date.now() - t0).toBeLessThan(2000);
  }, 20_000);
});
