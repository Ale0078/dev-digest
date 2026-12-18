/* EvalCaseEditor — create (?case=new) or edit (?case=<id>) one eval case, as a modal over the
   Evals tab. The form (CaseForm) is initialised once from the server and never re-synced.
   Portaled to <body>: the kit Modal renders inline. */
"use client";

import React from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { ErrorState, Modal, Skeleton } from "@devdigest/ui";
import { useEvalCase } from "@/lib/hooks/eval";
import { CaseForm } from "./CaseForm";
import { s } from "./styles";

export function EvalCaseEditor({
  agentId,
  agentName,
  caseId,
  onClose,
}: {
  agentId: string;
  agentName: string;
  caseId: string;
  onClose: () => void;
}) {
  const t = useTranslations("eval");
  const isNew = caseId === "new";
  const existing = useEvalCase(isNew ? null : caseId);
  const failed = !isNew && !existing.isLoading && (existing.isError || !existing.data);

  const title = isNew
    ? t("caseEditor.newTitle")
    : existing.data
      ? t("caseEditor.editTitle", { name: existing.data.name })
      : t("caseEditor.loading");

  if (typeof document === "undefined") return null;
  return createPortal(
    <Modal
      width={1100}
      title={title}
      subtitle={t("caseEditor.subtitle", { agent: agentName })}
      onClose={onClose}
    >
      {!isNew && existing.isLoading ? (
        <div style={s.modalBody}>
          <Skeleton height={240} />
        </div>
      ) : failed ? (
        <div style={s.modalBody}>
          <ErrorState
            title={t("caseEditor.loadFailed")}
            body={existing.error instanceof Error ? existing.error.message : undefined}
            onRetry={() => existing.refetch()}
          />
        </div>
      ) : (
        <CaseForm key={caseId} agentId={agentId} existing={existing.data ?? null} onClose={onClose} />
      )}
    </Modal>,
    document.body,
  );
}
