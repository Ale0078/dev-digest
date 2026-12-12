import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { MetricBar } from "./MetricBar";

afterEach(cleanup);

describe("MetricBar", () => {
  it("shows the ratio as a whole percent", () => {
    render(<MetricBar value={0.82} color="var(--accent)" />);
    // Expected: 0.82 is shown as "82%".
    expect(screen.getByText("82%")).toBeInTheDocument();
  });

  it("shows an em dash for an unknown ratio", () => {
    render(<MetricBar value={null} color="var(--accent)" />);
    // Expected: null is shown as "—".
    expect(screen.getByText("—")).toBeInTheDocument();
  });
});
