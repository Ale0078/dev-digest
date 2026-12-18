import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { FindingRecord } from "@devdigest/shared";
import messages from "../../../../messages/en/prReview.json";
import { FindingCard } from "./FindingCard";

afterEach(cleanup);

const FINDING: FindingRecord = {
  id: "f1",
  severity: "CRITICAL",
  category: "security",
  title: "Hardcoded Stripe secret key",
  file: "src/config.ts",
  start_line: 11,
  end_line: 11,
  rationale: "A **live** Stripe key is committed in source.",
  suggestion: "Move the key to an environment variable.",
  confidence: 0.95,
  kind: "finding",
  trifecta_components: null,
  evidence: null,
  review_id: "r1",
  accepted_at: null,
  dismissed_at: null,
};

function renderWithIntl(ui: React.ReactElement) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
      {ui}
    </NextIntlClientProvider>,
  );
}

describe("FindingCard (smoke, both themes)", () => {
  (["dark", "light"] as const).forEach((theme) => {
    it(`renders severity + file:line + rationale in ${theme}`, () => {
      renderWithIntl(
        <div data-theme={theme}>
          <FindingCard f={FINDING} defaultExpanded onAction={() => {}} />
        </div>,
      );
      expect(screen.getByText("Hardcoded Stripe secret key")).toBeInTheDocument();
      expect(screen.getByText("src/config.ts:11")).toBeInTheDocument();
      // category label is shown alongside the severity badge
      expect(screen.getByText("security")).toBeInTheDocument();
    });
  });

  it("fires accept/dismiss actions", () => {
    const onAction = vi.fn();
    renderWithIntl(<FindingCard f={FINDING} defaultExpanded onAction={onAction} />);
    fireEvent.click(screen.getByText("Accept"));
    expect(onAction).toHaveBeenCalledWith("accept");
    fireEvent.click(screen.getByText("Dismiss"));
    expect(onAction).toHaveBeenCalledWith("dismiss");
  });
});

describe("FindingCard extraActions", () => {
  it("renders the slot in the actions row and offers no reply-to-author action", () => {
    renderWithIntl(
      <FindingCard f={FINDING} defaultExpanded extraActions={<button type="button">Learn</button>} />,
    );
    // Expected: the injected control is rendered next to Accept/Dismiss.
    expect(screen.getByRole("button", { name: "Learn" })).toBeInTheDocument();
    // Expected: the card has no "Reply to author" action.
    expect(screen.queryByText(/Reply to author/i)).not.toBeInTheDocument();
  });

  it("renders nothing extra when the slot is omitted", () => {
    renderWithIntl(<FindingCard f={FINDING} defaultExpanded />);
    // Expected: no Learn control without the slot.
    expect(screen.queryByRole("button", { name: "Learn" })).not.toBeInTheDocument();
  });
});

describe("FindingCard eval action", () => {
  const owner = { agentId: "a1", agentName: "Security reviewer" };

  it("enables 'Turn into eval case' for an accepted finding", () => {
    renderWithIntl(
      <FindingCard f={{ ...FINDING, accepted_at: "2026-12-01T00:00:00Z" }} defaultExpanded evalOwner={owner} />,
    );
    // Expected: an accepted finding with an agent can be turned into an eval case.
    expect(screen.getByRole("button", { name: /Turn into eval case/ })).toBeEnabled();
  });

  it("enables 'Turn into eval case' for a dismissed finding", () => {
    renderWithIntl(
      <FindingCard f={{ ...FINDING, dismissed_at: "2026-12-01T00:00:00Z" }} defaultExpanded evalOwner={owner} />,
    );
    // Expected: a dismissed finding with an agent can be turned into an eval case.
    expect(screen.getByRole("button", { name: /Turn into eval case/ })).toBeEnabled();
  });

  it("disables the action with a hint while the finding is untouched", () => {
    renderWithIntl(<FindingCard f={FINDING} defaultExpanded evalOwner={owner} />);
    // Expected: the action is disabled and says to accept or dismiss first.
    expect(screen.getByRole("button", { name: /Turn into eval case/ })).toBeDisabled();
    expect(screen.getByText("Accept or dismiss the finding first")).toBeInTheDocument();
  });

  it("disables the action with a hint when the review has no agent", () => {
    renderWithIntl(
      <FindingCard f={{ ...FINDING, accepted_at: "2026-12-01T00:00:00Z" }} defaultExpanded evalOwner={null} />,
    );
    // Expected: no agent means disabled, with the agent-less hint.
    expect(screen.getByRole("button", { name: /Turn into eval case/ })).toBeDisabled();
    expect(screen.getByText("Findings without an agent cannot become eval cases")).toBeInTheDocument();
  });

  it("links to the existing case instead of the action", () => {
    renderWithIntl(
      <FindingCard
        f={{ ...FINDING, accepted_at: "2026-12-01T00:00:00Z", eval_case_id: "case-9" }}
        defaultExpanded
        evalOwner={owner}
      />,
    );
    // Expected: "Open eval case" links to the agent's Evals tab with the case selected.
    expect(screen.getByRole("link", { name: "Open eval case" })).toHaveAttribute(
      "href",
      "/agents/a1?tab=evals&case=case-9",
    );
    // Expected: the create action is gone once a case exists.
    expect(screen.queryByRole("button", { name: /Turn into eval case/ })).toBeNull();
  });
});
