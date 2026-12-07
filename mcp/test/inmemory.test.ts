import { describe, expect, it } from 'vitest';
import { SERVER_INSTRUCTIONS } from '../src/instructions.js';
import { finding, review, FakePort } from './helpers/fake-port.js';
import { connectInMemory } from './helpers/connect.js';

const textOf = (r: { content?: unknown }) => ((r.content as { text?: string }[]) ?? []).map((c) => c.text).join('\n');

describe('SDK client <-> createServer (in-memory)', () => {
  it('the handshake delivers the server instructions (A8: initialize, legacy era)', async () => {
    const { client } = await connectInMemory();
    expect(client.getInstructions()).toBe(SERVER_INSTRUCTIONS);
    expect(client.getNegotiatedProtocolVersion()).toBe('2025-11-25');
  });

  it('callTool list_agents succeeds', async () => {
    const { client } = await connectInMemory();
    const r = await client.callTool({ name: 'list_agents', arguments: {} });
    expect(r.isError).toBeFalsy();
    expect(textOf(r)).toContain('General Reviewer');
  });

  it('a wrong argument type comes back as an isError result (not a protocol error), naming the field', async () => {
    const { client } = await connectInMemory();
    const r = await client.callTool({ name: 'get_findings', arguments: { repo: 'acme/payments-api', pr: 'not-a-number' } });
    expect(r.isError).toBe(true);
    expect(textOf(r)).toMatch(/Input validation error.*pr/);
  });

  it('an unknown tool is rejected (protocol error or isError)', async () => {
    const { client } = await connectInMemory();
    const r = await client.callTool({ name: 'nope', arguments: {} }).then((x) => x, (e: Error) => e);
    expect(r instanceof Error ? r.message : textOf(r as { content?: unknown })).toMatch(/nope/);
  });

  it('get_findings returns validated structuredContent through the real SDK', async () => {
    const port = new FakePort();
    port.reviews = [review({ findings: [finding({ severity: 'CRITICAL' })] })];
    const { client } = await connectInMemory(port);
    const r = await client.callTool({ name: 'get_findings', arguments: { repo: 'acme/payments-api', pr: 482 } });
    expect(r.isError).toBeFalsy();
    expect(r.structuredContent).toMatchObject({ repo: 'acme/payments-api', pr: 482, reviews: [{ verdict: 'request_changes' }] });
  });

  it('run_agent_on_pr streams progress when the client asks for it, and returns the review', async () => {
    const { client } = await connectInMemory();
    const progress: { progress: number; message?: string }[] = [];
    const r = await client.callTool(
      { name: 'run_agent_on_pr', arguments: { repo: 'acme/payments-api', pr: 482, agent: 'General Reviewer' } },
      { onprogress: (p) => progress.push(p) },
    );
    expect(r.isError).toBeFalsy();
    expect(r.structuredContent).toMatchObject({ run_id: 'run-1', score: 41 });
    expect(progress.length).toBe(2);
    expect(progress[1]!.progress).toBeGreaterThan(progress[0]!.progress);
  });

  it('get_blast_radius returns structuredContent.downstream through the SDK', async () => {
    const { client, port } = await connectInMemory();
    const r = await client.callTool({ name: 'get_blast_radius', arguments: { repo: 'acme/payments-api', pr: 482 } });
    expect(r.isError).toBeFalsy();
    const sc = r.structuredContent as { downstream: { symbol: string }[]; stats: { callers: number } };
    expect(sc.downstream.map((d) => d.symbol)).toEqual(['rateLimit', 'bucketKey']);
    expect(sc.stats.callers).toBe(3);
    expect(port.calls).toContain('getBlast:pr-482');
  });
});
