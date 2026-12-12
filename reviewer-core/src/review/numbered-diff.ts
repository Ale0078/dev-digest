/**
 * renderNumberedDiff — prefixes every added / context line of a unified diff with its new-side
 * line number in a fixed-width gutter, so the model cites numbers instead of counting from `@@`.
 *
 * Pure string → string. Only the text rendered into the prompt changes; the stored diff, the
 * `UnifiedDiff` type and grounding are untouched. Never throws: any line it does not understand
 * is returned unchanged. Diff content is only prefixed, never sanitized or interpreted.
 */

// Anchored copy of the server diff-parser pattern (omitted counts default to 1); no cross-package import.
const HUNK_HEADER = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;
const FILE_HEADER = 'diff --git ';

/** Digit count of the largest new-side line number per file (index = file order, at least 1). */
function gutterWidths(lines: string[]): number[] {
  const widths: number[] = [1];
  let file = 0;
  let seenHeader = false;
  for (const line of lines) {
    if (line.startsWith(FILE_HEADER)) {
      if (seenHeader) {
        file += 1;
        widths[file] = 1;
      }
      seenHeader = true;
      continue;
    }
    const m = HUNK_HEADER.exec(line);
    if (!m) continue;
    const newStart = Number(m[3]);
    const newLines = m[4] === undefined ? 1 : Number(m[4]);
    const last = newStart + newLines - 1;
    widths[file] = Math.max(widths[file] ?? 1, String(Math.max(last, 1)).length);
  }
  return widths;
}

export function renderNumberedDiff(raw: string): string {
  const lines = raw.split('\n');
  const widths = gutterWidths(lines);

  let file = 0;
  let seenHeader = false;
  let oldLeft = 0;
  let newLeft = 0;
  let next = 0;

  const out = lines.map((line) => {
    const width = widths[file] ?? 1;
    const blank = `${' '.repeat(width)} ${line}`;

    if (oldLeft > 0 || newLeft > 0) {
      if (line.startsWith('+') && newLeft > 0) {
        const numbered = `${String(next).padStart(width)} ${line}`;
        next += 1;
        newLeft -= 1;
        return numbered;
      }
      if (line.startsWith(' ') && newLeft > 0 && oldLeft > 0) {
        const numbered = `${String(next).padStart(width)} ${line}`;
        next += 1;
        newLeft -= 1;
        oldLeft -= 1;
        return numbered;
      }
      if (line.startsWith('-') && oldLeft > 0) {
        oldLeft -= 1;
        return blank;
      }
      if (line === '' || line.startsWith('\\')) return blank;
      // Not a body line: the hunk is malformed or over, leave the rest alone.
      oldLeft = 0;
      newLeft = 0;
    }

    if (line.startsWith(FILE_HEADER)) {
      if (seenHeader) file += 1;
      seenHeader = true;
      return line;
    }

    const m = HUNK_HEADER.exec(line);
    if (m) {
      oldLeft = m[2] === undefined ? 1 : Number(m[2]);
      newLeft = m[4] === undefined ? 1 : Number(m[4]);
      next = Number(m[3]);
    }
    return line;
  });

  return out.join('\n');
}
