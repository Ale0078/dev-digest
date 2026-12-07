import { parsePatch, type DiffGroup } from "@/components/diff-viewer";
import type { PrFile, SmartDiffResponse } from "@devdigest/shared";
import { DEFAULT_COLLAPSED_ROLES, ROLE_META } from "./constants";

/**
 * Turn the smart-diff response into viewer groups. File objects come from
 * `files` (GitHub order, carries the patch); empty groups are dropped;
 * `findingFileCount` is null until a review has run.
 * `t` resolves keys under `prReview.smartDiff`.
 */
export function buildViewGroups(
  smart: SmartDiffResponse,
  files: PrFile[],
  findingFilePaths: Set<string>,
  hasReview: boolean | undefined,
  t: (key: string) => string,
  focusFile?: string | null,
): DiffGroup[] {
  const groupOf = new Map<string, string>();
  for (const g of smart.groups) for (const f of g.files) groupOf.set(f.path, g.role);
  const out: DiffGroup[] = [];
  for (const g of smart.groups) {
    const inGroup = files.filter((f) => groupOf.get(f.path) === g.role);
    if (inGroup.length === 0) continue;
    const meta = ROLE_META[g.role];
    out.push({
      key: g.role,
      label: t(meta.labelKey),
      subtitle: t(meta.subtitleKey),
      color: meta.color,
      files: inGroup,
      findingFileCount: hasReview === true ? inGroup.filter((f) => findingFilePaths.has(f.path)).length : null,
      // A deep-linked file forces its (otherwise collapsed) group open.
      defaultOpen: !DEFAULT_COLLAPSED_ROLES.has(g.role) || (focusFile != null && inGroup.some((f) => f.path === focusFile)),
    });
  }
  return out;
}

/** Deep-link target read from the URL. `line` is null when absent or not an integer >= 1. */
export interface DiffFocusParams {
  file: string;
  line: number | null;
}

/** Read `file` and `line` from the query string. Both are untrusted: a bad `line` is dropped, a missing `file` gives null. */
export function parseDiffFocus(search: { get(name: string): string | null }): DiffFocusParams | null {
  const file = search.get("file");
  if (!file) return null;
  const raw = search.get("line");
  const line = raw != null && /^[1-9]\d{0,8}$/.test(raw) ? Number(raw) : null;
  return { file, line };
}

/** Query string that opens Files changed at `file` (and `line`), keeping the other params (e.g. `trace`). */
export function diffFocusQuery(search: string, file: string, line: number | null): string {
  const sp = new URLSearchParams(search);
  sp.set("tab", "diff");
  sp.set("file", file);
  if (line != null) sp.set("line", String(line));
  else sp.delete("line");
  return sp.toString();
}

export type FocusStatus = "ok" | "file-missing" | "line-missing";

/**
 * Check a deep link against the PR's own files (never trust the URL):
 * `file-missing` = not a PR file, or no patch to show; `line-missing` = no new-side line equals `line`.
 */
export function resolveFocus(files: PrFile[], focus: DiffFocusParams): FocusStatus {
  const file = files.find((f) => f.path === focus.file);
  if (!file || file.patch == null) return "file-missing";
  if (focus.line == null) return "ok";
  const found = parsePatch(file.patch).some((ln) => ln.kind !== "hunk" && ln.newNo === focus.line);
  return found ? "ok" : "line-missing";
}
