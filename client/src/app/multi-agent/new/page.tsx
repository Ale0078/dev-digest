/* Multi-Agent Review — Configure run (/multi-agent/new?pr=<prId>). Thin entry; the view lives in
   _components/ConfigureRun. */
"use client";

import { useTranslations } from "next-intl";
import { AppShell } from "@/components/app-shell";
import { ConfigureRun } from "../_components/ConfigureRun";

export default function MultiAgentConfigurePage() {
  const t = useTranslations("runs");
  return (
    <AppShell crumb={[{ label: t("page.crumb"), href: "/multi-agent" }, { label: t("configure.crumb") }]}>
      <ConfigureRun />
    </AppShell>
  );
}
