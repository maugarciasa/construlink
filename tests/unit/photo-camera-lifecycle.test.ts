import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";

const h = vi.hoisted(() => ({
  slots: [] as unknown[], cursor: 0,
  effects: [] as { deps?: unknown[]; cleanup?: () => void }[],
  pending: [] as (() => void)[], shrink: vi.fn(),
}));
vi.mock("react", async (original) => ({
  ...await original<typeof import("react")>(),
  useState(initial: unknown) {
    const i = h.cursor++;
    if (!(i in h.slots)) h.slots[i] = initial;
    return [h.slots[i], (value: unknown) => { h.slots[i] = value; }];
  },
  useRef(initial: unknown) {
    const i = h.cursor++;
    if (!(i in h.slots)) h.slots[i] = { current: initial };
    return h.slots[i];
  },
  useMemo: (fn: () => unknown) => fn(),
  useActionState: () => [{}, vi.fn(), false],
  useSyncExternalStore: (_subscribe: unknown, snapshot: () => unknown) => snapshot(),
  useEffect(effect: () => (() => void) | void, deps?: unknown[]) {
    const i = h.cursor++;
    const previous = h.effects[i];
    if (previous && deps && previous.deps && deps.every((dep, index) => Object.is(dep, previous.deps![index]))) return;
    h.pending.push(() => {
      previous?.cleanup?.();
      h.effects[i] = { deps, cleanup: effect() || undefined };
    });
  },
}));
vi.mock("@/modules/expenses/shrink-photo", () => ({ shrinkPhoto: h.shrink }));
vi.mock("@/modules/diary/actions", () => ({ saveDiaryEntryAction: vi.fn() }));
vi.mock("@/modules/shared/keep-fields", () => ({ useSuccessKey: () => 0, keepFieldsOnSubmit: () => vi.fn() }));
import React from "react";
import { DiaryForm } from "@/modules/diary/diary-form";
import { NfeKeyField } from "@/modules/expenses/nfe-key-field";
import { parseNfeKey } from "@/modules/expenses/nfe-key";

type Node = ReactElement<Record<string, unknown>>;
function nodes(value: unknown): Node[] {
  if (Array.isArray(value)) return value.flatMap(nodes);
  if (!React.isValidElement(value)) return [];
  const node = value as Node;
  return [node, ...nodes(node.props.children)];
}
function render(component: () => ReactElement) { h.cursor = 0; return nodes(component()); }
function flushEffects() { h.pending.splice(0).forEach((effect) => effect()); }
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>((r) => { resolve = r; }); return { promise, resolve }; }
const file = (size = 10) => new File([new Uint8Array(size)], "photo.jpg", { type: "image/jpeg" });
const diary = () => render(() => DiaryForm({ workId: "work", today: "2026-10-10" }));
function pick(input: { files: File[] }) {
  const node = diary().find((node) => node.props.id === "diary-photo")!;
  (node.props.onChange as (event: unknown) => void)({ currentTarget: input });
}
async function settle() { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); }
function text(tree: Node[]) { return tree.flatMap((node) => typeof node.props.children === "string" ? [node.props.children] : []).join(" "); }

