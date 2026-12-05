/* project-context.ts — pure helpers for the Project Context screens (page, agent
   Context tab, skill Context tab): grouping, filtering, selection editing and the
   token estimate. No React, no I/O. */
import type { SpecFile } from "./types";

// Mirrors the server limits in server/src/modules/project-context/constants.ts —
// change both together. The budget counts document text after truncation.
export const DOC_MAX_TOKENS = 8000;
export const BUDGET_TOKENS = 24000;

/** One row of a Context tab: a path, whether it is attached (checked) in the edit. */
export interface SelRow {
  path: string;
  checked: boolean;
}

export function nameOf(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

/** Parent folder of a path; "" for a file at the repo root. */
export function folderOf(path: string): string {
  const i = path.lastIndexOf("/");
  return i < 0 ? "" : path.slice(0, i);
}

const byPath = (a: { path: string }, b: { path: string }) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0);

/** Group documents by folder (folders and files in path order). */
export function groupByFolder(files: SpecFile[]): { folder: string; files: SpecFile[] }[] {
  const groups = new Map<string, SpecFile[]>();
  for (const f of [...files].sort(byPath)) {
    const folder = folderOf(f.path);
    groups.set(folder, [...(groups.get(folder) ?? []), f]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([folder, list]) => ({ folder, files: list }));
}

/** Keep items whose path contains `query`, ignoring letter case. Blank query keeps all. */
export function filterByPath<T extends { path: string }>(items: T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  return q ? items.filter((i) => i.path.toLowerCase().includes(q)) : items;
}

/** Attached paths first (saved order, also those no longer in the repo), then the rest in path order, unchecked. */
export function buildSelection(files: SpecFile[], attached: string[]): SelRow[] {
  const have = new Set(attached);
  const rest = files
    .filter((f) => !have.has(f.path))
    .sort(byPath)
    .map((f) => ({ path: f.path, checked: false }));
  return [...attached.map((path) => ({ path, checked: true })), ...rest];
}

/** Keep local edits; drop unchecked rows whose file vanished and append new files. */
export function reconcileSelection(rows: SelRow[], files: SpecFile[]): SelRow[] {
  const known = new Set(files.map((f) => f.path));
  const kept = rows.filter((r) => r.checked || known.has(r.path));
  const have = new Set(kept.map((r) => r.path));
  const added = files
    .filter((f) => !have.has(f.path))
    .sort(byPath)
    .map((f) => ({ path: f.path, checked: false }));
  return [...kept, ...added];
}

/** Move `fromPath` to the position of `toPath` (drag-and-drop). */
export function moveRow(rows: SelRow[], fromPath: string, toPath: string): SelRow[] {
  if (fromPath === toPath) return rows;
  const from = rows.findIndex((r) => r.path === fromPath);
  const to = rows.findIndex((r) => r.path === toPath);
  if (from < 0 || to < 0) return rows;
  const next = [...rows];
  const [moved] = next.splice(from, 1);
  if (moved) next.splice(to, 0, moved);
  return next;
}

/** Move a row one position up (-1) or down (+1); out of range keeps the rows. */
export function moveBy(rows: SelRow[], path: string, delta: -1 | 1): SelRow[] {
  const from = rows.findIndex((r) => r.path === path);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= rows.length) return rows;
  const next = [...rows];
  const [moved] = next.splice(from, 1);
  if (moved) next.splice(to, 0, moved);
  return next;
}

export function toggleRow(rows: SelRow[], path: string): SelRow[] {
  return rows.map((r) => (r.path === path ? { ...r, checked: !r.checked } : r));
}

export function removeRow(rows: SelRow[], path: string): SelRow[] {
  return rows.filter((r) => r.path !== path);
}

export function checkedPaths(rows: SelRow[]): string[] {
  return rows.filter((r) => r.checked).map((r) => r.path);
}

export function sameSelection(a: SelRow[], b: SelRow[]): boolean {
  return a.length === b.length && a.every((r, i) => r.path === b[i]?.path && r.checked === b[i]?.checked);
}

/** Attached paths in run order (own first, then inherited), each path once. */
export function runOrder(own: string[], inherited: string[] = []): string[] {
  return [...new Set([...own, ...inherited])];
}

/** "≈ N tokens": sum of the token counts of the given paths, each path once. */
export function estimateTokens(paths: string[], files: SpecFile[]): number {
  const tokens = new Map(files.map((f) => [f.path, f.tokens ?? 0]));
  return [...new Set(paths)].reduce((sum, p) => sum + (tokens.get(p) ?? 0), 0);
}

/** Paths a run would leave out: the first document that pushes the (truncated) sum over the budget, and all after it. */
export function droppedByBudget(paths: string[], files: SpecFile[]): string[] {
  const tokens = new Map(files.map((f) => [f.path, f.tokens ?? 0]));
  const dropped: string[] = [];
  let sum = 0;
  let over = false;
  for (const p of paths) {
    const t = Math.min(tokens.get(p) ?? 0, DOC_MAX_TOKENS);
    if (!over && sum + t > BUDGET_TOKENS) over = true;
    if (over) dropped.push(p);
    else sum += t;
  }
  return dropped;
}

/** The skill's "Serializes as" preview: the heading plus one `- <path>` line per document. */
export function serializePreview(paths: string[]): string {
  return ["## Project context", ...paths.map((p) => `- ${p}`)].join("\n");
}

export function totalTokens(files: SpecFile[]): number {
  return files.reduce((sum, f) => sum + (f.tokens ?? 0), 0);
}
