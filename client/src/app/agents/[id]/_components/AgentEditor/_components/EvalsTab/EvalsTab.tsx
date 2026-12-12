/* EvalsTab — the agent's regression suite: metrics of the latest done run, Run all
   evals, and the eval cases with their status and last result. Case editing opens
   in EvalCaseEditor (URL ?case=). */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button, EmptyState, ErrorState, Modal, Skeleton } from "@devdigest/ui";
import type { Agent, EvalCase } from "@devdigest/shared";
import { RunEvalControl } from "@/components/eval/RunEvalControl";
import { MetricTile } from "@/components/eval/MetricTile";
import { formatPct, latestDone } from "@/lib/eval";
import {
  useAgentEvalCases,
  useAgentEvalRuns,
  useConfirmEvalCase,
  useDeleteEvalCase,
} from "@/lib/hooks/eval";
import { CaseRow } from "./CaseRow";
import { s } from "./styles";

export function EvalsTab({ agent, onOpenCase }: { agent: Agent; onOpenCase: (id: string) => void }) {
  const t = useTranslations("eval");
  const cases = useAgentEvalCases(agent.id);
  const runs = useAgentEvalRuns(agent.id);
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
  const latest = latestDone(runs.data?.runs);

  return (
    <div style={s.wrap}>
      <div style={s.header}>
        <h2 style={s.h2}>{t("evalsTab.metricsTitle")}</h2>
        <span style={s.spacer} />
        <Link href={`/eval/agents/${agent.id}`} style={s.link}>
          {t("evalsTab.dashboardLink")}
        </Link>
        <RunEvalControl agentId={agent.id} />
      </div>

      {latest ? (
        <>
          <div style={s.metrics}>
            <MetricTile label={t("metrics.recall")} value={formatPct(latest.metrics.recall)} />
            <MetricTile label={t("metrics.precision")} value={formatPct(latest.metrics.precision)} />
            <MetricTile label={t("metrics.grounding")} value={formatPct(latest.metrics.grounding_pass_rate)} />
          </div>
          <div style={s.muted}>
            {t("evalsTab.casesPassed", { passed: latest.metrics.cases_passed, total: latest.metrics.cases_total })}
          </div>
        </>
      ) : (
        <div style={s.muted}>{t("evalsTab.noRun")}</div>
      )}

      <div style={s.header}>
        <h2 style={s.h2}>{t("evalsTab.casesHeading")}</h2>
        <span style={s.spacer} />
        <Button kind="secondary" size="sm" icon="Plus" onClick={() => onOpenCase("new")}>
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
