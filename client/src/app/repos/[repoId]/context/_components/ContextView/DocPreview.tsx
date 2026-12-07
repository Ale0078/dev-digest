/* DocPreview — the selected document rendered as Markdown, with its token count
   and how many agents use it. Raw HTML stays text (NFR-3). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { ErrorState, Markdown, Skeleton } from "@devdigest/ui";
import { DocTypeBadge } from "@/components/project-context";
import { useContextFile } from "@/lib/hooks/context";
import type { SpecFile } from "@/lib/types";
import { s } from "./styles";

export function DocPreview({ repoId, file }: { repoId: string; file: SpecFile | null }) {
  const t = useTranslations("context.page");
  const doc = useContextFile(repoId, file?.path);
  if (!file) return <div style={s.pane}><span style={s.muted}>{t("selectHint")}</span></div>;
  return (
    <div style={s.pane}>
      <div style={s.paneHead}>
        <span className="mono" style={s.paneTitle}>{file.path}</span>
        <DocTypeBadge type={file.type} />
        {doc.data && <span style={s.muted}>{t("tokens", { count: doc.data.tokens })}</span>}
        <span style={s.muted}>{t("usedBy", { count: file.used_by ?? 0 })}</span>
      </div>
      {doc.isLoading ? (
        <Skeleton height={140} />
      ) : doc.isError || !doc.data ? (
        <ErrorState title={t("previewError")} onRetry={() => doc.refetch()} />
      ) : (
        <Markdown>{doc.data.content}</Markdown>
      )}
    </div>
  );
}
