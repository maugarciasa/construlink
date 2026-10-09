import { expect, it } from "vitest";
import baseline from "../../docs/validation/navigation-benchmark.json";
import { validateNavigationGate } from "../../scripts/navigation-gate-validation";

const files = ["loading", "mobile", "security", "performance", "csp"];
const report = () => ({ suites: files.map((name) => ({ file: `e2e/navigation-${name}.spec.ts`, specs: [{ tests: [{ status: "expected", results: [{ status: "passed" }] }] }] })), errors: [] });
const measurements = () => ({ summary: structuredClone(baseline.after) });

it("accepts a complete successful run within the budgets", () => {
  expect(() => validateNavigationGate(report(), measurements(), baseline.after)).not.toThrow();
});
it("rejects the measured pre-fix navigation regression", () => {
  expect(() => validateNavigationGate(report(), { summary: baseline.before as typeof baseline.after }, baseline.after)).toThrow();
});
it("rejects an empty reference rather than disabling the budgets", () => {
  expect(() => validateNavigationGate(report(), measurements(), {})).toThrow();
});
it("rejects skipped, missing or failed tests even with a successful process", () => {
  for (const status of ["skipped", "unexpected", "flaky"]) {
    const run = report(); run.suites[0].specs[0].tests[0].status = status;
    expect(() => validateNavigationGate(run, measurements(), baseline.after)).toThrow();
  }
  const run = report(); run.suites.pop();
  expect(() => validateNavigationGate(run, measurements(), baseline.after)).toThrow();
});
it("rejects slow content, missing feedback, insufficient samples and invalid numbers", () => {
  for (const mutate of [
    (m: ReturnType<typeof measurements>) => { m.summary.Resumo.content.median *= 1.36; },
    (m: ReturnType<typeof measurements>) => { m.summary.Resumo.content.p95 *= 1.36; },
    (m: ReturnType<typeof measurements>) => { m.summary.Resumo.feedback.p95 = 101; },
    (m: ReturnType<typeof measurements>) => { m.summary.Resumo.feedback.samples = 29; },
    (m: ReturnType<typeof measurements>) => { m.summary.Resumo.content.samples = 0; },
    (m: ReturnType<typeof measurements>) => { m.summary.Resumo.content.median = NaN; },
  ]) {
    const data = measurements(); mutate(data);
    expect(() => validateNavigationGate(report(), data, baseline.after)).toThrow();
  }
});
