/* RunReviewDropdown — "Run multi-agent review": a popover with one checkbox per enabled agent.
   Launches ONE request `{agentIds}` → one multi-run (SPEC-04) and stays on the PR page.
   The shared `@devdigest/ui` Dropdown closes on every item click, so the popover is custom. */
"use client";

import React from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, Checkbox } from "@devdigest/ui";
import { ApiError } from "@/lib/api";
import { formatDuration } from "@/lib/format";
import { useAgents } from "@/lib/hooks/agents";
import { useAgentRunEstimates } from "@/lib/hooks/multi-run";
import { useRunReview } from "@/lib/hooks/reviews";
import {
  configureRunHref,
  multiRunHref,
  preselectAgentIds,
  readLastAgentSet,
  saveLastAgentSet,
} from "@/lib/multi-run";
import { PANEL_WIDTH } from "./constants";
import { s } from "./styles";

export function RunReviewDropdown({
  prId,
  size = "sm",
  kind = "primary",
  warnMerged = false,
  onRunStart,
  onRunsStarted,
  onRunSettled,
}: {
  prId: string;
  size?: "sm" | "md" | "lg";
  kind?: "primary" | "secondary";
  /** PR is already merged/closed — dim the trigger and warn, but still allow. */
  warnMerged?: boolean;
  /** Fired the moment a run is kicked off (before it completes). */
  onRunStart?: () => void;
  onRunsStarted?: (runIds: string[]) => void;
  /** Fired when the run request settles (success or error). */
  onRunSettled?: () => void;
}) {
  const t = useTranslations("prReview");
  const tr = useTranslations("runs");
  const router = useRouter();
  const { repoId } = useParams<{ repoId?: string }>();
  const { data: agents } = useAgents();
  const run = useRunReview();
  const rootRef = React.useRef<HTMLDivElement>(null);

  const [open, setOpen] = React.useState(false);
  // Estimates are only shown inside the open picker — don't spend a request on every PR visit.
  const { data: estimates } = useAgentRunEstimates({ enabled: open });
  // null = the user has not touched the selection → derived from the last launched set.
  const [selected, setSelected] = React.useState<string[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [startedId, setStartedId] = React.useState<string | null>(null);

  const enabled = (agents ?? []).filter((a) => a.enabled);
  const enabledIds = enabled.map((a) => a.id);
  const effective =
    selected != null
      ? selected.filter((id) => enabledIds.includes(id))
      : preselectAgentIds(enabledIds, readLastAgentSet());
  const estimateOf = (id: string) => estimates?.find((e) => e.agent_id === id)?.duration_ms ?? null;

  // Close on outside mousedown and on Escape.
  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const toggle = (id: string, on: boolean) =>
    setSelected(on ? [...effective, id] : effective.filter((x) => x !== id));

  const launch = async () => {
    setError(null);
    setStartedId(null);
    onRunStart?.();
    try {
      const res = await run.mutateAsync({ prId, agentIds: effective });
      saveLastAgentSet(effective);
      onRunsStarted?.(res.runs.map((r) => r.run_id));
      setOpen(false);
      if (res.multi_run_id) setStartedId(res.multi_run_id);
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : String(err));
    } finally {
      onRunSettled?.();
    }
  };

  return (
    <div ref={rootRef} style={s.root}>
      <span
        title={warnMerged ? t("runReview.mergedTooltip") : undefined}
        style={warnMerged ? { opacity: 0.6 } : undefined}
      >
        <Button
          kind={kind}
          size={size}
          iconRight="ChevronDown"
          icon="Sparkles"
          loading={run.isPending}
          onClick={() => {
            setStartedId(null);
            setOpen((o) => !o);
          }}
        >
          {run.isPending ? t("runReview.running") : t("runReview.runReview")}
        </Button>
      </span>

      {open && (
        <div role="dialog" aria-label={tr("picker.heading")} style={{ ...s.panel, width: PANEL_WIDTH }}>
          {warnMerged && <div style={s.warning}>{t("runReview.mergedWarning")}</div>}
          <div style={s.headingRow}>
            <span style={s.heading}>{tr("picker.heading")}</span>
            <Button kind="ghost" size="sm" onClick={() => setSelected([])}>
              {tr("picker.clear")}
            </Button>
          </div>
          {enabled.length === 0 ? (
            <div style={s.empty}>{tr("picker.noEnabled")}</div>
          ) : (
            <div style={s.list}>
              {enabled.map((a) => {
                const ms = estimateOf(a.id);
                return (
                  <Checkbox
                    key={a.id}
                    checked={effective.includes(a.id)}
                    onChange={(v) => toggle(a.id, v)}
                    label={
                      <span style={s.row}>
                        <span>{a.name}</span>
                        <span style={s.estimate}>
                          {ms == null ? "—" : tr("picker.estimate", { duration: formatDuration(ms) })}
                        </span>
                      </span>
                    }
                  />
                );
              })}
            </div>
          )}
          <Button
            kind="primary"
            size="sm"
            icon="Play"
            disabled={effective.length === 0 || !prId || run.isPending}
            onClick={launch}
          >
            {tr("picker.run", { count: effective.length })}
          </Button>
          {error && (
            <div role="alert" style={s.error}>
              {error}
            </div>
          )}
          <Button
            kind="ghost"
            size="sm"
            icon="Settings"
            onClick={() => {
              setOpen(false);
              router.push(configureRunHref(prId, repoId));
            }}
          >
            {t("runReview.configureAgents")}
          </Button>
        </div>
      )}

      {!open && startedId && (
        <div role="status" style={s.notice}>
          <span>{tr("picker.started")}</span>
          <Link href={multiRunHref(startedId)} style={s.link}>
            {tr("picker.openView")}
          </Link>
        </div>
      )}
    </div>
  );
}
