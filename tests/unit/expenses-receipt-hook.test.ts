import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChangeEvent } from "react";

const harness = vi.hoisted(() => ({ slots: [] as unknown[], cursor: 0, shrink: vi.fn() }));
vi.mock("react", () => ({
  useState(initial: unknown) {
    const index = harness.cursor++;
    if (!(index in harness.slots)) harness.slots[index] = initial;
    return [harness.slots[index], (value: unknown) => { harness.slots[index] = value; }];
  },
  useRef(initial: unknown) {
    const index = harness.cursor++;
    if (!(index in harness.slots)) harness.slots[index] = { current: initial };
    return harness.slots[index];
  },
  useEffect(effect: () => void) { effect(); },
}));
vi.mock("@/modules/expenses/shrink-photo", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/expenses/shrink-photo")>()),
  shrinkPhoto: harness.shrink,
}));
import { useReceiptPhotos } from "@/modules/expenses/use-receipt-photos";

const file = (bytes = 10) => new File([new Uint8Array(bytes)], "nota.pdf", { type: "application/pdf" });
// eslint-disable-next-line react-hooks/rules-of-hooks -- This test drives the hook with a fake React dispatcher, outside a React component.
const renderHarness = (ready: () => void) => { harness.cursor = 0; return useReceiptPhotos(ready); };
const event = (files: File[]) => ({ currentTarget: { files } }) as unknown as ChangeEvent<HTMLInputElement>;
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>((r) => { resolve = r; }); return { promise, resolve }; }

beforeEach(() => {
  harness.slots = [];
  harness.cursor = 0;
  harness.shrink.mockReset().mockImplementation(async (picked: File) => picked);
  vi.stubGlobal("DataTransfer", class {
    files: File[] = [];
    items = { add: (picked: File) => this.files.push(picked) };
  });
});

afterEach(() => vi.unstubAllGlobals());

