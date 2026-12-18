import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import type { Agent } from "@devdigest/shared";
import { renderWithIntl } from "@/test/ci-fixtures";

const update = vi.hoisted(() => ({ mutate: vi.fn() }));
vi.mock("@/lib/hooks/agents", () => ({
  useUpdateAgent: () => ({ mutate: update.mutate, isPending: false, isSuccess: false, data: undefined }),
  useProviderModels: () => ({ data: [{ id: "gpt-4.1", provider: "openai" }] }),
}));

import { ConfigTab } from "./ConfigTab";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const AGENT: Agent = {
  id: "ag1",
  name: "Security Reviewer",
  description: "d",
  provider: "openai",
  model: "gpt-4.1",
  system_prompt: "p",
  output_schema: null,
  strategy: "single-pass",
  ci_fail_on: "critical",
  repo_intel: true,
  enabled: true,
  version: 1,
};

describe("ConfigTab · CI gate moved to the CI tab", () => {
  it("renders no CI gate field (AC-59)", () => {
    renderWithIntl(<ConfigTab agent={AGENT} />);
    // Expected: the Config form still renders, without a CI gate field.
    expect(screen.getByText("Save agent")).toBeInTheDocument();
    expect(screen.queryByText("CI gate")).toBeNull();
    expect(screen.queryByText(/Block on critical/)).toBeNull();
  });

  it("does not send ci_fail_on when saving", () => {
    renderWithIntl(<ConfigTab agent={AGENT} />);
    fireEvent.click(screen.getByText("Save agent"));
    // Expected: the PATCH body carries no ci_fail_on, so Config can't overwrite the CI tab's value.
    expect(update.mutate).toHaveBeenCalledTimes(1);
    const body = update.mutate.mock.calls[0]![0] as { patch: Record<string, unknown> };
    expect(body.patch).not.toHaveProperty("ci_fail_on");
  });
});
