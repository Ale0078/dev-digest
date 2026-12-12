/* EvalCaseEditor — create (?case=new) or edit (?case=<id>) one eval case.
   Existing cases show the frozen diff and PR text read-only; name, expectations
   (JSON) and notes are editable. Save stays disabled while the JSON is invalid
   (AC-14). Diff, PR text and expectations are plain text only (AC-24). The
   drafts are initialised once from the server, never re-synced. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, ErrorState, Skeleton, Textarea, TextInput } from "@devdigest/ui";
import type { EvalCase } from "@devdigest/shared";
import { parseExpectationsText } from "@/lib/eval";
import { useCreateEvalCase, useEvalCase, useUpdateEvalCase } from "@/lib/hooks/eval";
import { NEW_EXPECTATIONS_TEXT, errorTarget } from "./helpers";
import { s } from "./styles";

export function EvalCaseEditor({
  agentId,
  caseId,
  onClose,
}: {
  agentId: string;
  caseId: string;
  onClose: () => void;
}) {
  const t = useTranslations("eval");
  const isNew = caseId === "new";
  const existing = useEvalCase(isNew ? null : caseId);

  const back = (
    <Button kind="ghost" size="sm" onClick={onClose}>
      {t("caseEditor.back")}
    </Button>
  );

  if (!isNew && existing.isLoading) return <Skeleton height={240} />;
  if (!isNew && (existing.isError || !existing.data)) {
    return (
      <div style={s.wrap}>
        {back}
        <ErrorState
          title={t("caseEditor.loadFailed")}
          body={existing.error instanceof Error ? existing.error.message : undefined}
          onRetry={() => existing.refetch()}
        />
      </div>
    );
  }

  return (
    <div style={s.wrap}>
      {back}
      <CaseForm key={caseId} agentId={agentId} existing={existing.data ?? null} onClose={onClose} />
    </div>
  );
}

function CaseForm({
  agentId,
  existing,
  onClose,
}: {
  agentId: string;
  existing: EvalCase | null;
  onClose: () => void;
}) {
  const t = useTranslations("eval");
  const create = useCreateEvalCase(agentId);
  const update = useUpdateEvalCase();
  const [name, setName] = React.useState(existing?.name ?? "");
  const [diff, setDiff] = React.useState("");
  const [prTitle, setPrTitle] = React.useState("");
  const [prBody, setPrBody] = React.useState("");
  const [expText, setExpText] = React.useState(
    existing ? JSON.stringify(existing.expectations, null, 2) : NEW_EXPECTATIONS_TEXT,
  );
  const [notes, setNotes] = React.useState(existing?.notes ?? "");
  const [err, setErr] = React.useState<{ target: "diff" | "expectations"; message: string } | null>(null);

  const parsed = parseExpectationsText(expText);
  const pending = create.isPending || update.isPending;
  const canSave = parsed.ok && name.trim().length > 0 && !pending && (!!existing || diff.trim().length > 0);

  const save = async () => {
    if (!parsed.ok) return;
    setErr(null);
    try {
      if (existing) {
        await update.mutateAsync({
          id: existing.id,
          name: name.trim(),
          expectations: parsed.value,
          notes: notes.trim() || null,
        });
      } else {
        await create.mutateAsync({
          name: name.trim(),
          input_diff: diff,
          pr_title: prTitle,
          pr_body: prBody,
          expectations: parsed.value,
          notes: notes.trim() || null,
        });
      }
      onClose();
    } catch (e) {
      const target = errorTarget(e);
      setErr({ ...target, message: target.message || t("caseEditor.saveFailed") });
    }
  };

  return (
    <>
      <div style={s.header}>
        <h2 style={s.h2}>
          {existing ? t("caseEditor.editTitle", { name: existing.name }) : t("caseEditor.newTitle")}
        </h2>
      </div>

      <label style={s.field}>
        <span style={s.label}>{t("caseEditor.nameLabel")}</span>
        <TextInput value={name} onChange={setName} aria-label={t("caseEditor.nameLabel")} />
      </label>

      <div style={s.field}>
        <span style={s.label}>{t("caseEditor.diffLabel")}</span>
        {existing ? (
          <pre className="mono" style={s.pre}>
            {existing.input_diff}
          </pre>
        ) : (
          <div role="group" aria-label={t("caseEditor.diffLabel")}>
            <Textarea
              mono
              rows={10}
              value={diff}
              onChange={setDiff}
              placeholder={t("caseEditor.diffPlaceholder")}
            />
          </div>
        )}
        {err?.target === "diff" && (
          <div role="alert" style={s.bad}>
            {err.message}
          </div>
        )}
      </div>

      <div style={s.field}>
        <span style={s.label}>{t("caseEditor.prTitleLabel")}</span>
        {existing ? (
          <pre style={s.pre}>{existing.pr_title}</pre>
        ) : (
          <TextInput value={prTitle} onChange={setPrTitle} aria-label={t("caseEditor.prTitleLabel")} />
        )}
      </div>

      <div style={s.field}>
        <span style={s.label}>{t("caseEditor.prBodyLabel")}</span>
        {existing ? (
          <pre style={s.pre}>{existing.pr_body}</pre>
        ) : (
          <div role="group" aria-label={t("caseEditor.prBodyLabel")}>
            <Textarea rows={4} value={prBody} onChange={setPrBody} />
          </div>
        )}
      </div>

      <div style={s.field}>
        <span style={s.label}>{t("caseEditor.expectationsLabel")}</span>
        <div role="group" aria-label={t("caseEditor.expectationsLabel")}>
          <Textarea mono rows={9} value={expText} onChange={setExpText} />
        </div>
        {parsed.ok ? (
          <span style={s.ok}>{t("caseEditor.validJson")}</span>
        ) : (
          <>
            <span style={s.bad}>{t("caseEditor.invalidJson")}</span>
            <div role="alert" style={s.bad}>
              {parsed.path
                ? t("caseEditor.schemaError", { message: parsed.message, path: parsed.path })
                : t("caseEditor.schemaErrorNoPath", { message: parsed.message })}
            </div>
          </>
        )}
        {err?.target === "expectations" && (
          <div role="alert" style={s.bad}>
            {err.message}
          </div>
        )}
      </div>

      <div style={s.field}>
        <span style={s.label}>{t("caseEditor.notesLabel")}</span>
        <div role="group" aria-label={t("caseEditor.notesLabel")}>
          <Textarea rows={3} value={notes} onChange={setNotes} />
        </div>
      </div>

      <div style={s.footer}>
        <Button kind="primary" disabled={!canSave} loading={pending} onClick={save}>
          {pending ? t("caseEditor.saving") : t("caseEditor.save")}
        </Button>
      </div>
    </>
  );
}
