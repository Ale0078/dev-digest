/* AgentTabs — one tab per lane: summary card + collapsed finding cards (Tabs view). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Tabs } from "@devdigest/ui";
import { FindingCard } from "@/components/finding-card/FindingCard";
import { evalOwnerOf } from "@/components/finding-card/EvalCaseFromFindingDialog/helpers";
import { useFindingAction } from "@/lib/hooks/reviews";
import { laneStatus, laneTone, type Lane } from "../../helpers";
import { LaneHeader } from "../LaneHeader";
import { s } from "./styles";

export function AgentTabs({
  lanes,
  prId,
  repoFullName,
  headSha,
  onViewTrace,
}: {
  lanes: Lane[];
  prId: string;
  repoFullName?: string | null;
  headSha?: string | null;
  onViewTrace: (runId: string) => void;
}) {
  const t = useTranslations("runs");
  const action = useFindingAction();
  const [picked, setPicked] = React.useState<string | null>(null);
  const index = Math.max(0, lanes.findIndex((l) => l.run.run_id === picked));
  const lane = lanes[index];
  if (!lane) return null;

  const tabs = lanes.map((l) => ({
    key: l.run.run_id,
    label: `${l.run.agent_name ?? t("results.deletedAgent")}${l.review?.score != null ? ` ${l.review.score}` : ""}`,
  }));
  const status = laneStatus(lane.run);
  const evalOwner = lane.review ? evalOwnerOf(lane.review) : null;

  return (
    <div>
      <Tabs tabs={tabs} value={lane.run.run_id} onChange={setPicked} pad="0" />
      <div style={s.body}>
        <div style={s.summary}>
          <LaneHeader lane={lane} tone={laneTone(lane.run.agent_name, index)} />
          {status === "done" && <p style={s.summaryText}>{lane.review?.summary || t("tabs.noSummary")}</p>}
          <div style={s.summaryFoot}>
            <Button size="sm" kind="ghost" onClick={() => onViewTrace(lane.run.run_id)}>
              {t("viewTrace")}
            </Button>
            <span style={s.hint}>{t("column.findingsCount", { count: lane.findings.length })}</span>
          </div>
        </div>
        {status === "done" && lane.findings.length === 0 && <div style={s.muted}>{t("column.noFindings")}</div>}
        {lane.findings.map((f) => (
          <FindingCard
            key={f.id}
            f={f}
            pending={action.isPending}
            repoFullName={repoFullName}
            headSha={headSha}
            evalOwner={evalOwner}
            onAction={(kind, reply) => action.mutate({ findingId: f.id, action: kind, reply, prId })}
            extraActions={
              <>
                <Button size="sm" kind="ghost" disabled>
                  {t("results.learn")}
                </Button>
                <span style={s.hint}>{t("results.learnHint")}</span>
              </>
            }
          />
        ))}
      </div>
    </div>
  );
}
