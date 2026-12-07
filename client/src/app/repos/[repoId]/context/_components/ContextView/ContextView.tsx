/* ContextView — the Project Context page body: search roots (read-only), search,
   Refresh, the documents grouped by folder, a Markdown preview pane and the
   index footer. Search and selection are local state; data comes from hooks. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, EmptyState, ErrorState, Icon, Skeleton } from "@devdigest/ui";
import { PageContainer } from "@/components/page-shell";
import { ApiError } from "@/lib/api";
import { useContextFiles } from "@/lib/hooks/core";
import { filterByPath, totalTokens } from "@/lib/project-context";
import { DocList } from "./DocList";
import { DocPreview } from "./DocPreview";
import { s } from "./styles";

export function ContextView({ repoId }: { repoId: string }) {
  const t = useTranslations("context");
  const list = useContextFiles(repoId);
  const [query, setQuery] = React.useState("");
  const [selected, setSelected] = React.useState<string | null>(null);

  const data = list.data;
  const files = data?.files ?? [];
  const visible = filterByPath(files, query);
  const selectedFile = files.find((f) => f.path === selected) ?? null;
  const refresh = (
    <Button kind="secondary" icon="RefreshCw" onClick={() => list.refetch()} disabled={list.isFetching}>
      {list.isFetching ? t("page.refreshing") : t("page.refresh")}
    </Button>
  );
  const head = { title: t("title"), subtitle: t("page.subtitle") };

  if (list.isLoading) {
    return (
      <PageContainer {...head}>
        <Skeleton height={160} />
      </PageContainer>
    );
  }
  if (list.isError || !data) {
    const notCloned = list.error instanceof ApiError && list.error.status === 409;
    return (
      <PageContainer {...head} actions={refresh}>
        {notCloned ? (
          <EmptyState icon="GitBranch" title={t("page.notCloned.title")} body={t("page.notCloned.body")} />
        ) : (
          <ErrorState title={t("loadError")} onRetry={() => list.refetch()} />
        )}
      </PageContainer>
    );
  }

  const roots = data.roots.join(", ");
  return (
    <PageContainer {...head} actions={refresh}>
      <div style={s.roots}>
        <span>{t("page.roots")}</span>
        {data.roots.map((r) => (
          <code key={r} className="mono" style={s.root}>
            {r}
          </code>
        ))}
      </div>
      {data.truncated && <div role="status" style={s.notice}>{t("page.truncated")}</div>}
      {files.length === 0 ? (
        <EmptyState icon="FileText" title={t("page.noDocs.title")} body={t("page.noDocs.body", { roots })} />
      ) : (
        <>
          <div style={s.search}>
            <Icon.Search size={13} style={{ color: "var(--text-muted)" }} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("page.searchPlaceholder")}
              aria-label={t("page.searchPlaceholder")}
              style={s.searchInput}
            />
          </div>
          <div style={s.grid}>
            {visible.length === 0 ? (
              <span style={s.muted}>{t("page.noMatch", { query: query.trim() })}</span>
            ) : (
              <DocList files={visible} selected={selected} onSelect={setSelected} />
            )}
            <DocPreview repoId={repoId} file={selectedFile} />
          </div>
        </>
      )}
      <div style={s.footer}>
        {t("page.footer", {
          files: files.length,
          tokens: totalTokens(files).toLocaleString("en-US"),
          time: new Date(data.scanned_at).toLocaleString(),
        })}
      </div>
    </PageContainer>
  );
}
