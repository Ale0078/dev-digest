import { describe, it, expect, vi, afterEach } from "vitest";
import {
  ALL_TRIGGERS,
  DEFAULT_TRIGGERS,
  configKey,
  formatDurationMs,
  formatRelative,
  githubErrorDetails,
  saveBlob,
  toggleTrigger,
  validateWorkflowYaml,
  wizardErrorKind,
} from "./ci";

describe("DEFAULT_TRIGGERS (AC-8)", () => {
  it("preselects opened and synchronize, not reopened", () => {
    // Expected: exactly the two default triggers; reopened is a selectable extra.
    expect([...DEFAULT_TRIGGERS]).toEqual(["opened", "synchronize"]);
    expect(ALL_TRIGGERS).toContain("reopened");
  });
});

describe("validateWorkflowYaml (AC-18)", () => {
  it("accepts valid YAML", () => {
    // Expected: a well-formed workflow parses without errors.
    expect(validateWorkflowYaml("on:\n  pull_request:\n    types: [opened]\n")).toEqual({ ok: true });
  });

  it("names the line of an unclosed bracket", () => {
    const res = validateWorkflowYaml("name: ci\non:\n  pull_request:\n    types: [opened\njobs: {}\n");
    // Expected: the check fails and points at a positive line number inside the text.
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.line).toBeGreaterThanOrEqual(4);
      expect(res.line).toBeLessThanOrEqual(5);
      expect(res.message.length).toBeGreaterThan(0);
    }
  });
});

describe("configKey (AC-19)", () => {
  it("ignores the order of triggers", () => {
    // Expected: the same set of triggers gives the same key.
    expect(configKey(["synchronize", "opened"], "none", "a/b")).toBe(configKey(["opened", "synchronize"], "none", "a/b"));
  });

  it("changes when a trigger or the post mode changes", () => {
    const base = configKey(["opened"], "github_review", "a/b");
    // Expected: a different trigger set or post mode yields a different key.
    expect(configKey(["opened", "reopened"], "github_review", "a/b")).not.toBe(base);
    expect(configKey(["opened"], "pr_comment", "a/b")).not.toBe(base);
    // Expected: another repository is a different key (CR-3).
    expect(configKey(["opened"], "github_review", "a/c")).not.toBe(base);
  });
});

describe("toggleTrigger", () => {
  it("adds and removes in canonical order", () => {
    // Expected: adding reopened keeps the canonical order; removing opened drops only it.
    expect(toggleTrigger(["synchronize", "opened"], "reopened")).toEqual(["opened", "synchronize", "reopened"]);
    expect(toggleTrigger(["opened", "synchronize"], "opened")).toEqual(["synchronize"]);
  });
});

describe("wizardErrorKind / githubErrorDetails", () => {
  it("maps API error codes to wizard error kinds", () => {
    // Expected: the four dedicated codes map to their kinds; anything else is "other".
    expect(wizardErrorKind("ci_runner_unavailable")).toBe("runner_unavailable");
    expect(wizardErrorKind("github_token_missing")).toBe("token_missing");
    expect(wizardErrorKind("github_workflow_scope")).toBe("workflow_scope");
    expect(wizardErrorKind("github_error")).toBe("github");
    expect(wizardErrorKind("ci_repo_taken")).toBe("other");
    expect(wizardErrorKind(undefined)).toBe("other");
  });

  it("reads status and message from the details", () => {
    // Expected: a well-formed details object is read; junk gives null.
    expect(githubErrorDetails({ status: 403, message: "Resource not accessible" })).toEqual({
      status: 403,
      message: "Resource not accessible",
    });
    expect(githubErrorDetails("x")).toBeNull();
  });
});

describe("formatters", () => {
  it("renders null duration as an em dash (AC-77)", () => {
    // Expected: unknown duration is "—", never "0s".
    expect(formatDurationMs(null)).toBe("—");
  });

  it("formats seconds and minutes", () => {
    // Expected: 42 s contains 42; 125 s contains both 2 and 5.
    expect(formatDurationMs(42_000)).toContain("42");
    const long = formatDurationMs(125_000);
    expect(long).toContain("2");
    expect(long).toContain("5");
  });

  it("formats a relative time against a fixed clock", () => {
    const now = Date.parse("2026-12-18T12:00:00Z");
    // Expected: a time 4 minutes earlier reads as 4 minutes ago.
    expect(formatRelative("2026-12-18T11:56:00Z", now)).toContain("4");
    // Expected: an unparsable value is returned unchanged.
    expect(formatRelative("nope", now)).toBe("nope");
  });
});

describe("saveBlob (CR-4)", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("revokes the object URL after the click, not synchronously", () => {
    vi.useFakeTimers();
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    saveBlob(new Blob(["x"]), "f.zip");
    // Expected: not revoked yet, so the download can start.
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    vi.runAllTimers();
    // Expected: revoked once the timer fires.
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:x");
  });
});
