/* CaseRow — one eval case: name, kind badges, status, last result, actions.
   Every value is plain text (AC-24); status and result are words, not colour only. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button } from "@devdigest/ui";
import type { EvalCase, EvalCaseResult } from "@devdigest/shared";
import { expectationKinds } from "@/lib/eval";
import { resultKey } from "./helpers";
import { s } from "./styles";

export function CaseRow({
  c,
  result,
  busy,
  onEdit,
  onConfirm,
  onDelete,
}: {
  c: EvalCase;
  result: EvalCaseResult;
  busy?: boolean;
  onEdit: () => void;
  onConfirm: () => void;
  onDelete: () => void;
}) {
  const t = useTranslations("eval");
  return (
    <div style={s.row}>
      <span style={s.rowName}>{c.name}</span>
      {expectationKinds(c).map((k) => (
        <Badge key={k} mono>
          {k}
        </Badge>
      ))}
      <Badge color={c.status === "confirmed" ? "var(--ok)" : "var(--warn)"} bg="transparent">
        {t(`caseStatus.${c.status}`)}
      </Badge>
      <span style={s.spacer} />
      <span style={s.result}>{t(resultKey(result))}</span>
      {c.status === "draft" && (
        <Button kind="secondary" size="sm" icon="Check" disabled={busy} onClick={onConfirm}>
          {t("evalsTab.confirm")}
        </Button>
      )}
      <Button kind="ghost" size="sm" icon="Edit" onClick={onEdit}>
        {t("evalsTab.edit")}
      </Button>
      <Button kind="ghost" size="sm" icon="Trash" disabled={busy} onClick={onDelete}>
        {t("evalsTab.delete")}
      </Button>
    </div>
  );
}
