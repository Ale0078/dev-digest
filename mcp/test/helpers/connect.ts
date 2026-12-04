import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { loadConfig } from '../../src/config.js';
import { createServer } from '../../src/server.js';
import { FakePort } from './fake-port.js';

/** SDK Client <-> createServer(FakePort) over the SDK's in-memory transport. */
export async function connectInMemory(port = new FakePort()) {
  const config = { ...loadConfig({}), pollMs: 500, runTimeoutMs: 10_000 };
  const server = createServer({ config, port, sleep: async () => {}, now: () => 0 });
  const [clientEnd, serverEnd] = InMemoryTransport.createLinkedPair();
  await server.connect(serverEnd);
  const client = new Client({ name: 'test-client', version: '0.0.0' });
  await client.connect(clientEnd);
  return { client, server, port };
}
