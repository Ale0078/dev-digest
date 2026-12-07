/* ContextTab — the agent's project-context documents: the active repo's documents
   with the attached ones first (saved order), drag / Move buttons to reorder, a
   token estimate, the inherited documents (read-only) and Save. The edit is
   `null | rows` (see useContextSelection), so a failed save keeps the selection. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, ErrorState, Skeleton } from "@devdigest/ui";
import type { Agent } from "@devdigest/shared";
import { ContextAttachList, useContextSelection } from "@/components/project-context";
import { useContextFiles } from "@/lib/hooks/core";
import { useAgentContext, useSetAgentContext } from "@/lib/hooks/context";
import { useActiveRepo } from "@/lib/repo-context";
import { useToast } from "@/lib/toast";
import { droppedByBudget, estimateTokens, runOrder } from "@/lib/project-context";
import { s } from "./styles";

export function ContextTab({ agent }: { agent: Agent }) {
  const t = useTranslations("agents.context");
  const toast = useToast();
  const { repoId } = useActiveRepo();
  const list = useContextFiles(repoId);
  const saved = useAgentContext(agent.id);
  const save = useSetAgentContext();
  const files = list.data?.files ?? [];
  const sel = useContextSelection(files, saved.data?.paths ?? []);

  if (saved.isLoading || (!!repoId && list.isLoading)) return <Skeleton height={180} />;
  if (saved.isError || !saved.data) return <ErrorState title={t("loadError")} onRetry={() => saved.refetch()} />;
  if (repoId && list.isError) return <ErrorState title={t("loadError")} onRetry={() => list.refetch()} />;

  const inherited = saved.data.inherited;
  const order = runOrder(sel.paths, inherited.map((i) => i.path));
  const dropped = droppedByBudget(order, files);
  const total = repoId ? files.length : sel.rows.length;
  const chunked = agent.strategy === "map-reduce" || agent.strategy === "auto";

  const persist = () =>
    save.mutate(
      { agentId: agent.id, paths: sel.paths },
      {
        onSuccess: () => {
          sel.reset();
          toast.success(t("savedToast"));
        },
      },
    );

  return (
    <div style={s.wrap}>
      <div style={s.header}>
        <h2 style={s.h2}>{t("title")}</h2>
        <span className="tnum" style={s.counter}>
          {t("attachedCount", { attached: sel.paths.length, total })}
        </span>
      </div>
      <p style={s.estimate}>
        <span className="tnum">{t("estimate", { tokens: estimateTokens(order, files).toLocaleString("en-US") })}</span>
        {chunked && <> · {t("perChunk", { strategy: agent.strategy })}</>}
      </p>
      <div role="note" style={s.notice}>{t("untrustedNotice")}</div>
      {dropped.length > 0 && (
        <div role="alert" style={s.warn}>
          {t("overBudget", { paths: dropped.join(", ") })}
        </div>
      )}
      <p style={s.hint}>{t("orderHint")}</p>

      {inherited.length > 0 && (
        <>
          <h3 style={s.sub}>{t("inheritedTitle")}</h3>
          <ul style={s.inherited}>
            {inherited.map((i) => (
              <li key={`${i.skill_id}:${i.path}`} style={s.inheritedRow}>
                <span className="mono">{i.path}</span>
                <span style={{ marginLeft: "auto" }}>{t("via", { skill: i.skill_name })}</span>
              </li>
            ))}
          </ul>
        </>
      )}

      <ContextAttachList
        rows={sel.rows}
        files={files}
        repoId={repoId}
        onToggle={sel.toggle}
        onMove={sel.move}
        onStep={sel.step}
        onRemove={sel.remove}
      />

      {save.isError && (
        <div role="alert" style={s.error}>
          <span>{t("saveError", { message: save.error.message })}</span>
          <Button kind="secondary" size="sm" onClick={persist} disabled={save.isPending}>
            {t("retry")}
          </Button>
        </div>
      )}
      <div style={s.actions}>
        <Button kind="primary" icon="Check" onClick={persist} disabled={!sel.dirty || save.isPending}>
          {save.isPending ? t("saving") : t("save")}
        </Button>
      </div>
    </div>
  );
}
