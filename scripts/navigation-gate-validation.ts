import assert from "node:assert/strict";

type Stats = { samples: number; median: number; p95: number };
type Summary = Record<string, { content: Stats; feedback: Stats }>;
type Suite = { file?: string; suites?: Suite[]; specs?: { tests: { status: string; results: { status: string }[] }[] }[] };

export function validateNavigationGate(report: { suites: Suite[]; errors?: unknown[] }, data: { summary: Summary }, reference: Summary) {
  assert.deepEqual(Object.keys(reference).sort(), ["Resumo", "Despesas", "Orçamento", "Categorias", "Nova despesa"].sort(), "Reference must cover all five routes");
  assert.equal(report.errors?.length ?? 0, 0, "Playwright reported errors");
  const expected = new Set(["loading", "mobile", "security", "performance", "csp"].map((name) => `navigation-${name}.spec.ts`));
  let tests = 0;
  function visit(suite: Suite, parentFile = "") {
    const file = suite.file?.replaceAll("\\", "/").split("/").pop() ?? parentFile;
    for (const spec of suite.specs ?? []) for (const test of spec.tests) {
      assert.ok(expected.delete(file), `Unexpected or duplicate test: ${file}`);
      assert.equal(test.status, "expected", `Skipped, flaky or failed: ${file}`);
      assert.equal(test.results.length, 1, `Retries are not accepted: ${file}`);
      assert.equal(test.results[0].status, "passed", `Test did not pass: ${file}`);
      tests++;
    }
    for (const child of suite.suites ?? []) visit(child, file);
  }
  for (const suite of report.suites) visit(suite);
  assert.equal(tests, 5, "Navigation gate requires all five tests");
  assert.equal(expected.size, 0, "Missing navigation tests");
  for (const [route, budget] of Object.entries(reference)) {
    assert.ok(Number.isFinite(budget.content.median) && budget.content.median > 0 && Number.isFinite(budget.content.p95) && budget.content.p95 >= budget.content.median, `Invalid reference: ${route}`);
    const measured = data.summary[route];
    assert.ok(measured, `Missing measurements: ${route}`);
    for (const kind of ["content", "feedback"] as const) {
      const stats = measured[kind];
      assert.equal(stats.samples, 30, `Incomplete ${kind} samples: ${route}`);
      assert.ok(Number.isFinite(stats.median) && stats.median > 0 && Number.isFinite(stats.p95) && stats.p95 >= stats.median, `Invalid ${kind} timings: ${route}`);
    }
    assert.ok(measured.content.median <= budget.content.median * 1.35, `Content median regression: ${route}`);
    assert.ok(measured.content.p95 <= budget.content.p95 * 1.35, `Content p95 regression: ${route}`);
    assert.ok(measured.feedback.p95 <= 100, `Feedback p95 exceeds 100ms: ${route}`);
  }
}
