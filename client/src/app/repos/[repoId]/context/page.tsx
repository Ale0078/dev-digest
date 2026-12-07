/* Project Context — /repos/:repoId/context. Browse the Markdown documents the
   server found in the cloned repo and preview them; attaching happens on an
   agent's or a skill's Context tab. */
"use client";

import React from "react";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { AppShell } from "@/components/app-shell";
import { RepoNotFound } from "@/components/repo-not-found";
import { useRepoNotFound } from "@/lib/repo-context";
import { ContextView } from "./_components/ContextView";

export default function ContextPage() {
  const t = useTranslations("context.page");
  const { repoId } = useParams<{ repoId: string }>();
  const repoNotFound = useRepoNotFound(repoId);
  const crumb = [{ label: t("crumbWorkspace") }, { label: t("crumbContext") }];

  return <AppShell crumb={crumb}>{repoNotFound ? <RepoNotFound /> : <ContextView repoId={repoId} />}</AppShell>;
}
