/* ConfigureRun — SPEC-04 "Configure run": pick a PR, pick agents, see the fan-out estimate,
   start ONE multi-run and open its results page. */
"use client";

import React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, Checkbox, EmptyState, SelectInput } from "@devdigest/ui";
import { useAgents } from "@/lib/hooks/agents";
import { usePulls } from "@/lib/hooks";
import { useAgentRunEstimates } from "@/lib/hooks/multi-run";
import { useRunReview } from "@/lib/hooks/reviews";
import { useActiveRepo } from "@/lib/repo-context";
import { formatCost, formatDuration } from "@/lib/format";
import {
  configureRunHref,
  fanOutTotal,
  multiRunHref,
  preselectAgentIds,
  readLastAgentSet,
  saveLastAgentSet,
} from "@/lib/multi-run";
import { s } from "./styles";

export function ConfigureRun() {
  const t = useTranslations("runs");
  const router = useRouter();
  const search = useSearchParams();
  const { activeRepo, repos, setRepoId } = useActiveRepo();
  const wantedRepo = search.get("repo");
  // ?repo= (set by the PR page / results page) wins over the stored active repo so that
  // usePulls lists the PR's own repo and ?pr= can be preselected.
  React.useEffect(() => {
    if (wantedRepo && wantedRepo !== activeRepo?.id && repos.some((r) => r.id === wantedRepo)) setRepoId(wantedRepo);
  }, [wantedRepo, activeRepo?.id, repos, setRepoId]);
  const { data: pulls } = usePulls(activeRepo?.id);
  const { data: agents } = useAgents();
  const { data: estimates } = useAgentRunEstimates();
  const run = useRunReview();

  // The PR must be one of the active repo's PRs; anything else (stale/foreign id) means "none".
  const prs = (pulls ?? []).filter((p): p is typeof p & { id: string } => !!p.id);
  const wanted = search.get("pr");
  const prId = prs.find((p) => p.id === wanted)?.id ?? null;

  // null = untouched → derived from the last launched set.
  const [selected, setSelected] = React.useState<string[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const enabled = (agents ?? []).filter((a) => a.enabled);
  const enabledIds = enabled.map((a) => a.id);
  const effective =
    selected != null
      ? selected.filter((id) => enabledIds.includes(id))
      : preselectAgentIds(enabledIds, readLastAgentSet());
  const estimateOf = (id: string) => estimates?.find((e) => e.agent_id === id);
  const total = fanOutTotal(
    effective.map((id) => {
      const e = estimateOf(id);
      return { duration_ms: e?.duration_ms ?? null, cost_usd: e?.cost_usd ?? null };
    }),
  );

  const toggle = (id: string, on: boolean) =>
    setSelected(on ? [...effective, id] : effective.filter((x) => x !== id));

  const launch = async () => {
    if (!prId) return;
    setError(null);
    try {
      const res = await run.mutateAsync({ prId, agentIds: effective });
      saveLastAgentSet(effective);
      if (res.multi_run_id) router.push(multiRunHref(res.multi_run_id));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div style={s.page}>
      <div>
        <h1 style={s.h1}>{t("configure.title")}</h1>
        <p style={s.intro}>{t("configure.intro")}</p>
      </div>

      <section style={s.step}>
        <span style={s.stepLabel}>{t("configure.stepPr")}</span>
        <SelectInput
          mono={false}
          value={prId ?? ""}
          onChange={(v) => router.replace(configureRunHref(v || null, activeRepo?.id))}
          options={[
            { value: "", label: t("page.selectPr") },
            ...prs.map((p) => ({ value: p.id, label: t("page.prItem", { number: p.number, title: p.title }) })),
          ]}
        />
      </section>

      <section style={s.step}>
        <div style={s.stepHead}>
          <span style={s.stepLabel}>{t("configure.stepAgents")}</span>
          {prId && enabled.length > 0 && (
            <Button kind="ghost" size="sm" onClick={() => setSelected(enabledIds)}>
              {t("configure.selectAll")}
            </Button>
          )}
        </div>
        {!prId ? (
          <EmptyState icon="GitPullRequest" title={t("configure.pickPrTitle")} body={t("configure.pickPrBody")} />
        ) : enabled.length === 0 ? (
          <EmptyState
            icon="Cpu"
            title={t("page.noAgents.title")}
            body={t("page.noAgents.body")}
          />
        ) : (
          <div style={s.list}>
            {enabled.map((a) => {
              const e = estimateOf(a.id);
              const known = e != null && (e.duration_ms != null || e.cost_usd != null);
              return (
                <div key={a.id} style={s.card(effective.includes(a.id))}>
                  <Checkbox
                    checked={effective.includes(a.id)}
                    onChange={(v) => toggle(a.id, v)}
                    label={
                      <span style={s.cardBody}>
                        <span style={s.cardText}>
                          <span style={s.name}>{a.name}</span>
                          <span style={s.description}>{a.description}</span>
                        </span>
                        <span style={s.estimate}>
                          {known
                            ? t("configure.estimate", {
                                duration: formatDuration(e.duration_ms),
                                cost: formatCost(e.cost_usd),
                              })
                            : "—"}
                        </span>
                      </span>
                    }
                  />
                </div>
              );
            })}
          </div>
        )}
      </section>

      <div style={s.footer}>
        <Button
          kind="primary"
          icon="Play"
          disabled={!prId || effective.length === 0 || run.isPending}
          loading={run.isPending}
          onClick={launch}
        >
          {t("picker.run", { count: effective.length })}
        </Button>
        {prId && effective.length > 0 && (
          <span style={s.total}>
            {t("configure.total", { duration: formatDuration(total.durationMs), cost: formatCost(total.costUsd) })}
          </span>
        )}
        {enabled.length === 0 && prId && (
          <Link href="/agents">{t("page.noAgents.cta")}</Link>
        )}
      </div>
      {error && (
        <div role="alert" style={s.error}>
          {error}
        </div>
      )}
    </div>
  );
}
