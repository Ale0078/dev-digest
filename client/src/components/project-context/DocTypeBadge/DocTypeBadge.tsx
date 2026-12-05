/* DocTypeBadge — the type of a project-context document (specs / docs / insights). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@devdigest/ui";
import type { ContextDocType } from "@/lib/types";

const COLOR: Record<ContextDocType, { c: string; bg: string }> = {
  specs: { c: "var(--accent)", bg: "var(--accent-bg)" },
  docs: { c: "var(--text-secondary)", bg: "var(--bg-hover)" },
  insights: { c: "var(--ok)", bg: "var(--ok-bg)" },
};

export function DocTypeBadge({ type }: { type: ContextDocType | null | undefined }) {
  const t = useTranslations("context");
  const kind = type ?? "docs";
  return (
    <Badge color={COLOR[kind].c} bg={COLOR[kind].bg} mono>
      {t(`type.${kind}`)}
    </Badge>
  );
}
