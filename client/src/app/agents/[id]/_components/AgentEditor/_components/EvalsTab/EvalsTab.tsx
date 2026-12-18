/* EvalsTab — the agent's regression suite: metrics of the latest done run, Run all
   evals, and the eval cases with their status and last result. Case editing opens
   in EvalCaseEditor (URL ?case=). */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Badge, Button, EmptyState, ErrorState, Modal, SectionLabel, Skeleton } from "@devdigest/ui";
import type { Agent, EvalCase } from "@devdigest/shared";
import { RunEvalControl } from "@/components/eval/RunEvalControl";
import { MetricTile } from "@/components/eval/MetricTile";
import { EVAL_METRICS } from "@/components/eval/metric-meta";
import {
  caseRunResult,
  deltaDir,
  deltaPt,
  formatPct,
  latestDone,
  passingCount,
  previousDone,
  sortNewestFirst,
} from "@/lib/eval";
import {
  useAgentEvalCases,
  useAgentEvalRuns,
  useConfirmEvalCase,
  useDeleteEvalCase,
  useEvalRun,
} from "@/lib/hooks/eval";
import { CaseRow } from "./CaseRow";
import { s } from "./styles";

export function EvalsTab({ agent, onOpenCase }: { agent: Agent; onOpenCase: (id: string) => void }) {
  const t = useTranslations("eval");
  const cases = useAgentEvalCases(agent.id);
  const runs = useAgentEvalRuns(agent.id);
  const latest = React.useMemo(() => latestDone(sortNewestFirst(runs.data?.runs)), [runs.data]);
  const latestRecord = useEvalRun(latest?.id);
  const confirm = useConfirmEvalCase();
  const del = useDeleteEvalCase();
  const [toDelete, setToDelete] = React.useState<EvalCase | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const errText = (e: unknown) => (e instanceof Error ? e.message : t("evalsTab.actionFailed"));

  if (cases.isLoading) return <Skeleton height={180} />;
  if (cases.isError) {
    return (
      <ErrorState
        title={t("evalsTab.loadFailed")}
        body={cases.error instanceof Error ? cases.error.message : undefined}
        onRetry={() => cases.refetch()}
      />
    );
  }

  const list = cases.data?.cases ?? [];
  const previous = latest ? previousDone(sortNewestFirst(runs.data?.runs), latest) : null;
  const passed = passingCount(list);

  return (
    <div style={s.wrap}>
      <div>
        <SectionLabel
          icon="Gauge"
          right={
            <Link href={`/eval/agents/${agent.id}`} className="mono" style={s.link}>
              {t("evalsTab.dashboardLink")}
            </Link>
          }
        >
          {t("evalsTab.metricsTitle")}
        </SectionLabel>
        {latest ? (
          <div style={s.metrics}>
            {EVAL_METRICS.map((m) => {
              const text = previous ? deltaPt(latest.metrics[m.field], previous.metrics[m.field]) : null;
              return (
                <MetricTile
                  key={m.field}
                  label={t(`metrics.${m.key}`)}
                  value={formatPct(latest.metrics[m.field])}
                  color={m.color}
                  delta={text ? { text, dir: deltaDir(latest.metrics[m.field], previous!.metrics[m.field]) } : null}
                  deltaTitle={text ? t("agentEval.vsPrevious", { delta: text }) : undefined}
                />
              );
            })}
            <MetricTile
              label={t("evalsTab.casesPassedLabel")}
              value={`${latest.metrics.cases_passed}/${latest.metrics.cases_total}`}
            />
          </div>
        ) : (
          <div style={s.muted}>{t("evalsTab.noRun")}</div>
        )}
      </div>

      <div style={s.header}>
        <h2 style={s.h2}>{t("evalsTab.casesHeading")}</h2>
        <Badge color="var(--ok)" bg="var(--ok-bg)">
          {t("evalsTab.passing", { passed, total: list.length })}
        </Badge>
        <span style={s.spacer} />
        <RunEvalControl agentId={agent.id} kind="secondary" />
        <Button kind="primary" size="sm" icon="Plus" onClick={() => onOpenCase("new")}>
          {t("evalsTab.newCase")}
        </Button>
      </div>

      {actionError && !toDelete && (
        <div role="alert" style={{ color: "var(--crit)", fontSize: 13 }}>
          {actionError}
        </div>
      )}

      {list.length === 0 ? (
        <EmptyState icon="FlaskConical" title={t("evalsTab.emptyTitle")} body={t("evalsTab.emptyBody")} />
      ) : (
        <div style={s.list}>
          {list.map((c) => (
            <CaseRow
              key={c.id}
              c={c}
              result={c.last_result}
              run={caseRunResult(latestRecord.data, c.id)}
              busy={confirm.isPending || del.isPending}
              onEdit={() => onOpenCase(c.id)}
              onConfirm={() => {
                setActionError(null);
                confirm.mutate(c.id, { onError: (e) => setActionError(errText(e)) });
              }}
              onDelete={() => {
                setActionError(null);
                setToDelete(c);
              }}
            />
          ))}
        </div>
      )}

      {toDelete && (
        <Modal
          width={440}
          title={t("evalsTab.deleteTitle")}
          onClose={() => {
            setToDelete(null);
            setActionError(null);
          }}
          footer={
            <div style={s.modalActions}>
              <Button kind="ghost" onClick={() => setToDelete(null)}>
                {t("evalsTab.cancel")}
              </Button>
              <Button
                kind="danger"
                loading={del.isPending}
                onClick={() =>
                  del.mutate(toDelete.id, {
                    onSuccess: () => setToDelete(null),
                    onError: (e) => setActionError(errText(e)),
                  })
                }
              >
                {t("evalsTab.deleteAction")}
              </Button>
            </div>
          }
        >
          <div style={s.modalBody}>
            {t("evalsTab.deleteBody", { name: toDelete.name })}
            {actionError && (
              <div role="alert" style={{ color: "var(--crit)", marginTop: 8 }}>
                {actionError}
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