describe("receipt selection lifecycle", () => {
  it("rejects six files before compression and automatic reading", async () => {
    const ready = vi.fn();
    await renderHarness(ready).onPick(event(Array.from({ length: 6 }, () => file())));
    expect(harness.shrink).not.toHaveBeenCalled();
    expect(ready).not.toHaveBeenCalled();
    expect(renderHarness(ready).photoError).toMatch(/no máximo 5/);
    expect(renderHarness(ready).preparingPhotos).toBe(false);
  });

  it("reads once for five valid files and preserves PDFs", async () => {
    const ready = vi.fn();
    const files = Array.from({ length: 5 }, () => file());
    const picked = event(files);
    await renderHarness(ready).onPick(picked);
    expect(ready).toHaveBeenCalledTimes(1);
    expect(picked.currentTarget.files).toBe(files);
    expect(renderHarness(ready).photoError).toBe("");
  });

  it("does not read files still over 15 MiB after compression", async () => {
    const ready = vi.fn();
    await renderHarness(ready).onPick(event([file(8 * 1024 * 1024), file(8 * 1024 * 1024)]));
    expect(ready).not.toHaveBeenCalled();
    expect(renderHarness(ready).photoError).toMatch(/15 MiB/);
  });

  it("accepts an oversized original reduced to a valid size", async () => {
    const ready = vi.fn();
    const reduced = file(100);
    harness.shrink.mockResolvedValue(reduced);
    const picked = event([file(16 * 1024 * 1024)]);
    await renderHarness(ready).onPick(picked);
    expect(Array.from(picked.currentTarget.files!)).toEqual([reduced]);
    expect(ready).toHaveBeenCalledTimes(1);
    expect(renderHarness(ready).photoError).toBe("");
  });

  it("ignores an empty selection", async () => {
    const ready = vi.fn();
    await renderHarness(ready).onPick(event([]));
    expect(harness.shrink).not.toHaveBeenCalled();
    expect(ready).not.toHaveBeenCalled();
    expect(renderHarness(ready).preparingPhotos).toBe(false);
  });

  it.each(["valid", "invalid", "empty", "clear"])("ignores pending A after %s replacement", async (replacement) => {
    const ready = vi.fn();
    const pending = deferred<File>();
    const first = file();
    harness.shrink.mockImplementation((picked: File) => picked === first ? pending.promise : Promise.resolve(picked));
    const hook = renderHarness(ready);
    const a = event([first]);
    const readingA = hook.onPick(a);
    if (replacement === "clear") hook.clear();
    else await hook.onPick(event(replacement === "valid" ? [file()] : replacement === "invalid" ? Array.from({ length: 6 }, () => file()) : []));
    pending.resolve(file(2));
    await readingA;
    expect(ready).toHaveBeenCalledTimes(replacement === "valid" ? 1 : 0);
    expect(a.currentTarget.files![0]).toBe(first);
    expect(renderHarness(ready).preparingPhotos).toBe(false);
  });

  it("uses the callback updated while compression is pending", async () => {
    const first = vi.fn();
    const latest = vi.fn();
    const pending = deferred<File>();
    harness.shrink.mockReturnValue(pending.promise);
    const reading = renderHarness(first).onPick(event([file()]));
    renderHarness(latest);
    pending.resolve(file());
    await reading;
    expect(first).not.toHaveBeenCalled();
    expect(latest).toHaveBeenCalledTimes(1);
  });

  it("appends camera files to existing input without re-shrinking prior files and removes individually", async () => {
    const ready = vi.fn();
    const hook = renderHarness(ready);
    const first = file(10);
    const input = { files: [first] } as unknown as HTMLInputElement;
    const second = new File([new Uint8Array(12)], "obra.jpg", { type: "image/jpeg" });
    await hook.appendFiles([second], input);
    expect(Array.from(input.files!)).toHaveLength(2);
    expect(Array.from(input.files!)[0]).toBe(first);
    expect(harness.shrink).toHaveBeenCalledTimes(1);
    expect(harness.shrink).toHaveBeenCalledWith(second, 0, [second]);
    expect(renderHarness(ready).fileNames).toEqual(["nota.pdf", "obra.jpg"]);
    expect(ready).toHaveBeenCalledTimes(1);

    hook.removeAt(0, input);
    expect(renderHarness(ready).fileNames).toEqual(["obra.jpg"]);
    expect(Array.from(input.files!)).toHaveLength(1);
  });

  it("blocks undecodable unsupported image MIME types before submit", async () => {
    const ready = vi.fn();
    const hook = renderHarness(ready);
    const heic = new File([new Uint8Array(100)], "nota.heic", { type: "image/heic" });
    await hook.onPick(event([heic]));
    expect(ready).not.toHaveBeenCalled();
    expect(renderHarness(ready).photoError).toMatch(/não suportado/i);
  });

  it("still shrinks raw picked files when appendFiles interrupts an in-progress shrink", async () => {
    const ready = vi.fn();
    const pending = deferred<File>();
    const rawPicked = new File([new Uint8Array(200)], "raw.heic", { type: "image/heic" });
    const shrunkPicked = new File([new Uint8Array(50)], "raw.jpg", { type: "image/jpeg" });
    const captured = new File([new Uint8Array(12)], "cam.jpg", { type: "image/jpeg" });
    harness.shrink.mockImplementation((f: File) => (f === rawPicked ? pending.promise : Promise.resolve(f)));

    const hook = renderHarness(ready);
    const input = { files: [rawPicked] } as unknown as HTMLInputElement;
    const picking = hook.onPick({ currentTarget: input } as unknown as ChangeEvent<HTMLInputElement>);

    // Camera append runs before rawPicked finished shrinking.
    const appending = hook.appendFiles([captured], input);
    pending.resolve(shrunkPicked);
    await Promise.all([picking, appending]);

    expect(Array.from(input.files!)).toEqual([shrunkPicked, captured]);
    expect(ready).toHaveBeenCalledTimes(1);
    expect(renderHarness(ready).photoError).toBe("");
  });
});
