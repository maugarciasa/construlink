import { afterEach, beforeEach, describe, expect, it } from "vitest";
import React from "react";
import { useCommandKey } from "../../src/components/use-command-key";

type ReactWithInternals = typeof React & {
  __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE?: {
    H?: {
      useState?: (initial: unknown) => [unknown, (val: unknown) => void];
    };
  };
};

describe("useCommandKey", () => {
  let currentState: string;
  let initialized = false;
  const internals = (React as unknown as ReactWithInternals).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  const originalH = internals?.H;

  beforeEach(() => {
    initialized = false;
    if (internals) {
      internals.H = {
        useState(initial: unknown) {
          if (!initialized) {
            currentState = (typeof initial === "function" ? (initial as () => unknown)() : initial) as string;
            initialized = true;
          }
          const setState = (val: unknown) => {
            currentState = (typeof val === "function" ? (val as (prev: string) => unknown)(currentState) : val) as string;
          };
          return [currentState, setState];
        },
      };
    }
  });

  afterEach(() => {
    if (internals) {
      internals.H = originalH;
    }
  });

  it("initializes with initial key", () => {
    expect(useCommandKey("key-1", undefined)).toBe("key-1");
    expect(currentState).toBe("key-1");
  });

  it("ignores changes to initial prop when next is undefined (e.g. revalidation during retry)", () => {
    expect(useCommandKey("key-1", undefined)).toBe("key-1");
    // Parent re-renders with a newly generated UUID but next remains undefined
    expect(useCommandKey("key-2", undefined)).toBe("key-1");
    expect(currentState).toBe("key-1");
  });

  it("updates to next key when an action succeeds and yields next", () => {
    expect(useCommandKey("key-1", undefined)).toBe("key-1");
    expect(useCommandKey("key-1", "key-success")).toBe("key-success");
    expect(currentState).toBe("key-success");
  });

  it("retains the active key when a subsequent action fails (next is undefined)", () => {
    expect(useCommandKey("key-1", undefined)).toBe("key-1");
    expect(useCommandKey("key-1", "key-2")).toBe("key-2");
    // Operation 2 fails: next becomes undefined, parent passes initial "key-3"
    expect(useCommandKey("key-3", undefined)).toBe("key-2");
    expect(currentState).toBe("key-2");
  });
});
