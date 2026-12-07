import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import prReview from "../../../../../../../../messages/en/prReview.json";

vi.mock("../PrBrief", () => ({ PrBrief: () => <h2>PR Brief</h2> }));
vi.mock("../BlastRadiusCard", () => ({ BlastRadiusCard: () => <h2>Blast radius</h2> }));

import { OverviewTab } from "./OverviewTab";

afterEach(cleanup);

describe("OverviewTab", () => {
  it("shows the PR Brief section above the description", () => {
    render(
      <NextIntlClientProvider locale="en" messages={{ prReview }}>
        <OverviewTab
          prId="p1"
          prBody="Adds rate limiting."
          repoId="r1"
          repoFullName="acme/api"
          headSha="abc"
          onOpenInDiff={vi.fn()}
        />
      </NextIntlClientProvider>,
    );
    const brief = screen.getByText("PR Brief");
    const description = screen.getByText("Description");
    expect(brief.compareDocumentPosition(description) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText("Adds rate limiting.")).toBeInTheDocument();
  });
});
