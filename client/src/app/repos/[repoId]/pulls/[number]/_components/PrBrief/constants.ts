import { SEV, type IconName } from "@devdigest/ui";
import type { RiskSeverity, BriefInputKind } from "@devdigest/shared";

/** Risk severity → the shared severity colours and icons (high = critical, medium = warning, low = suggestion). */
export const SEVERITY_META: Record<RiskSeverity, { color: string; icon: IconName }> = {
  high: { color: SEV.CRITICAL.c, icon: SEV.CRITICAL.icon },
  medium: { color: SEV.WARNING.c, icon: SEV.WARNING.icon },
  low: { color: SEV.SUGGESTION.c, icon: SEV.SUGGESTION.icon },
};

/** Input kinds that can occur many times, so their reference is needed to tell entries apart. */
export const KINDS_WITH_REF: ReadonlySet<BriefInputKind> = new Set<BriefInputKind>(["linked_issue", "project_doc"]);

/** Feature id the brief's model is configured under (Settings → Models). */
export const BRIEF_FEATURE_ID = "risk_brief";
