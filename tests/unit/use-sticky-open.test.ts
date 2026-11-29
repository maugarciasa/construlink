import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SyntheticEvent } from "react";

const h = vi.hoisted(() => ({ state: { open: false, prevTrigger: false, resetKey: 0 }, set: vi.fn() }));
vi.mock("react", () => ({
  useState: (initial: unknown) => {
    if (h.state === undefined) h.state = initial as typeof h.state;
    return [h.state, h.set];
  },
}));

import { useStickyOpen } from "@/modules/shared/use-sticky-open";

describe("useStickyOpen", () => {
  beforeEach(() => {
    h.state = { open: false, prevTrigger: false, resetKey: 0 };
    h.set.mockReset();
  });

  it("abre automaticamente quando o gatilho sobe de falso para verdadeiro", () => {
    useStickyOpen(true, 0);
    expect(h.set).toHaveBeenCalledWith({ open: true, prevTrigger: true, resetKey: 0 });
  });

  it("permite fechar manualmente via onToggle mesmo com gatilho ativo", () => {
    h.state = { open: true, prevTrigger: true, resetKey: 0 };
    const details = useStickyOpen(true, 0);
    expect(details.open).toBe(true);
    expect(h.set).not.toHaveBeenCalled();

    details.onToggle({ currentTarget: { open: false } } as unknown as SyntheticEvent<HTMLDetailsElement>);
    expect(h.set).toHaveBeenCalledWith(expect.any(Function));
  });

  it("reinicia ao mudar o resetKey para um novo lançamento", () => {
    h.state = { open: true, prevTrigger: true, resetKey: 0 };
    useStickyOpen(false, 1);
    expect(h.set).toHaveBeenCalledWith({ open: false, prevTrigger: false, resetKey: 1 });
  });
});