beforeEach(() => {
  h.slots = []; h.cursor = 0; h.effects = []; h.pending = [];
  h.shrink.mockReset().mockImplementation(async (picked: File) => picked);
  vi.stubGlobal("React", React);
  vi.stubGlobal("DataTransfer", class {
    files: File[] = [];
    items = { add: (picked: File) => this.files.push(picked) };
  });
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("diary photo selection lifecycle", () => {
  it("rejects seven photos before compression", async () => {
    pick({ files: Array.from({ length: 7 }, () => file()) });
    await settle();
    expect(h.shrink).not.toHaveBeenCalled();
    expect(text(diary())).toContain("no máximo 6");
  });
  it.each(["valid", "invalid", "empty"])("does not replace a newer %s selection with an older compression", async (kind) => {
    const pending = deferred<File>();
    h.shrink.mockReturnValueOnce(pending.promise);
    const input = { files: [file()] };
    pick(input);
    const latest = kind === "valid" ? [file()] : kind === "invalid" ? Array.from({ length: 7 }, () => file()) : [];
    input.files = latest;
    pick(input);
    await settle();
    pending.resolve(file(1));
    await settle();
    expect(input.files).toBe(latest);
    if (kind === "invalid") expect(text(diary())).toContain("no máximo 6");
  });
  it("keeps submit disabled while the newer selection is still preparing", async () => {
    const a = deferred<File>(); const b = deferred<File>();
    h.shrink.mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise);
    pick({ files: [file()] }); pick({ files: [file()] });
    a.resolve(file(1)); await settle();
    expect(diary().find((node) => node.props.type === "submit")!.props.disabled).toBe(true);
    b.resolve(file(2)); await settle();
    expect(diary().find((node) => node.props.type === "submit")!.props.disabled).toBe(false);
  });
  it("accepts six photos and checks their compressed total", async () => {
    const input = { files: Array.from({ length: 6 }, () => file()) };
    pick(input); await settle();
    expect(h.shrink).toHaveBeenCalledTimes(6);
    expect(text(diary())).not.toContain("no máximo");
    pick({ files: [file(16 * 1024 * 1024)] }); await settle();
    expect(text(diary())).toContain("15 MiB");
  });
});

// A hand-checked NFC-e fixture, including its modulo-11 check digit.
const key = "35250311222333000181650010001234561876543217";
describe("camera detection lifecycle", () => {
  const video = { readyState: 2, play: () => Promise.resolve(), srcObject: null };
  function camera(onKey = vi.fn()) {
    const tree = render(() => NfeKeyField({ value: "", onValueChange: vi.fn(), onKey, notice: "" }));
    const node = tree.find((node) => node.type === "video");
    if (node) (node.props.ref as { current: unknown }).current = video;
    return tree;
  }
  function click(tree: Node[]) { return (tree.find((node) => node.props.type === "button")!.props.onClick as () => Promise<void> | void)(); }
  it.each(["close-before-cleanup", "unmount", "new-session"])("ignores in-flight valid detection after %s", async (end) => {
    vi.useFakeTimers();
    expect(parseNfeKey(key).ok).toBe(true);
    const detection = deferred<{ rawValue: string }[]>();
    const detect = vi.fn().mockReturnValueOnce(detection.promise).mockResolvedValue([]);
    const stops = [vi.fn(), vi.fn()]; let streamIndex = 0;
    vi.stubGlobal("window", { BarcodeDetector: class { detect = detect; } });
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: async () => { const stop = stops[streamIndex++]; return { getTracks: () => [{ stop }] }; } } });
    const onKey = vi.fn();
    camera(onKey); flushEffects();
    await click(camera(onKey)); camera(onKey); flushEffects();
    vi.advanceTimersByTime(300);
    expect(detect).toHaveBeenCalledTimes(1);
    if (end === "unmount") h.effects.forEach((effect) => effect?.cleanup?.());
    else {
      await click(camera(onKey));
      // Deliberately resolve before passive effect cleanup to cover the close/await window.
      if (end === "new-session") {
        camera(onKey); flushEffects();
        await click(camera(onKey)); camera(onKey); flushEffects();
      }
    }
    detection.resolve([{ rawValue: key }]); await settle();
    expect(onKey).not.toHaveBeenCalled();
    if (end === "new-session") expect(stops[1]).not.toHaveBeenCalled();
    expect(text(camera(onKey))).not.toContain("Esse QR");
  });
  it("delivers an active valid QR once and closes its stream", async () => {
    vi.useFakeTimers();
    const stop = vi.fn(); const onKey = vi.fn();
    vi.stubGlobal("window", { BarcodeDetector: class { detect = async () => [{ rawValue: key }]; } });
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop }] }) } });
    camera(onKey); flushEffects(); await click(camera(onKey)); camera(onKey); flushEffects();
    vi.advanceTimersByTime(300); await settle();
    expect(onKey).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ key }));
    expect(stop).toHaveBeenCalledTimes(1);
    expect(text(camera(onKey))).toContain("Ler QR");
    vi.advanceTimersByTime(300); await settle();
    expect(onKey).toHaveBeenCalledTimes(1);
  });
  it("ignores invalid QR feedback after camera closes before cleanup", async () => {
    vi.useFakeTimers();
    const detection = deferred<{ rawValue: string }[]>();
    vi.stubGlobal("window", { BarcodeDetector: class { detect = () => detection.promise; } });
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop: vi.fn() }] }) } });
    camera(); flushEffects(); await click(camera()); camera(); flushEffects();
    vi.advanceTimersByTime(300); await click(camera());
    detection.resolve([{ rawValue: "not-an-invoice" }]); await settle();
    expect(text(camera())).not.toContain("Esse QR");
  });
});
