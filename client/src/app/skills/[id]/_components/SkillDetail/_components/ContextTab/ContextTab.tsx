/* ContextTab (skill) — the project-context documents this skill carries; every
   agent using the skill inherits them. Same list as the agent tab, plus the
   "Serializes as" preview. Edit state is `null | rows` (useContextSelection). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, ErrorState, Skeleton } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { ContextAttachList, useContextSelection } from "@/components/project-context";
import { useContextFiles } from "@/lib/hooks/core";
import { useSetSkillContext, useSkillContext } from "@/lib/hooks/context";
import { useActiveRepo } from "@/lib/repo-context";
import { useToast } from "@/lib/toast";
import { estimateTokens, serializePreview } from "@/lib/project-context";
import { s } from "./styles";

export function ContextTab({ skill }: { skill: Skill }) {
  const t = useTranslations("skills.context");
  const toast = useToast();
  const { repoId } = useActiveRepo();
  const list = useContextFiles(repoId);
  const saved = useSkillContext(skill.id);
  const save = useSetSkillContext();
  const files = list.data?.files ?? [];
  const sel = useContextSelection(files, saved.data?.paths ?? []);

  if (saved.isLoading || (!!repoId && list.isLoading)) return <Skeleton height={180} />;
  if (saved.isError || !saved.data) return <ErrorState title={t("loadError")} onRetry={() => saved.refetch()} />;
  if (repoId && list.isError) return <ErrorState title={t("loadError")} onRetry={() => list.refetch()} />;

  const persist = () =>
    save.mutate(
      { skillId: skill.id, paths: sel.paths },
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
        <h2 style={s.h2}>{t("heading")}</h2>
        <span className="tnum" style={s.counter}>
          {t("attachedCount", { count: sel.paths.length })}
        </span>
      </div>
      <p style={s.estimate} className="tnum">
        {t("estimate", { tokens: estimateTokens(sel.paths, files).toLocaleString("en-US") })}
      </p>
      <div role="note" style={s.notice}>{t("inheritNotice")}</div>
      <p style={s.hint}>{t("orderHint")}</p>

      <ContextAttachList
        rows={sel.rows}
        files={files}
        repoId={repoId}
        onToggle={sel.toggle}
        onMove={sel.move}
        onStep={sel.step}
        onRemove={sel.remove}
      />

      <h3 style={s.sub}>{t("serializes")}</h3>
      <pre className="mono" data-testid="context-serialized" style={s.pre}>
        {serializePreview(sel.paths)}
      </pre>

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
