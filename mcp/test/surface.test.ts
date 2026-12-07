import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SERVER_INSTRUCTIONS } from '../src/instructions.js';
import { connectInMemory } from './helpers/connect.js';

const NAMES = ['list_agents', 'run_agent_on_pr', 'get_findings', 'get_conventions', 'get_blast_radius'];

function srcFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? srcFiles(join(dir, e.name)) : e.name.endsWith('.ts') ? [join(dir, e.name)] : [],
  );
}
const SRC = srcFiles(join(__dirname, '..', 'src'));
const read = (f: string) => readFileSync(f, 'utf8');

describe('tool surface (AC1-AC4)', () => {
  it('registers exactly the five tools, named without a prefix (C11)', async () => {
    const { client } = await connectInMemory();
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([...NAMES].sort());
  });

  it('annotations per C10', async () => {
    const { client } = await connectInMemory();
    const by = Object.fromEntries((await client.listTools()).tools.map((t) => [t.name, t]));
    for (const n of ['list_agents', 'get_findings', 'get_conventions', 'get_blast_radius']) {
      expect(by[n]?.annotations).toMatchObject({ readOnlyHint: true, idempotentHint: true, openWorldHint: false });
    }
    expect(by.run_agent_on_pr?.annotations).toMatchObject({
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true,
    });
  });

  it('descriptions are <= 400 chars and <= 3 sentences; every tool has a title', async () => {
    const { client } = await connectInMemory();
    for (const t of (await client.listTools()).tools) {
      const d = t.description ?? '';
      expect(d.length, t.name).toBeGreaterThan(0);
      expect(d.length, t.name).toBeLessThanOrEqual(400);
      expect((d.match(/[.!?](?=\s|$)/g) ?? []).length, t.name).toBeLessThanOrEqual(3);
      expect(t.title, t.name).toBeTruthy();
    }
  });

  it('instructions <= 500 chars, key info first', () => {
    expect(SERVER_INSTRUCTIONS.length).toBeLessThanOrEqual(500);
    expect(SERVER_INSTRUCTIONS.startsWith('DevDigest:')).toBe(true);
  });

  it('no anthropic/alwaysLoad anywhere (tools stay deferred)', async () => {
    const { client } = await connectInMemory();
    for (const t of (await client.listTools()).tools) expect(t._meta ?? {}).not.toHaveProperty('anthropic/alwaysLoad');
    expect(SRC.some((f) => read(f).includes('alwaysLoad'))).toBe(false);
  });

  it('outputSchema only on get_blast_radius, get_findings and run_agent_on_pr (C14, updated for blast)', async () => {
    const { client } = await connectInMemory();
    const withOut = (await client.listTools()).tools.filter((t) => t.outputSchema).map((t) => t.name).sort();
    expect(withOut).toEqual(['get_blast_radius', 'get_findings', 'run_agent_on_pr']);
  });

  it('server name is devdigest_mcp (D6)', async () => {
    const { client } = await connectInMemory();
    expect(client.getServerVersion()?.name).toBe('devdigest_mcp');
  });
});

describe('source hygiene', () => {
  it('stdout is protocol-only: no console.log/info or process.stdout in src (C4)', () => {
    for (const f of SRC) expect(read(f), f).not.toMatch(/console\.(log|info)|process\.stdout/);
  });

  it('process.env is read only in index.ts and config.ts (C7)', () => {
    for (const f of SRC.filter((f) => !f.endsWith('src/index.ts') && !f.endsWith('src/config.ts'))) expect(read(f), f).not.toContain('process.env');
  });

  it('layers point inward (D7): tools/application/domain/ports never import adapters/; application/domain never import the SDK', () => {
    const inside = (dir: string) => SRC.filter((f) => f.includes(`/src/${dir}/`));
    for (const f of [...inside('tools'), ...inside('application'), ...inside('domain')]) {
      expect(read(f), f).not.toMatch(/from '[^']*adapters\//);
    }
    for (const f of [...inside('application'), ...inside('domain')]) {
      expect(read(f), f).not.toContain('@modelcontextprotocol');
    }
    expect(read(join(__dirname, '..', 'src', 'ports.ts'))).not.toMatch(/from '[^']*adapters\//);
  });

  it('imports no other package: no @devdigest/shared or ../server|client|reviewer-core', () => {
    for (const f of SRC) expect(read(f), f).not.toMatch(/@devdigest\/shared|\.\.\/(server|client|reviewer-core)/);
  });
});
