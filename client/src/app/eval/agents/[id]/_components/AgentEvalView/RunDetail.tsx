/* RunDetail — one run, per case: expectations with found / missed / hit as words,
   the agent's findings, invalid citations with reasons and the case error (AC-60).
   Every value is plain text (AC-24). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, ErrorState, Modal, Skeleton } from "@devdigest/ui";
import { formatPct } from "@/lib/eval";
import { useEvalRun } from "@/lib/hooks/eval";
import { s } from "./styles";

export function RunDetail({ runId, onClose }: { runId: string; onClose: () => void }) {
  const t = useTranslations("eval");
  const q = useEvalRun(runId);
  const run = q.data;
  return (
    <Modal
      width={820}
      title={t("runDetail.title")}
      subtitle={
        run
          ? t("runDetail.summary", {
              recall: formatPct(run.metrics.recall),
              precision: formatPct(run.metrics.precision),
              grounding: formatPct(run.metrics.grounding_pass_rate),
              invalid: run.metrics.invalid_citations,
              unlabeled: run.metrics.unlabeled_findings,
            })
          : undefined
      }
      onClose={onClose}
      footer={
        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <Button kind="ghost" onClick={onClose}>
            {t("runDetail.close")}
          </Button>
        </div>
      }
    >
      <div style={s.modalBody}>
        {q.isLoading ? (
          <Skeleton height={120} />
        ) : q.isError || !run ? (
          <ErrorState
            title={t("runDetail.loadFailed")}
            body={q.error instanceof Error ? q.error.message : undefined}
            onRetry={() => q.refetch()}
          />
        ) : run.results.length === 0 ? (
          <div style={s.muted}>{t("runDetail.noResults")}</div>
        ) : (
          run.results.map((r, i) => (
            <div key={r.case_id ?? i} style={s.caseBox}>
              <strong>{t("runDetail.caseStatus", { name: r.case_name, status: t(`result.${r.status}`) })}</strong>
              {r.error && <div style={s.err}>{t("runDetail.error", { message: r.error })}</div>}
              <div style={s.muted}>{t("runDetail.expectations")}</div>
              <ul style={s.list}>
                {r.expectations.map((e, j) => (
                  <li key={j}>
                    <span className="mono">
                      {e.kind} {e.file}:{e.start_line}-{e.end_line}
                    </span>{" "}
                    — {t(`runDetail.outcome.${e.outcome}`)}
                  </li>
                ))}
              </ul>
              <div style={s.muted}>{t("runDetail.findings")}</div>
              {r.findings.length === 0 ? (
                <div>{t("runDetail.noFindings")}</div>
              ) : (
                <ul style={s.list}>
                  {r.findings.map((f, j) => (
                    <li key={j}>
                      <span className="mono">
                        {f.file}:{f.start_line}-{f.end_line}
                      </span>{" "}
                      {f.title}
                    </li>
                  ))}
                </ul>
              )}
              {r.invalid_citations.length > 0 && (
                <>
                  <div style={s.muted}>{t("runDetail.invalidCitations")}</div>
                  <ul style={s.list}>
                    {r.invalid_citations.map((c, j) => (
                      <li key={j}>
                        <span className="mono">
                          {c.finding.file}:{c.finding.start_line}-{c.finding.end_line}
                        </span>{" "}
                        {c.reason}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          ))
        )}
      </div>
    </Modal>
  );
}
