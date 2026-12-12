import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { MetricTile } from "./MetricTile";

afterEach(cleanup);

describe("MetricTile", () => {
  it("shows the label, the value and the signed text delta", () => {
    render(<MetricTile label="Recall" value="82%" deltaText="+4pt vs previous run" />);
    // Expected: label, value and the delta are visible as text.
    expect(screen.getByText("Recall")).toBeInTheDocument();
    expect(screen.getByText("82%")).toBeInTheDocument();
    expect(screen.getByText("+4pt vs previous run")).toBeInTheDocument();
  });

  it("shows no delta line when the delta is unknown", () => {
    render(<MetricTile label="Recall" value="82%" deltaText={null} />);
    // Expected: no signed text is rendered.
    expect(screen.queryByText(/pt/)).toBeNull();
  });
});
