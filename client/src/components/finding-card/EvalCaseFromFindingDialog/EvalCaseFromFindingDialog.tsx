/* EvalCaseFromFindingDialog — preview before a finding becomes an eval case (AC-3).
   Editable name; kind, file, lines and agent are shown as text. Everything that
   comes from the finding is rendered as plain text (AC-24). A server 409/422
   message is shown inside the dialog. */
"use client";

import React from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { Button, Modal, TextInput } from "@devdigest/ui";
import type { FindingRecord } from "@devdigest/shared";
import { useCreateEvalCaseFromFinding } from "@/lib/hooks/eval";
import { lineLabel } from "../FindingCard/helpers";
import { kindFor, type EvalOwner } from "./helpers";

export function EvalCaseFromFindingDialog({
  f,
  owner,
  onClose,
}: {
  f: FindingRecord;
  owner: EvalOwner;
  onClose: () => void;
}) {
  const t = useTranslations("prReview");
  const create = useCreateEvalCaseFromFinding();
  const [name, setName] = React.useState(f.title);
  const [error, setError] = React.useState<string | null>(null);
  const kind = kindFor(f);

  const save = async () => {
    setError(null);
    try {
      await create.mutateAsync({ findingId: f.id, name: name.trim() });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("evalCase.failed"));
    }
  };

  // Portaled to <body>: the Modal renders inline, and a muted FindingCard ancestor
  // (opacity 0.6) would otherwise make the whole dialog translucent.
  if (typeof document === "undefined") return null;
  return createPortal(
    <Modal
      width={520}
      title={t("evalCase.dialogTitle")}
      subtitle={t("evalCase.dialogSubtitle")}
      onClose={onClose}
      footer={
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <Button kind="ghost" onClick={onClose}>
            {t("finding.cancel")}
          </Button>
          <Button kind="primary" loading={create.isPending} disabled={!name.trim() || create.isPending} onClick={save}>
            {t("evalCase.save")}
          </Button>
        </div>
      }
    >
      <div style={{ padding: "18px 24px", display: "grid", gap: 14, fontSize: 13 }}>
        <label style={{ display: "grid", gap: 6, fontWeight: 600, color: "var(--text-secondary)" }}>
          {t("evalCase.nameLabel")}
          <TextInput value={name} onChange={setName} aria-label={t("evalCase.nameLabel")} />
        </label>
        <dl style={{ display: "grid", gridTemplateColumns: "100px 1fr", gap: "8px 12px", margin: 0 }}>
          <dt style={{ color: "var(--text-muted)" }}>{t("evalCase.kindLabel")}</dt>
          <dd style={{ margin: 0 }} className="mono">
            {kind}
          </dd>
          <dt style={{ color: "var(--text-muted)" }}>{t("evalCase.fileLabel")}</dt>
          <dd style={{ margin: 0 }} className="mono">
            {f.file}
          </dd>
          <dt style={{ color: "var(--text-muted)" }}>{t("evalCase.linesLabel")}</dt>
          <dd style={{ margin: 0 }} className="mono">
            {lineLabel(f)}
          </dd>
          <dt style={{ color: "var(--text-muted)" }}>{t("evalCase.agentLabel")}</dt>
          <dd style={{ margin: 0 }}>{owner.agentName}</dd>
        </dl>
        {error && (
          <div role="alert" style={{ color: "var(--crit)" }}>
            {error}
          </div>
        )}
      </div>
    </Modal>,
    document.body,
  );
}
