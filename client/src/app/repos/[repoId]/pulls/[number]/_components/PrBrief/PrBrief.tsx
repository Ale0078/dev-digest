/* PrBrief — the PR Brief on the Overview tab: summary (optionally under the latest verdict),
   Intent + Risk areas, Blast radius, Review focus, the input inventory and a usage footer.
   Generation is user-triggered only; GET shows the stored brief without a model call.
   Model-written text is rendered as JSX text only (never Markdown or HTML). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, SectionLabel, Skeleton } from "@devdigest/ui";
import { usePrBrief, useGenerateBrief } from "@/lib/hooks/brief";
import { usePrReviews } from "@/lib/hooks/reviews";
import { useSettings } from "@/lib/hooks/core";
import { ApiError } from "@/lib/api";
import { FEATURE_MODELS } from "@/lib/feature-models";
import { IntentCard } from "../IntentCard";
import { shortSha } from "../IntentCard/helpers";
import { VerdictBanner } from "../VerdictBanner";
import { countBlockers } from "../VerdictBanner/helpers";
import { BlastBlock } from "./BlastBlock";
import { InputsUsed } from "./InputsUsed";
import { ReviewFocus } from "./ReviewFocus";
import { RiskAreas } from "./RiskAreas";
import {
  briefModelName,
  formatBriefCost,
  formatBriefDuration,
  formatBriefTokens,
  inputLabel,
  missingInputs,
  newestCompletedReview,
} from "./helpers";
import { s } from "./styles";

export function PrBrief({
  prId,
  onOpenInDiff,
}: {
  prId: string | null;
  /** Open Files changed at a file (and line); wired to the page's URL state. */
  onOpenInDiff: (file: string, line: number | null) => void;
}) {
  const t = useTranslations("brief");
  const { data, isLoading, isError, refetch } = usePrBrief(prId);
  const generate = useGenerateBrief(prId);
  const { data: settings } = useSettings();
  const { data: reviews } = usePrReviews(prId);

  const brief = data?.brief ?? null;
  const pending = generate.isPending;
  const generateError =
    generate.error == null ? null : generate.error instanceof ApiError ? generate.error.message : t("generateFailed");
  const onGenerate = () => generate.mutate();
  const model = briefModelName(settings, FEATURE_MODELS);

  const errorBlock = generateError && (
    <div role="alert" style={s.inline}>
      <p style={s.error}>{generateError}</p>
      <Button kind="secondary" size="sm" icon="RefreshCw" disabled={pending || !prId} onClick={onGenerate}>
        {t("retry")}
      </Button>
    </div>
  );

  let body: React.ReactNode;
  if (pending) {
    body = (
      <div role="status" aria-busy="true" aria-label={t("generating")} style={s.card}>
        <Skeleton height={20} width="70%" />
        <Skeleton height={120} />
        {!brief && (
          <div>
            <Button kind="primary" size="sm" icon="Sparkles" loading disabled>
              {t("generate")}
            </Button>
          </div>
        )}
      </div>
    );
  } else if (isLoading) {
    body = (
      <div role="status" aria-busy="true" aria-label={t("loading")} style={s.card}>
        <Skeleton height={20} width="70%" />
        <Skeleton height={120} />
      </div>
    );
  } else if (isError) {
    body = (
      <div style={s.card}>
        <div style={s.center}>
          <p style={s.error}>{t("loadFailed")}</p>
          <Button kind="secondary" size="sm" icon="RefreshCw" onClick={() => refetch()}>
            {t("retry")}
          </Button>
        </div>
      </div>
    );
  } else if (brief) {
    const missing = missingInputs(brief.inputs);
    const review = newestCompletedReview(reviews);
    const blastInput = brief.inputs.find((i) => i.kind === "blast_radius");
    body = (
      <div style={s.section}>
        {errorBlock}
        {missing.length > 0 && (
          <div role="status" style={s.notice}>
            {t("missingNotice", { inputs: missing.map((i) => inputLabel(i, t(`inputKind.${i.kind}`))).join(", ") })}
          </div>
        )}
        {review && review.verdict ? (
          <VerdictBanner
            verdict={review.verdict}
            summary={brief.summary}
            score={review.score}
            findingsCount={review.findings.length}
            blockers={countBlockers(review.findings)}
            agentName={review.agent_name}
          />
        ) : (
          <div style={s.card}>
            <p style={s.summary}>{brief.summary}</p>
          </div>
        )}
        <div data-testid="brief-row" style={s.row}>
          <div style={s.column}>
            <IntentCard prId={prId} hideRiskAreas />
            <RiskAreas risks={brief.risks.risks} onOpen={onOpenInDiff} />
          </div>
          <div style={s.column}>
            <BlastBlock blast={brief.blast} input={blastInput} onOpen={onOpenInDiff} />
          </div>
        </div>
        <ReviewFocus items={brief.review_focus} onOpen={onOpenInDiff} />
        <InputsUsed inputs={brief.inputs} />
        <div style={s.footer}>
          <span className="mono">{brief.model}</span>
          <span>{formatBriefTokens(brief.tokens_in, brief.tokens_out)}</span>
          <span>{formatBriefCost(brief.cost_usd)}</span>
          <span>{formatBriefDuration(brief.generation_ms)}</span>
          <span className="mono">{shortSha(brief.head_sha)}</span>
        </div>
      </div>
    );
  } else {
    body = (
      <div style={s.card}>
        <div style={s.center}>
          <p style={s.muted}>
            <strong>{t("unavailable")}</strong> — {t("unavailableHint")}
          </p>
          <div style={s.inline}>
            <Button kind="primary" size="sm" icon="Sparkles" disabled={!prId} onClick={onGenerate}>
              {t("generate")}
            </Button>
            {model && <span className="mono" style={s.hint}>{t("modelHint", { model })}</span>}
          </div>
          {errorBlock}
        </div>
      </div>
    );
  }

  const showingBrief = !!brief && !pending && !isLoading && !isError;
  const actions = brief && (
    <span style={s.inline}>
      {brief.stale && (
        <Badge color="var(--warn)" bg="var(--warn-bg)" icon="Clock" mono>
          {t("stale", { sha: shortSha(brief.head_sha) })}
        </Badge>
      )}
      <Button
        kind="ghost"
        size="sm"
        icon="RefreshCw"
        aria-label={t("regenerate")}
        title={t("regenerate")}
        disabled={pending}
        onClick={onGenerate}
      />
    </span>
  );

  return (
    <>
      <section>
        <SectionLabel icon="FileText" right={actions || undefined}>
          {t("title")}
        </SectionLabel>
        {body}
      </section>
      {/* Without a shown brief the intent card stays reachable on its own (detect / re-detect). */}
      {!showingBrief && <IntentCard prId={prId} />}
    </>
  );
}
