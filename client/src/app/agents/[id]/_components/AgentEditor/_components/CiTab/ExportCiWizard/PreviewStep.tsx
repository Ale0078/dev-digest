"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, Skeleton, Textarea } from "@devdigest/ui";
import type { CiFile } from "@devdigest/shared";
import type { YamlCheck } from "@/lib/ci";
import { previewText } from "./helpers";
import { s } from "./styles";

export type PreviewState =
  | { kind: "loading" }
  | { kind: "runner_unavailable" }
  | { kind: "error"; message: string }
  | { kind: "ready"; files: readonly CiFile[] };

export function PreviewStep({
  state,
  selectedPath,
  onSelect,
  workflowText,
  onWorkflowText,
  yaml,
  onRetry,
  replacesEdits,
}: {
  state: PreviewState;
  selectedPath: string | null;
  onSelect: (path: string) => void;
  /** Current workflow text (edited or generated). */
  workflowText: string;
  onWorkflowText: (text: string) => void;
  yaml: YamlCheck;
  onRetry: () => void;
  /** Opened for an existing installation: the workflow is regenerated (CR-8). */
  replacesEdits: boolean;
}) {
  const t = useTranslations("ci");

  if (state.kind === "loading") {
    return (
      <div role="status" aria-label={t("exportWizard.generating")} style={s.section}>
        <div style={s.label}>{t("exportWizard.generating")}</div>
        <Skeleton height={20} />
        <Skeleton height={20} />
        <Skeleton height={20} />
      </div>
    );
  }
  if (state.kind === "runner_unavailable") {
    return (
      <div role="alert" style={s.errorBox}>
        <strong>{t("exportWizard.runnerMissing")}</strong>
        <span style={s.hint}>{t("exportWizard.runnerMissingHint")}</span>
      </div>
    );
  }
  if (state.kind === "error") {
    return (
      <div role="alert" style={s.errorBox}>
        <strong>{t("exportWizard.previewFailed")}</strong>
        <span>{state.message}</span>
        <div style={s.errorActions}>
          <Button kind="secondary" size="sm" icon="RefreshCw" onClick={onRetry}>
            {t("exportWizard.retry")}
          </Button>
        </div>
      </div>
    );
  }

  const files = state.files;
  const selected = files.find((f) => f.path === selectedPath) ?? files.find((f) => f.editable) ?? files[0];
  const shown = selected && !selected.editable ? previewText(selected.contents) : null;
  return (
    <div style={s.section}>
      {replacesEdits && (
        <div role="note" style={s.hint}>
          {t("exportWizard.regenerateNotice")}
        </div>
      )}
      <div style={s.label}>{t("exportWizard.filesToCreate")}</div>
      <div style={s.files}>
        <ul style={{ ...s.fileList, listStyle: "none", margin: 0, padding: 0 }}>
          {files.map((f) => {
            const on = f.path === selected?.path;
            return (
              <li key={f.path}>
                <button
                  type="button"
                  className="mono"
                  aria-pressed={on}
                  style={{ ...s.fileBtn, ...(on ? s.fileBtnOn : {}), width: "100%" }}
                  onClick={() => onSelect(f.path)}
                >
                  <span style={{ flex: 1 }}>{f.path}</span>
                  {f.editable && <Badge color="var(--accent)" bg="var(--accent-bg)">{t("exportWizard.editable")}</Badge>}
                </button>
              </li>
            );
          })}
        </ul>
        <div style={s.section}>
          {selected?.editable ? (
            <>
              <div role="group" aria-label={t("exportWizard.workflowEditor")}>
                <Textarea value={workflowText} onChange={onWorkflowText} rows={16} mono />
              </div>
              {!yaml.ok && (
                <div role="alert" style={s.error}>
                  {t("exportWizard.yamlError", { line: yaml.line, message: yaml.message })}
                </div>
              )}
            </>
          ) : (
            selected &&
            shown && (
              <div role="group" aria-label={t("exportWizard.fileContents", { path: selected.path })}>
                <pre className="mono" style={s.pre}>
                  {shown.text}
                </pre>
                {shown.rest > 0 && <div style={s.hint}>{t("exportWizard.truncated", { count: shown.rest })}</div>}
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
}
