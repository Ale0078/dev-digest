/* RunEvalControl — "Run all evals" for one agent, shared by the agent editor
   Evals tab and the agent eval page. Disabled with no confirmed case (AC-34) or
   while a run is in progress (AC-36); a confirmation shows the case count and the
   last run's cost first (AC-26); a server 4xx message is shown as is (AC-42). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Modal } from "@devdigest/ui";
import { formatCost } from "@/lib/format";
import { anyRunning } from "@/lib/eval";
import { useAgentEvalCases, useAgentEvalRuns, useStartEvalRun } from "@/lib/hooks/eval";
import { RunProgress } from "../RunProgress";

export function RunEvalControl({
  agentId,
  kind = "primary",
}: {
  agentId: string;
  kind?: "primary" | "secondary";
}) {
  const t = useTranslations("eval");
  const cases = useAgentEvalCases(agentId);
  const runs = useAgentEvalRuns(agentId);
  const start = useStartEvalRun(agentId);
  const [open, setOpen] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const confirmed = (cases.data?.cases ?? []).filter((c) => c.status === "confirmed").length;
  const list = runs.data?.runs ?? [];
  const running = list.find((r) => r.status === "running") ?? null;
  const lastRun = list[0] ?? null;
  const blocked = confirmed === 0;

  const begin = async () => {
    setError(null);
    try {
      await start.mutateAsync();
      setOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("runControl.failed"));
    }
  };

  return (
    <div style={{ display: "inline-flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
      <Button
        kind={kind}
        size="sm"
        icon="Play"
        disabled={blocked || anyRunning(list)}
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
      >
        {anyRunning(list) ? t("runControl.running") : t("runControl.run")}
      </Button>
      {blocked && !running && (
        <span style={{ fontSize: 12, color: "var(--text-muted)" }}>{t("runControl.needCase")}</span>
      )}
      {running && <RunProgress run={running} />}

      {open && (
        <Modal
          width={460}
          title={t("runControl.confirmTitle")}
          onClose={() => setOpen(false)}
          footer={
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <Button kind="ghost" onClick={() => setOpen(false)}>
                {t("runControl.cancel")}
              </Button>
              <Button kind="primary" loading={start.isPending} disabled={start.isPending} onClick={begin}>
                {t("runControl.start")}
              </Button>
            </div>
          }
        >
          <div style={{ padding: "18px 24px", fontSize: 13.5, display: "grid", gap: 10 }}>
            <p style={{ margin: 0 }}>
              {t("runControl.confirmBody", { count: confirmed, cost: formatCost(lastRun?.cost_usd) })}
            </p>
            {error && (
              <div role="alert" style={{ color: "var(--crit)" }}>
                {error}
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
