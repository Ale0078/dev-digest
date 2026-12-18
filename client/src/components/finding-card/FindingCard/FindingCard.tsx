/* FindingCard — ported from findings.jsx (createElement → TSX).
   Severity icon+label, category, file:line, confidence, markdown rationale +
   suggestion, accept/dismiss actions. Accept/dismiss reflect persisted
   timestamps. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  Icon,
  SeverityBadge,
  CategoryTag,
  MonoLink,
  ConfidenceNum,
  Button,
  Markdown,
  type Severity,
  type Category,
} from "@devdigest/ui";
import type { FindingRecord, FindingActionKind } from "@devdigest/shared";
import { SEV_COLOR, SEV_COLOR_FALLBACK } from "./constants";
import { lineLabel } from "./helpers";
import { EvalCaseFromFindingDialog } from "../EvalCaseFromFindingDialog";
import { isDecided, type EvalOwner } from "../EvalCaseFromFindingDialog/helpers";
import { githubBlobUrl } from "@/lib/github-urls";
import { s } from "./styles";

export function FindingCard({
  f,
  focused,
  defaultExpanded,
  onAction,
  pending,
  repoFullName,
  headSha,
  evalOwner,
  extraActions,
}: {
  f: FindingRecord;
  focused?: boolean;
  defaultExpanded?: boolean;
  onAction?: (action: FindingActionKind, reply?: string) => void;
  pending?: boolean;
  repoFullName?: string | null;
  headSha?: string | null;
  /** Agent that owns a new eval case; null when the review has no resolvable agent. */
  evalOwner?: EvalOwner | null;
  /** Composition slot rendered last in the actions row (e.g. a lane-specific control). */
  extraActions?: React.ReactNode;
}) {
  const t = useTranslations("prReview");
  const [expanded, setExpanded] = React.useState(defaultExpanded ?? false);
  const [evalOpen, setEvalOpen] = React.useState(false);
  const sevColor = SEV_COLOR[f.severity] ?? SEV_COLOR_FALLBACK;
  const fileHref =
    repoFullName && headSha
      ? githubBlobUrl(repoFullName, headSha, f.file, f.start_line, f.end_line)
      : undefined;
  const accepted = !!f.accepted_at;
  const dismissed = !!f.dismissed_at;
  const muted = accepted || dismissed;
  const evalHint = !evalOwner ? t("finding.evalNoAgent") : !isDecided(f) ? t("finding.evalNeedsDecision") : null;

  return (
    <div data-finding-id={f.id} style={s.card(!!focused, sevColor, muted)}>
      <div onClick={() => setExpanded((e) => !e)} style={s.header}>
        <div style={s.badgeWrap}>
          <SeverityBadge severity={f.severity as Severity} compact />
        </div>
        <div style={s.headerMain}>
          <div style={s.titleRow}>
            <span style={s.title(muted, dismissed)}>{f.title}</span>
            <CategoryTag category={f.category as Category} />
            {f.scope === "out_of_scope" && (
              <span style={s.outOfScopeTag}>{t("finding.outOfScope")}</span>
            )}
            {accepted && <span style={s.acceptedTag}>{t("finding.accepted")}</span>}
            {dismissed && <span style={s.dismissedTag}>{t("finding.dismissed")}</span>}
          </div>
          <div style={s.metaRow}>
            <MonoLink href={fileHref}>
              {f.file}:{lineLabel(f)}
            </MonoLink>
            <ConfidenceNum value={f.confidence} />
          </div>
        </div>
        <Icon.ChevronDown size={16} style={s.chevron(expanded)} />
      </div>

      {expanded && (
        <div style={s.body}>
          <div style={s.prose}>
            <Markdown>{f.rationale}</Markdown>
          </div>
          {f.suggestion && (
            <div style={s.suggestionWrap}>
              <div style={s.suggestionLabel}>{t("finding.suggestedFix")}</div>
              <div style={s.prose}>
                <Markdown>{f.suggestion}</Markdown>
              </div>
            </div>
          )}

          <div style={s.actions}>
            <Button
              kind="secondary"
              size="sm"
              icon="Check"
              disabled={pending}
              active={accepted}
              onClick={() => onAction?.("accept")}
            >
              {t("finding.accept")}
            </Button>
            <Button
              kind="ghost"
              size="sm"
              icon="X"
              disabled={pending}
              active={dismissed}
              onClick={() => onAction?.("dismiss")}
            >
              {t("finding.dismiss")}
            </Button>
            {f.eval_case_id && evalOwner ? (
              <Link
                href={`/agents/${evalOwner.agentId}?tab=evals&case=${f.eval_case_id}`}
                style={{ alignSelf: "center", fontSize: 12.5, color: "var(--accent)" }}
              >
                {t("finding.evalOpen")}
              </Link>
            ) : (
              <>
                <Button kind="ghost" size="sm" icon="FlaskConical" disabled={!!evalHint} onClick={() => setEvalOpen(true)}>
                  {t("finding.evalAction")}
                </Button>
                {evalHint && <span style={{ alignSelf: "center", fontSize: 12, color: "var(--text-muted)" }}>{evalHint}</span>}
              </>
            )}
            {extraActions}
          </div>
        </div>
      )}
      {evalOpen && evalOwner && (
        <EvalCaseFromFindingDialog f={f} owner={evalOwner} onClose={() => setEvalOpen(false)} />
      )}
    </div>
  );
}
