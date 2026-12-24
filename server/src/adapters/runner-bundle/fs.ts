import { readFile } from 'node:fs/promises';
import type { RunnerBundle } from '../../modules/ci/ports.js';

/** Reads the built agent-runner bundle (`agent-runner/dist/index.js`) from disk. */
export class FsRunnerBundle implements RunnerBundle {
  constructor(private readonly path: string) {}

  async read(): Promise<string | null> {
    try {
      return await readFile(this.path, 'utf8');
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw err;
    }
  }
}
