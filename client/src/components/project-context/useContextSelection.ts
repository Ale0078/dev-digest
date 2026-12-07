/* useContextSelection — the edited attachment list of a Context tab. `edited` is
   null until the user changes something, so the rows follow the server data
   (documents + saved paths) instead of a copy of it kept in state. */
"use client";

import React from "react";
import type { SpecFile } from "@/lib/types";
import {
  buildSelection,
  checkedPaths,
  moveBy,
  moveRow,
  reconcileSelection,
  removeRow,
  sameSelection,
  toggleRow,
  type SelRow,
} from "@/lib/project-context";

export function useContextSelection(files: SpecFile[], saved: string[]) {
  const [edited, setEdited] = React.useState<SelRow[] | null>(null);
  const serverRows = buildSelection(files, saved);
  const rows = edited ? reconcileSelection(edited, files) : serverRows;
  return {
    rows,
    paths: checkedPaths(rows),
    dirty: !sameSelection(rows, serverRows),
    toggle: (path: string) => setEdited(toggleRow(rows, path)),
    move: (from: string, to: string) => setEdited(moveRow(rows, from, to)),
    step: (path: string, delta: -1 | 1) => setEdited(moveBy(rows, path, delta)),
    remove: (path: string) => setEdited(removeRow(rows, path)),
    reset: () => setEdited(null),
  };
}
