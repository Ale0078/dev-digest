/* CaseForm — two columns: Name + Input (Diff | PR meta) on the left, the expected output
   (JSON, with a valid/invalid badge), notes and the last-run footer on the right. Save stays
   disabled while the JSON is invalid (AC-14). Diff, PR text and expectations are plain text only
   (AC-24). Drafts are initialised once from the server (the parent keys this by case id) and
   are never re-synced. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, Tabs, Textarea, TextInput } from "@devdigest/ui";
import type { EvalCase } from "@devdigest/shared";
import { parseExpectationsText } from "@/lib/eval";
import { useCreateEvalCase, useUpdateEvalCase } from "@/lib/hooks/eval";
import { DiffView } from "./DiffView";
import { LastRunFooter } from "./LastRunFooter";
import { NEW_EXPECTATIONS_TEXT, errorTarget } from "./helpers";
import { s } from "./styles";

export function CaseForm({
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
  const [tab, setTab] = React.useState<"diff" | "prMeta">("diff");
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
      if (target.target === "diff") setTab("diff");
      setErr({ ...target, message: target.message || t("caseEditor.saveFailed") });
    }
  };

  return (
    <>
      <div style={s.scroll}>
        <div style={s.grid}>
          <div style={s.left}>
            <div style={s.field}>
              <span style={s.label}>
                {t("caseEditor.nameLabel")}{" "}
                <span aria-hidden style={{ color: "var(--crit)" }}>
                  *
                </span>
              </span>
              <TextInput value={name} onChange={setName} aria-label={t("caseEditor.nameLabel")} />
            </div>

            <div style={s.field}>
              <span style={s.label}>{t("caseEditor.inputLabel")}</span>
              <Tabs
                pad="0"
                value={tab}
                onChange={(k) => setTab(k === "prMeta" ? "prMeta" : "diff")}
                tabs={[
                  { key: "diff", label: t("caseEditor.tabDiff") },
                  { key: "prMeta", label: t("caseEditor.tabPrMeta") },
                ]}
              />
            </div>

            {tab === "diff" ? (
              <div style={s.field}>
                {existing ? (
                  <DiffView diff={existing.input_diff} />
                ) : (
                  <div role="group" aria-label={t("caseEditor.diffLabel")}>
                    <Textarea
                      mono
                      rows={12}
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
            ) : (
              <>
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
                      <Textarea rows={6} value={prBody} onChange={setPrBody} />
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          <div style={s.right}>
            <div style={s.field}>
              <div style={s.labelRow}>
                <span style={s.label}>{t("caseEditor.expectationsLabel")}</span>
                {parsed.ok ? (
                  <Badge color="var(--ok)" bg="var(--ok-bg)" icon="Check">
                    {t("caseEditor.validJson")}
                  </Badge>
                ) : (
                  <Badge color="var(--crit)" bg="var(--crit-bg)">
                    {t("caseEditor.invalidJson")}
                  </Badge>
                )}
              </div>
              <div role="group" aria-label={t("caseEditor.expectationsLabel")}>
                <Textarea mono rows={16} value={expText} onChange={setExpText} />
              </div>
              {!parsed.ok && (
                <div role="alert" style={s.bad}>
                  {parsed.path
                    ? t("caseEditor.schemaError", { message: parsed.message, path: parsed.path })
                    : t("caseEditor.schemaErrorNoPath", { message: parsed.message })}
                </div>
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

            {existing && <LastRunFooter agentId={agentId} caseId={existing.id} />}
          </div>
        </div>
      </div>
      <div style={{ ...s.footer, padding: "16px 24px", borderTop: "1px solid var(--border)", background: "var(--bg-surface)" }}>
        <Button kind="ghost" onClick={onClose}>
          {t("caseEditor.cancel")}
        </Button>
        <Button kind="primary" icon="Check" disabled={!canSave} loading={pending} onClick={save}>
          {pending ? t("caseEditor.saving") : t("caseEditor.save")}
        </Button>
      </div>
    </>
  );
}
