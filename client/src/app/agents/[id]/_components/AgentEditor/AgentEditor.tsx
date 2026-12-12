/* AgentEditor — agent editor tabs: Config (model + system prompt), Skills
   (linked skills, order, per-agent enable), Context (project documents) and Evals (eval cases + runs). Later milestones add
   Stats/CI. Tab state lives in ?tab=. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Tabs } from "@devdigest/ui";
import type { Agent } from "@devdigest/shared";
import { ConfigTab } from "./_components/ConfigTab";
import { SkillsTab } from "./_components/SkillsTab";
import { ContextTab } from "./_components/ContextTab";
import { EvalsTab } from "./_components/EvalsTab";
import { EvalCaseEditor } from "./_components/EvalCaseEditor";
import { TABS } from "./constants";
import { s } from "./styles";

export function AgentEditor({
  agent,
  tab,
  onTab,
  caseId = null,
  onCase,
}: {
  agent: Agent;
  tab: string;
  onTab: (t: string) => void;
  /** Selected eval case from `?case=` (an id or "new"); null shows the case list. */
  caseId?: string | null;
  onCase?: (id: string | null) => void;
}) {
  const t = useTranslations("agents");
  const tabs = TABS.map((tb) => ({ key: tb.key, label: t(tb.labelKey), icon: tb.icon }));
  return (
    <div style={s.wrap}>
      <div style={s.tabsBar}>
        <Tabs tabs={tabs} value={tab} onChange={onTab} pad="0 24px" />
      </div>
      <div style={s.body}>
        {tab === "evals" ? (
          <>
            <EvalsTab agent={agent} onOpenCase={(id) => onCase?.(id)} />
            {caseId && (
              <EvalCaseEditor agentId={agent.id} agentName={agent.name} caseId={caseId} onClose={() => onCase?.(null)} />
            )}
          </>
        ) : tab === "skills" ? (
          <SkillsTab agent={agent} />
        ) : tab === "context" ? (
          <ContextTab agent={agent} />
        ) : (
          <ConfigTab agent={agent} />
        )}
      </div>
    </div>
  );
}
