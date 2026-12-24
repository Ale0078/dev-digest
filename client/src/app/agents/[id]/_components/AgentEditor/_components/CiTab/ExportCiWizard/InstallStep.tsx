"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Badge, Button } from "@devdigest/ui";
import { ApiError } from "@/lib/api";
import { githubErrorDetails, wizardErrorKind } from "@/lib/ci";
import { safeHref } from "@/components/ci/CiRunsTable/helpers";
import { s } from "./styles";

export type InstallMethod = "pr" | "zip";
export type InstallDone = { kind: "pr"; prUrl: string | null } | { kind: "zip" };

export function InstallStep({
  repo,
  fileCount,
  method,
  onMethod,
  done,
  error,
  pending,
  onRetry,
  onUseZip,
}: {
  repo: string;
  fileCount: number;
  method: InstallMethod;
  onMethod: (m: InstallMethod) => void;
  done: InstallDone | null;
  error: Error | null;
  pending: boolean;
  onRetry: () => void;
  onUseZip: () => void;
}) {
  const t = useTranslations("ci");

  if (done) {
    const prHref = done.kind === "pr" ? safeHref(done.prUrl) : null;
    return (
      <div style={s.done}>
        <div style={{ fontSize: 15, fontWeight: 700 }}>{t("exportWizard.doneTitle")}</div>
        {done.kind === "pr" ? (
          prHref && (
            <a href={prHref} target="_blank" rel="noopener noreferrer" style={s.link}>
              {t("exportWizard.openPr")}
            </a>
          )
        ) : (
          <div>{t("exportWizard.zipDone", { repo })}</div>
        )}
        <div style={s.label}>{t("exportWizard.checklistTitle")}</div>
        <ul style={s.checklist}>
          <li>{t("exportWizard.checklistSecret")}</li>
          <li>{t("exportWizard.checklistMerge")}</li>
          <li>{t("exportWizard.checklistProtect")}</li>
        </ul>
      </div>
    );
  }

  const choose = (m: InstallMethod, title: string, body: string, recommended: boolean) => (
    <button
      type="button"
      role="radio"
      aria-checked={method === m}
      disabled={pending}
      style={{ ...s.card, ...(method === m ? s.cardOn : {}) }}
      onClick={() => onMethod(m)}
    >
      <span style={s.cardHead}>
        {title}
        {recommended && (
          <Badge color="var(--accent)" bg="var(--accent-bg)">
            {t("exportWizard.recommended")}
          </Badge>
        )}
      </span>
      <span style={s.cardDesc}>{body}</span>
    </button>
  );

  return (
    <>
      <div role="radiogroup" aria-label={t("exportWizard.installOptions")} style={s.targets}>
        {choose("pr", t("exportWizard.installCardTitle"), t("exportWizard.installCardBody", { repo }), true)}
        {choose("zip", t("exportWizard.zipCardTitle"), t("exportWizard.zipCardBody", { repo }), false)}
      </div>
      <div style={s.hint}>{t("exportWizard.fileCount", { count: fileCount })}</div>
      {error && <InstallError error={error} onRetry={onRetry} onUseZip={onUseZip} canZip={method === "pr"} />}
    </>
  );
}

function InstallError({
  error,
  onRetry,
  onUseZip,
  canZip,
}: {
  error: Error;
  onRetry: () => void;
  onUseZip: () => void;
  canZip: boolean;
}) {
  const t = useTranslations("ci");
  const code = error instanceof ApiError ? error.code : undefined;
  const kind = wizardErrorKind(code);
  const retry = (
    <Button kind="secondary" size="sm" icon="RefreshCw" onClick={onRetry}>
      {t("exportWizard.retry")}
    </Button>
  );

  if (kind === "token_missing") {
    return (
      <div role="alert" style={s.errorBox}>
        <strong>{t("exportWizard.tokenMissing")}</strong>
        <Link href="/settings/api-keys" style={s.link}>
          {t("exportWizard.settingsLink")}
        </Link>
      </div>
    );
  }
  if (kind === "workflow_scope") {
    return (
      <div role="alert" style={s.errorBox}>
        <span>{t("exportWizard.workflowScope")}</span>
        <div style={s.errorActions}>
          {retry}
          {canZip && (
            <Button kind="secondary" size="sm" icon="Upload" onClick={onUseZip}>
              {t("exportWizard.useZip")}
            </Button>
          )}
        </div>
      </div>
    );
  }
  const gh = kind === "github" ? githubErrorDetails(error instanceof ApiError ? error.details : undefined) : null;
  const text = gh
    ? gh.status != null
      ? t("exportWizard.githubError", { status: gh.status, message: gh.message })
      : t("exportWizard.githubErrorNoStatus", { message: gh.message })
    : error.message;
  return (
    <div role="alert" style={s.errorBox}>
      <span>{text}</span>
      <div style={s.errorActions}>{retry}</div>
    </div>
  );
}
