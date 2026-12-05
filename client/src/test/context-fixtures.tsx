/* Test-only fixtures + an intl render helper for the Project Context screens. */
import React from "react";
import { render, type RenderResult } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { SpecFile } from "@devdigest/shared";
import context from "../../messages/en/context.json";
import agents from "../../messages/en/agents.json";
import skills from "../../messages/en/skills.json";
import runs from "../../messages/en/runs.json";
import { ToastProvider } from "../lib/toast";

export function makeFile(path: string, over: Partial<SpecFile> = {}): SpecFile {
  return { path, type: "specs", tokens: 100, readable: true, used_by: 0, size: 400, ...over };
}

function Providers({ children }: { children: React.ReactNode }) {
  return (
    <NextIntlClientProvider locale="en" messages={{ context, agents, skills, runs }}>
      <ToastProvider>{children}</ToastProvider>
    </NextIntlClientProvider>
  );
}

/** `wrapper` (not inline JSX) so `rerender` keeps the providers. */
export function renderWithIntl(ui: React.ReactElement): RenderResult {
  return render(ui, { wrapper: Providers });
}
