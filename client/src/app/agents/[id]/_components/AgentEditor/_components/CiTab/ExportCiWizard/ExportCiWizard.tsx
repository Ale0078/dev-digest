/* ExportCiWizard — Target → Configure → Preview → Install. Wizard state lives here only;
   step components render, and the validity rules come from lib/ci.ts and ./helpers.ts. */
"use client";

import React from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { Button, ExportWizardSteps, Modal } from "@devdigest/ui";
import type { Agent, CiExportInputBody, CiFile, CiPostAs, CiTrigger } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import {
  DEFAULT_POST_AS,
  DEFAULT_TRIGGERS,
  configKey,
  saveBlob,
  validateWorkflowYaml,
  wizardErrorKind,
} from "@/lib/ci";
import { useCiPreview, useExportCi, useExportCiZip } from "@/lib/hooks/ci";
import { useRepos } from "@/lib/hooks/core";
import { canContinueTarget, otherAgentNames, workflowFile } from "./helpers";
import { ConfigureStep } from "./ConfigureStep";
import { InstallStep, type InstallDone, type InstallMethod } from "./InstallStep";
import { PreviewStep, type PreviewState } from "./PreviewStep";
import { TargetStep } from "./TargetStep";
import { s } from "./styles";

export interface WizardInitial {
  repo: string;
  triggers: CiTrigger[];
  postAs: CiPostAs;
}

const STEP_KEYS = ["target", "configure", "preview", "install"] as const;
const [TARGET, CONFIGURE, PREVIEW, INSTALL] = [0, 1, 2, 3];

