import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ value: false, set: vi.fn() }));
vi.mock("react", () => ({ useState: () => [h.value, h.set] }));

import { useStickyOpen } from "@/modules/shared/use-sticky-open";

beforeEach(() => {
  h.value = false;
  h.set.mockReset();
});

it("fecha → abre quando a condição vira verdadeira", () => {
  expect(useStickyOpen(true)).toBe(true);
  expect(h.set).toHaveBeenCalledWith(true);
});

it("não abre sem condição", () => {
  expect(useStickyOpen(false)).toBe(false);
  expect(h.set).not.toHaveBeenCalled();
});

it("continua aberto quando a condição volta a falso (o bug)", () => {
  h.value = true;
  expect(useStickyOpen(false)).toBe(true);
  expect(h.set).not.toHaveBeenCalled();
});
