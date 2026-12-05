/* BlastRadiusCard — what a PR can break: changed symbols -> callers (file:line links)
   -> endpoints/crons. Reads the precomputed index through GET /pulls/:id/blast (no LLM). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, SectionLabel, Skeleton } from "@devdigest/ui";
import { useBlastRadius } from "@/lib/hooks/blast";
import { useResyncRepoIntel } from "@/lib/hooks/repo-intel";
import { BlastGraph } from "./BlastGraph";
import { BlastStats } from "./BlastStats";
import { BlastTree } from "./BlastTree";
import { PriorPrs } from "./PriorPrs";
import { reasonKey, showResync } from "./helpers";
import { s } from "./styles";

interface Props {
  prId: string | null;
  repoId: string;
  repoFullName: string | null;
  headSha: string;
}

type View = "tree" | "graph";

export function BlastRadiusCard({ prId, repoId, repoFullName, headSha }: Props) {
  const t = useTranslations("blast");
  const [view, setView] = React.useState<View>("tree");
  // After a resync, poll until the indexed sha moves off the value we saw.
  const [pollWhileSha, setPollWhileSha] = React.useState<string | null | undefined>(undefined);
  const { data, isLoading, isError, refetch } = useBlastRadius(prId, { pollWhileSha });
  const resync = useResyncRepoIntel(repoId);

  let body: React.ReactNode;
  if (isLoading) {
    body = <Skeleton height={120} />;
  } else if (isError || !data) {
    body = (
      <div style={s.card}>
        <div style={s.center}>
          <p style={s.error}>{t("error")}</p>
          <Button kind="secondary" size="sm" icon="RefreshCw" onClick={() => refetch()}>
            {t("retry")}
          </Button>
        </div>
      </div>
    );
  } else {
    body = (
      <div style={s.card}>
        <div style={s.header}>
          <BlastStats stats={data.stats} />
          <span style={s.spacer} />
          <div role="group" aria-label={t("view.label")} style={s.toggleGroup}>
            {(["tree", "graph"] as const).map((v) => (
              <button key={v} type="button" aria-pressed={view === v} style={s.toggleBtn(view === v)} onClick={() => setView(v)}>
                {t(`view.${v}`)}
              </button>
            ))}
          </div>
        </div>
        {data.reason && (
          <div style={s.center}>
            <Badge icon="AlertTriangle" color="var(--warn)" bg="var(--warn-bg)">
              {t("degraded.badge", { reason: t(reasonKey(data.reason)) })}
            </Badge>
            {showResync(data.reason) && (
              <Button
                kind="secondary"
                size="sm"
                icon="RefreshCw"
                loading={resync.isPending}
                disabled={resync.isPending}
                onClick={() => resync.mutate(undefined, { onSuccess: () => setPollWhileSha(data.indexed_sha) })}
              >
                {resync.isPending ? t("resyncing") : t("resync")}
              </Button>
            )}
            {resync.isError && <span style={s.error}>{t("resyncFailed")}</span>}
          </div>
        )}
        {view === "tree" ? (
          <BlastTree blast={data} repoFullName={repoFullName} headSha={headSha} />
        ) : (
          <BlastGraph blast={data} />
        )}
        <PriorPrs prId={prId} repoFullName={repoFullName} />
      </div>
    );
  }

  return (
    <section>
      <SectionLabel icon="Zap">{t("title")}</SectionLabel>
      {body}
    </section>
  );
}
