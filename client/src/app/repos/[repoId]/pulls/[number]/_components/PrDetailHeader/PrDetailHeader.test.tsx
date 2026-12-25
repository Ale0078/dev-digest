import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import runs from "../../../../../../../../messages/en/runs.json";
import type { PrDetail } from "@/lib/types";
import { PrDetailHeader } from "./PrDetailHeader";

afterEach(cleanup);

const pr = { number: 4, title: "feat", author: "a", branch: "b", base: "main", additions: 1, deletions: 0, status: "open", files_count: 1 } as unknown as PrDetail;

const renderHeader = (lastMultiRunHref?: string | null) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ runs }}>
      <PrDetailHeader pr={pr} prId={null} tab="overview" findingsCount={0} lastMultiRunHref={lastMultiRunHref} onSetTab={() => {}} onRunStart={() => {}} onRunsStarted={() => {}} />
    </NextIntlClientProvider>,
  );

describe("PrDetailHeader", () => {
  it("SPEC-04 links to the PR's last multi-agent run when there is one", () => {
    renderHeader("/multi-agent/m1");
    // Expected: a link to the results page of the last multi-run.
    expect(screen.getByRole("link", { name: "Last multi-agent run" })).toHaveAttribute("href", "/multi-agent/m1");
  });

  it("SPEC-04 hides the link when the PR has no multi-agent run", () => {
    renderHeader(null);
    // Expected: no link.
    expect(screen.queryByRole("link", { name: "Last multi-agent run" })).not.toBeInTheDocument();
  });
});
