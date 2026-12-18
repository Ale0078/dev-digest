/* Test-only fixtures + an intl render helper for the Export-to-CI screens. */
import React from "react";
import { render, type RenderResult } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { CiInstallation, CiRunListItem } from "@devdigest/shared";
import ci from "../../messages/en/ci.json";
import agents from "../../messages/en/agents.json";
import shell from "../../messages/en/shell.json";
import { ToastProvider } from "../lib/toast";

export function makeRun(over: Partial<CiRunListItem> = {}): CiRunListItem {
  return {
    id: "run1",
    ran_at: "2026-12-18T10:00:00.000Z",
    repo: "acme/payments-api",
    pr_number: 5,
    pr_url: "https://github.com/acme/payments-api/pull/5",
    agent_id: "ag1",
    agent_name: "Security Reviewer",
    verdict: "request_changes",
    findings_count: 3,
    cost_usd: 0.0142,
    duration_ms: 65_000,
    status: "done",
    error: null,
    actions_url: "https://github.com/acme/payments-api/actions/runs/101",
    github_run_id: 101,
    run_attempt: 1,
    ...over,
  };
}

export function makeInstallation(over: Partial<CiInstallation> = {}): CiInstallation {
  return {
    id: "inst1",
    agent_id: "ag1",
    repo: "acme/payments-api",
    slug: "security-reviewer",
    target_type: "gha",
    installed_at: "2026-12-10T09:00:00.000Z",
    pr_url: "https://github.com/acme/payments-api/pull/9",
    ci_fail_on: "critical",
    triggers: ["opened", "synchronize"],
    post_as: "github_review",
    last_synced_at: null,
    last_error: null,
    ...over,
  };
}

/** Providers go through `wrapper`, so `rerender(ui)` keeps them. */
export function renderWithIntl(ui: React.ReactElement): RenderResult {
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <NextIntlClientProvider locale="en" messages={{ ci, agents, shell }}>
      <ToastProvider>{children}</ToastProvider>
    </NextIntlClientProvider>
  );
  return render(ui, { wrapper });
}
