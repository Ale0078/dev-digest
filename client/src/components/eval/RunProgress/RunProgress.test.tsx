import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import evalMessages from "../../../../messages/en/eval.json";
import { makeRun } from "../fixtures";
import { RunProgress } from "./RunProgress";

afterEach(cleanup);

describe("RunProgress", () => {
  it("shows k/N cases as text", () => {
    render(
      <NextIntlClientProvider locale="en" messages={{ eval: evalMessages }}>
        <RunProgress run={makeRun({ progress: { done: 2, total: 5 } })} />
      </NextIntlClientProvider>,
    );
    // Expected: progress reads "2/5 cases" in a status element.
    expect(screen.getByRole("status")).toHaveTextContent("2/5 cases");
  });
});
