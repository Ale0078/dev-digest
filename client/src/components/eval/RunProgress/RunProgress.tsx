/* RunProgress — "k/N cases" of a running eval run (AC-37). Text, not colour only. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { EvalRun } from "@devdigest/shared";
import { progressLabel } from "@/lib/eval";

export function RunProgress({ run }: { run: Pick<EvalRun, "progress"> }) {
  const t = useTranslations("eval");
  const { done, total } = progressLabel(run);
  return (
    <span className="tnum" role="status" style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>
      {t("progress", { done, total })}
    </span>
  );
}
