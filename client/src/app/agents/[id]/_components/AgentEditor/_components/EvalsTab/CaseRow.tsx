/* CaseRow — one eval case: status icon, name, "expected N, got M", kind badges, status,
   severity · category chip and actions. Every value is plain text (AC-24); status and
   result are words, not colour only. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, Icon } from "@devdigest/ui";
import type { EvalCase, EvalCaseResult } from "@devdigest/shared";
import { expectationKinds, headlineExpectation, type CaseRunResult } from "@/lib/eval";
import { RESULT_ICON, resultKey } from "./helpers";
import { s } from "./styles";

export function CaseRow({
  c,
  result,
  run,
  busy,
  onEdit,
  onConfirm,
  onDelete,
}: {
  c: EvalCase;
  result: EvalCaseResult;
  /** Outcome of this case in the latest done run, when known. */
  run?: CaseRunResult | null;
  busy?: boolean;
  onEdit: () => void;
  onConfirm: () => void;
  onDelete: () => void;
}) {
  const t = useTranslations("eval");
  const mark = RESULT_ICON[result];
  const StatusIcon = Icon[mark.icon];
  const headline = headlineExpectation(c);
  return (
    <div style={s.row}>
      <StatusIcon size={18} style={{ color: mark.color }} aria-hidden />
      <div style={s.rowMain}>
        <span className="mono" style={s.rowName}>
          {c.name}
        </span>
        <div style={s.result}>
          <span>{t(resultKey(result))}</span>
          {run && <span>{` · ${t("evalsTab.expectedGot", { expected: run.expected, got: run.got })}`}</span>}
        </div>
      </div>
      <div style={s.rowRight}>
        {expectationKinds(c).map((k) => (
          <Badge key={k} mono>
            {k}
          </Badge>
        ))}
        <Badge color={c.status === "confirmed" ? "var(--ok)" : "var(--warn)"} bg="transparent">
          {t(`caseStatus.${c.status}`)}
        </Badge>
        {headline && (
          <Badge mono>
            {headline.category ? `${headline.severity} · ${headline.category}` : headline.severity}
          </Badge>
        )}
        {c.status === "draft" && (
          <Button kind="secondary" size="sm" icon="Check" disabled={busy} onClick={onConfirm}>
            {t("evalsTab.confirm")}
          </Button>
        )}
        <Button
          kind="tertiary"
          size="sm"
          icon="Edit"
          aria-label={t("evalsTab.editCase", { name: c.name })}
          title={t("evalsTab.editCase", { name: c.name })}
          onClick={onEdit}
        />
        <Button
          kind="tertiary"
          size="sm"
          icon="Trash"
          aria-label={t("evalsTab.deleteCase", { name: c.name })}
          title={t("evalsTab.deleteCase", { name: c.name })}
          disabled={busy}
          onClick={onDelete}
        />
      </div>
    </div>
  );
}
