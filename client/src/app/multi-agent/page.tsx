/* Multi-Agent Review — recent multi-runs of the active repo (/multi-agent). Thin entry; the view
   lives in _components/RecentRuns. Starting a run goes to /multi-agent/new. */
"use client";

import { useTranslations } from "next-intl";
import { AppShell } from "@/components/app-shell";
import { RecentRuns } from "./_components/RecentRuns";

export default function MultiAgentListPage() {
  const t = useTranslations("runs");
  return (
    <AppShell crumb={[{ label: t("page.crumb") }]}>
      <RecentRuns />
    </AppShell>
  );
}
