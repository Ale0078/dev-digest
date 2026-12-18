/* AgentColumns — one compact column per lane (Columns view). */
"use client";

import { useTranslations } from "next-intl";
import { Icon, SEV, type Severity } from "@devdigest/ui";
import { lineLabel } from "@/components/finding-card/FindingCard/helpers";
import { laneStatus, laneTone, type Lane } from "../../helpers";
import { LaneHeader } from "../LaneHeader";
import { s } from "./styles";

export function AgentColumns({ lanes, onViewTrace }: { lanes: Lane[]; onViewTrace: (runId: string) => void }) {
  const t = useTranslations("runs");
  return (
    <div style={s.grid(lanes.length)}>
      {lanes.map((lane, i) => {
        const status = laneStatus(lane.run);
        const tone = laneTone(lane.run.agent_name, i);
        return (
          <section key={lane.run.run_id} style={s.column(tone.color)}>
            <div style={s.head}>
              <LaneHeader lane={lane} tone={tone} />
            </div>
            <div style={s.list}>
              {status === "running" && <div style={s.muted}>{t("page.running")}</div>}
              {status === "done" && lane.findings.length === 0 && <div style={s.muted}>{t("column.noFindings")}</div>}
              {status === "done" &&
                lane.findings.map((f) => {
                  const sev = SEV[f.severity as Severity] ?? SEV.INFO;
                  const I = Icon[sev.icon];
                  return (
                    <div key={f.id} style={s.card(sev.c)}>
                      <div style={s.titleRow}>
                        <I size={13} style={{ color: sev.c, flexShrink: 0, marginTop: 2 }} aria-hidden />
                        {/* WCAG: severity is never colour/icon alone — the label stays for assistive tech. */}
                        <span style={s.srOnly}>{f.severity}</span>
                        <span style={s.title}>{f.title}</span>
                      </div>
                      <div className="mono" style={s.loc}>
                        {f.file}:{lineLabel(f)}
                      </div>
                    </div>
                  );
                })}
            </div>
            <div style={s.footer}>
              <button type="button" className="mono" style={s.trace} onClick={() => onViewTrace(lane.run.run_id)}>
                {t("viewTrace")}
              </button>
              <span style={s.count}>{t("column.findingsCount", { count: lane.findings.length })}</span>
            </div>
          </section>
        );
      })}
    </div>
  );
}
