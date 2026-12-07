"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { SectionLabel } from "@devdigest/ui";
import { PrBrief } from "../PrBrief";
import { BlastRadiusCard } from "../BlastRadiusCard";
import { s } from "./styles";

interface OverviewTabProps {
  prId: string | null;
  prBody: string | null | undefined;
  repoId: string;
  repoFullName: string | null;
  headSha: string;
  /** Open Files changed at a file (and line), from the brief's focus items and references. */
  onOpenInDiff: (file: string, line: number | null) => void;
}

export function OverviewTab({ prId, prBody, repoId, repoFullName, headSha, onOpenInDiff }: OverviewTabProps) {
  const t = useTranslations("prReview");
  return (
    <>
      <PrBrief prId={prId} onOpenInDiff={onOpenInDiff} />
      <BlastRadiusCard prId={prId} repoId={repoId} repoFullName={repoFullName} headSha={headSha} />
      {prBody && (
        <section>
          <SectionLabel icon="MessageSquare">{t("overview.description")}</SectionLabel>
          <div style={s.descriptionBox}>{prBody}</div>
        </section>
      )}
    </>
  );
}
