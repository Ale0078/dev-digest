import { zipSync, strToU8 } from 'fflate';
import type { CiFile } from '@devdigest/shared';

/** The bundle as one zip. Entries and contents equal the preview file list (AC-49). */
export function zipFiles(files: CiFile[], mtime: Date): Uint8Array {
  const entries: Record<string, [Uint8Array, { mtime: Date }]> = {};
  for (const f of files) entries[f.path] = [strToU8(f.contents), { mtime }];
  return zipSync(entries);
}
