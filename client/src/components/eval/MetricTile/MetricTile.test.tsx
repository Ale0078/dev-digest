import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { MetricTile } from "./MetricTile";

afterEach(cleanup);

describe("MetricTile", () => {
  it("shows the label, the value and the signed delta with an aria-hidden glyph", () => {
    render(<MetricTile label="Recall" value="82%" delta={{ text: "+4pt", dir: "up" }} deltaTitle="+4pt vs previous run" />);
    // Expected: label, value and the signed delta text are visible.
    expect(screen.getByText("Recall")).toBeInTheDocument();
    expect(screen.getByText("82%")).toBeInTheDocument();
    const delta = screen.getByTitle("+4pt vs previous run");
    expect(delta).toHaveTextContent("+4pt");
    // Expected: the glyph is hidden from assistive technology.
    expect(delta.querySelector("[aria-hidden]")).not.toBeNull();
  });

  it("shows no delta when it is unknown", () => {
    render(<MetricTile label="Recall" value="82%" delta={null} />);
    // Expected: no signed text is rendered.
    expect(screen.queryByText(/pt/)).toBeNull();
  });

  it("draws a sparkline only with at least two points", () => {
    const { container, rerender } = render(<MetricTile label="Recall" value="82%" trend={[0.7, 0.8]} />);
    // Expected: two points draw an svg.
    expect(container.querySelector("svg")).not.toBeNull();
    rerender(<MetricTile label="Recall" value="82%" trend={[0.7]} />);
    // Expected: one point draws nothing.
    expect(container.querySelector("svg")).toBeNull();
  });

  it("shows the previous value before the arrow", () => {
    render(<MetricTile label="Recall" value="80%" from="70%" />);
    // Expected: both values are visible.
    expect(screen.getByText("70%")).toBeInTheDocument();
    expect(screen.getByText("80%")).toBeInTheDocument();
  });
});
