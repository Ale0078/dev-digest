/* DocPreviewDrawer — side drawer with one document rendered as Markdown plus its
   token count. Raw HTML is shown as text: `Markdown` has no rehype-raw (NFR-3). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Drawer, ErrorState, Markdown, Skeleton } from "@devdigest/ui";
import { useContextFile } from "@/lib/hooks/context";

export function DocPreviewDrawer({
  repoId,
  path,
  onClose,
}: {
  repoId: string | null | undefined;
  path: string;
  onClose: () => void;
}) {
  const t = useTranslations("context");
  const file = useContextFile(repoId, path);
  return (
    <Drawer
      width={640}
      title={<span className="mono">{path}</span>}
      subtitle={file.data ? t("drawer.tokens", { count: file.data.tokens }) : undefined}
      onClose={onClose}
    >
      {file.isLoading ? (
        <Skeleton height={160} />
      ) : file.isError || !file.data ? (
        <ErrorState title={t("drawer.error")} onRetry={() => file.refetch()} />
      ) : (
        <Markdown>{file.data.content}</Markdown>
      )}
    </Drawer>
  );
}
