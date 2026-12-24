/* FailOnField — the "Fail CI on" gate (moved here from the Config tab). Saves on change
   without any GitHub call (AC-60); with an installation it notes when the change applies (AC-61). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { FormField, SelectInput } from "@devdigest/ui";
import type { Agent, CiFailOn } from "@devdigest/shared";
import { CI_FAIL_ON_VALUES } from "@/lib/ci";
import { useUpdateAgent } from "@/lib/hooks/agents";

export function FailOnField({ agent, installationCount }: { agent: Agent; installationCount: number }) {
  const t = useTranslations("ci");
  const update = useUpdateAgent();
  const [saved, setSaved] = React.useState(false);
  const value = update.isPending ? (update.variables?.patch.ci_fail_on ?? agent.ci_fail_on) : agent.ci_fail_on;
  const options = CI_FAIL_ON_VALUES.map((v) => ({ value: v, label: t(`ciTab.failOn.options.${v}`) }));
  return (
    <FormField label={t("ciTab.failOn.label")} hint={t("ciTab.failOn.hint")}>
      <div role="group" aria-label={t("ciTab.failOn.label")} style={{ maxWidth: 420 }}>
        <SelectInput
          value={value}
          options={options}
          onChange={(v) =>
            update.mutate(
              { id: agent.id, patch: { ci_fail_on: v as CiFailOn } },
              { onSuccess: () => setSaved(true) },
            )
          }
        />
      </div>
      {saved && installationCount > 0 && (
        <div role="status" style={{ fontSize: 12.5, color: "var(--warn)", marginTop: 8 }}>
          {t("ciTab.failOn.appliesNotice")}
        </div>
      )}
    </FormField>
  );
}