export function ExportCiWizard({
  agent,
  installedRepos,
  otherAgents,
  initial,
  onClose,
}: {
  agent: Agent;
  /** Repositories this agent is already installed in. */
  installedRepos: readonly string[];
  /** Other agents installed per repository (information only). */
  otherAgents: readonly { repo: string; agent_name: string | null }[];
  initial: WizardInitial | null;
  onClose: () => void;
}) {
  const t = useTranslations("ci");
  const repos = useRepos();
  const preview = useCiPreview(agent.id);
  const exportPr = useExportCi(agent.id);
  const exportZip = useExportCiZip(agent.id);

  const [step, setStep] = React.useState(TARGET);
  const [repo, setRepo] = React.useState(initial?.repo ?? "");
  const [triggers, setTriggers] = React.useState<CiTrigger[]>(initial?.triggers ?? [...DEFAULT_TRIGGERS]);
  const [postAs, setPostAs] = React.useState<CiPostAs>(initial?.postAs ?? DEFAULT_POST_AS);
  // The last preview and the Configure settings it was generated for (AC-19).
  const [generated, setGenerated] = React.useState<{ files: CiFile[]; key: string } | null>(null);
  // Manual workflow edits; null = the generated workflow is used as is.
  const [edited, setEdited] = React.useState<string | null>(null);
  const [selectedPath, setSelectedPath] = React.useState<string | null>(null);
  const [method, setMethod] = React.useState<InstallMethod>("pr");
  const [done, setDone] = React.useState<InstallDone | null>(null);
  const [confirmDiscard, setConfirmDiscard] = React.useState(false);

  const bodyRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    bodyRef.current?.focus();
  }, []);

  // Escape closes the wizard (or only the discard confirmation when it is open).
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (confirmDiscard) setConfirmDiscard(false);
      else onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [confirmDiscard, onClose]);

  const key = configKey(triggers, postAs, repo);
  const fresh = generated?.key === key;
  const files = generated?.files ?? [];
  const wf = workflowFile(files);
  const workflowText = edited ?? wf?.contents ?? "";
  const yaml = validateWorkflowYaml(workflowText);

  const openrouterOk = agent.provider === "openrouter";
  const targetOk = canContinueTarget(agent, repo);

  const runPreview = () =>
    preview.mutate(
      { repo, triggers, post_as: postAs },
      { onSuccess: (d) => setGenerated({ files: d.files, key }) },
    );

  const previewState: PreviewState = preview.isPending
    ? { kind: "loading" }
    : preview.isError && !fresh
      ? preview.error instanceof ApiError && wizardErrorKind(preview.error.code) === "runner_unavailable"
        ? { kind: "runner_unavailable" }
        : { kind: "error", message: preview.error instanceof Error ? preview.error.message : "" }
      : generated
        ? { kind: "ready", files }
        : { kind: "loading" };

  const toPreview = () => {
    setStep(PREVIEW);
    if (fresh) return;
    runPreview();
  };
  const onConfigureContinue = () => {
    if (!fresh && edited !== null) setConfirmDiscard(true);
    else toPreview();
  };
  const discardAndRegenerate = () => {
    setConfirmDiscard(false);
    setEdited(null);
    setSelectedPath(null);
    toPreview();
  };

  const installBody = (action: "open_pr" | "files"): CiExportInputBody => ({
    repo,
    target: "gha",
    action,
    post_as: postAs,
    triggers,
    ...(edited !== null ? { workflow: edited } : {}),
  });
  const installPr = () =>
    exportPr.mutate(installBody("open_pr"), { onSuccess: (r) => setDone({ kind: "pr", prUrl: r.pr_url }) });
  const installZip = () =>
    exportZip.mutate(installBody("files"), {
      onSuccess: (blob) => {
        saveBlob(blob, "devdigest-ci.zip");
        setDone({ kind: "zip" });
      },
    });
  const install = () => (method === "pr" ? installPr() : installZip());
  const useZip = () => {
    setMethod("zip");
    installZip();
  };
  const installing = exportPr.isPending || exportZip.isPending;
  const installError = method === "pr" ? exportPr.error : exportZip.error;

  const canContinue =
    step === TARGET
      ? targetOk
      : step === CONFIGURE
        ? triggers.length > 0
        : step === PREVIEW
          ? previewState.kind === "ready" && yaml.ok
          : false;

  if (typeof document === "undefined") return null;

  const footer = (
    <div style={s.footer}>
      {step > TARGET && !done && (
        <Button kind="secondary" icon="ChevronLeft" disabled={installing} onClick={() => setStep(step - 1)}>
          {t("exportWizard.back")}
        </Button>
      )}
      <span style={s.spacer} />
      {done ? (
        <Button kind="primary" onClick={onClose}>
          {t("exportWizard.done")}
        </Button>
      ) : step === INSTALL ? (
        <Button kind="primary" disabled={installing} onClick={install}>
          {installing ? t("exportWizard.installing") : t("exportWizard.install")}
        </Button>
      ) : (
        <Button
          kind="primary"
          iconRight="ArrowRight"
          disabled={!canContinue}
          onClick={() => {
            if (step === TARGET) setStep(CONFIGURE);
            else if (step === CONFIGURE) onConfigureContinue();
            else setStep(INSTALL);
          }}
        >
          {t("exportWizard.continue")}
        </Button>
      )}
    </div>
  );

  return (
    <>
      {createPortal(
        <Modal
          width={760}
          title={t("exportWizard.title")}
          subtitle={t("exportWizard.subtitle", { agentName: agent.name })}
          onClose={onClose}
          footer={footer}
        >
          <div ref={bodyRef} tabIndex={-1} style={s.body}>
            <div style={s.stepsWrap}>
              <ExportWizardSteps step={step} labels={STEP_KEYS.map((k) => t(`exportWizard.steps.${k}`))} />
            </div>
            {step === TARGET && (
              <TargetStep
                repos={repos.data ?? []}
                reposLoading={repos.isLoading}
                repo={repo}
                onRepo={setRepo}
                openrouterOk={openrouterOk}
                installedRepos={installedRepos}
                otherAgentNames={otherAgentNames(repo, otherAgents)}
              />
            )}
            {step === CONFIGURE && (
              <ConfigureStep triggers={triggers} onTriggers={setTriggers} postAs={postAs} onPostAs={setPostAs} />
            )}
            {step === PREVIEW && (
              <PreviewStep
                state={previewState}
                selectedPath={selectedPath ?? wf?.path ?? null}
                onSelect={setSelectedPath}
                workflowText={workflowText}
                onWorkflowText={(text) => setEdited(text === wf?.contents ? null : text)}
                yaml={yaml}
                onRetry={runPreview}
                replacesEdits={initial !== null}
              />
            )}
            {step === INSTALL && (
              <InstallStep
                repo={repo}
                fileCount={files.length}
                method={method}
                onMethod={setMethod}
                done={done}
                error={installError}
                pending={installing}
                onRetry={install}
                onUseZip={useZip}
              />
            )}
          </div>
        </Modal>,
        document.body,
      )}
      {confirmDiscard &&
        createPortal(
          <Modal
            width={440}
            title={t("exportWizard.discardTitle")}
            onClose={() => setConfirmDiscard(false)}
            footer={
              <div style={s.footer}>
                <span style={s.spacer} />
                <Button kind="secondary" onClick={() => setConfirmDiscard(false)}>
                  {t("exportWizard.keepEditing")}
                </Button>
                <Button kind="danger" onClick={discardAndRegenerate}>
                  {t("exportWizard.discard")}
                </Button>
              </div>
            }
          >
            <div style={{ padding: "16px 24px", fontSize: 13.5 }}>{t("exportWizard.discardBody")}</div>
          </Modal>,
          document.body,
        )}
    </>
  );
}
