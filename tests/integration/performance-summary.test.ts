import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cpus, platform, release, totalmem } from "node:os";
import { performance } from "node:perf_hooks";
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { fetchFinancialSummary, financialSummarySchema } from "../../src/modules/dashboard/summary";
import { fetchFinancialActivity } from "../../src/modules/finance/activity";
import { executeFinancialCommand } from "../../src/modules/finance/commands";
import type { Scenario } from "../helpers/scenario";
import { createScenario } from "../helpers/scenario";
import { deleteLocalBudgetFixtures, deleteLocalFinancialFixtures } from "../helpers/local-cleanup";

const PROJECT_ID = "construlink-local-20260928-a83d";
const EVENT_COUNT = 10_000;
const FIXTURE_DATE = "2026-09-28";

function assertLocalFixtureTarget(workId: string, actorId: string, operationItemId: string): string {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (![workId, actorId, operationItemId].every((value) => uuid.test(value))) {
    throw new Error("Performance fixture IDs must be UUIDs.");
  }
  const root = process.cwd();
  const config = readFileSync(resolve(root, "supabase/config.toml"), "utf8");
  if (!config.includes(`project_id = "${PROJECT_ID}"`)) {
    throw new Error("Performance fixture requires the isolated local Construlink project.");
  }

  return root;
}

function seedSyntheticRecognitionEvents(workId: string, actorId: string, operationItemId: string, eventCount: number) {
  const root = assertLocalFixtureTarget(workId, actorId, operationItemId);
  if (!Number.isSafeInteger(eventCount) || eventCount < 1 || eventCount >= EVENT_COUNT) {
    throw new Error("Synthetic event count is outside the expected performance fixture bounds.");
  }
  const sql = `with inserted_events as (
  insert into public.finance_events (
    work_id, actor_id, type, occurred_on, reason, idempotency_key, command_version
  )
  select
    '${workId}'::uuid,
    '${actorId}'::uuid,
    'recognize',
    date '2000-01-01' + (series.value % 9500),
    'Synthetic performance fixture event ' || series.value::text,
    gen_random_uuid(),
    1
  from generate_series(1, ${eventCount}) as series(value)
  returning work_id, id, occurred_on
)
insert into public.recognition_effects (
  work_id, finance_event_id, operation_item_id, quantity_delta, amount_delta_cents, occurred_on
)
select work_id, id, '${operationItemId}'::uuid, 1, 1, occurred_on
from inserted_events;`;
  const cli = resolve(root, "node_modules/supabase/dist/supabase.js");
  execFileSync(process.execPath, [cli, "db", "query", sql, "--local", "--workdir", root, "--output-format", "json"], {
    cwd: root,
    encoding: "utf8",
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  // Analyze after the bulk seed so autovacuum timing cannot change plans mid-sample.
  const analyzeSql = "analyze public.recognition_effects, public.finance_events, public.operation_items, public.operations, public.works";
  execFileSync(process.execPath, [cli, "db", "query", analyzeSql, "--local", "--workdir", root, "--output-format", "json"], {
    cwd: root,
    encoding: "utf8",
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function compareSummaryOwnerPolicies(workId: string, actorId: string) {
  const root = assertLocalFixtureTarget(workId, actorId, randomUUID());
  const container = `supabase_db_${PROJECT_ID}`;
  const temporaryDatabase = "mo_acceptance_perf_20260928_01";
  const runDocker = (args: string[]) => {
    const result = spawnSync("docker", args, {
      cwd: root,
      maxBuffer: 256 * 1024 * 1024,
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"],
    });
    if (result.error || result.status !== 0) {
      throw new Error(`Isolated local ANALYZE comparison failed: ${result.error?.message ?? result.stderr}`);
    }
    return result;
  };
  const existsSql = `select count(*) from pg_catalog.pg_database where datname = '${temporaryDatabase}'`;
  const archivePath = `/tmp/${temporaryDatabase}.dump`;
  const sourceIdentity = String(runDocker(["exec", container, "psql", "-X", "-U", "supabase_admin", "-d", "postgres", "-tA", "-c", "select current_database() || '|' || current_user"]).stdout).trim();
  if (sourceIdentity !== "postgres|supabase_admin") throw new Error(`Unexpected original database identity: ${sourceIdentity}`);
  const beforeCreate = String(runDocker(["exec", container, "psql", "-X", "-U", "supabase_admin", "-d", "postgres", "-tA", "-c", existsSql]).stdout).trim();
  if (beforeCreate !== "0") throw new Error(`Refusing to use pre-existing database ${temporaryDatabase}.`);

  let created = false;
  let archiveMayExist = false;
  try {
    runDocker(["exec", container, "test", "!", "-e", archivePath]);
    archiveMayExist = true;
    runDocker(["exec", container, "pg_dump", "-Fc", "-U", "supabase_admin", "-d", "postgres", "-f", archivePath]);
    runDocker(["exec", container, "createdb", "-U", "supabase_admin", "-O", "supabase_admin", temporaryDatabase]);
    created = true;
    const identitySql = `select datname || '|' || pg_catalog.pg_get_userbyid(datdba) from pg_catalog.pg_database where datname = '${temporaryDatabase}'`;
    const identity = String(runDocker(["exec", container, "psql", "-X", "-U", "supabase_admin", "-d", "postgres", "-tA", "-c", identitySql]).stdout).trim();
    if (identity !== `${temporaryDatabase}|supabase_admin`) throw new Error(`Temporary database identity did not match: ${identity}`);
    runDocker(["exec", container, "pg_restore", "--exit-on-error", "-U", "supabase_admin", "-d", temporaryDatabase, archivePath]);
    runDocker(["exec", container, "rm", "-f", "--", archivePath]);
    archiveMayExist = false;
    runDocker(["exec", container, "test", "!", "-e", archivePath]);

    const sql = `begin;
set local request.jwt.claim.sub = '${actorId}';
select 'STAT_ROWS_BEFORE:' || count(*) from pg_catalog.pg_stats
  where schemaname = 'public' and tablename in ('works', 'recognition_effects', 'finance_events', 'operation_items', 'operations');
select 'TABLE_STATS_BEFORE:' || coalesce(jsonb_object_agg(relname, jsonb_build_object(
  'liveRows', n_live_tup, 'lastAnalyze', last_analyze, 'lastAutoAnalyze', last_autoanalyze
)), '{}'::jsonb)::text from pg_catalog.pg_stat_user_tables
  where schemaname = 'public' and relname in ('works', 'recognition_effects', 'finance_events', 'operation_items', 'operations');
set local role authenticated;
do $before$
declare samples double precision[] := array[]::double precision[]; started_at timestamptz; sample integer;
begin
  for sample in 1..25 loop
    started_at := clock_timestamp();
    perform public.financial_summary('${workId}'::uuid, date '${FIXTURE_DATE}');
    if sample > 5 then
      samples := array_append(samples, (extract(epoch from clock_timestamp() - started_at) * 1000)::double precision);
    end if;
  end loop;
  raise notice 'SUMMARY_BEFORE_ANALYZE_MS:%', array_to_string(samples, ',');
end $before$;
reset role;
analyze public.recognition_effects, public.finance_events, public.operation_items, public.operations, public.works;
select 'STAT_ROWS_AFTER:' || count(*) from pg_catalog.pg_stats
  where schemaname = 'public' and tablename in ('works', 'recognition_effects', 'finance_events', 'operation_items', 'operations');
select 'TABLE_STATS_AFTER:' || coalesce(jsonb_object_agg(relname, jsonb_build_object(
  'liveRows', n_live_tup, 'lastAnalyze', last_analyze, 'lastAutoAnalyze', last_autoanalyze
)), '{}'::jsonb)::text from pg_catalog.pg_stat_user_tables
  where schemaname = 'public' and relname in ('works', 'recognition_effects', 'finance_events', 'operation_items', 'operations');
set local role authenticated;
do $after$
declare samples double precision[] := array[]::double precision[]; started_at timestamptz; sample integer;
begin
  for sample in 1..25 loop
    started_at := clock_timestamp();
    perform public.financial_summary('${workId}'::uuid, date '${FIXTURE_DATE}');
    if sample > 5 then
      samples := array_append(samples, (extract(epoch from clock_timestamp() - started_at) * 1000)::double precision);
    end if;
  end loop;
  raise notice 'SUMMARY_AFTER_ANALYZE_MS:%', array_to_string(samples, ',');
end $after$;
reset role;
load 'auto_explain';
select set_config('auto_explain.log_min_duration', '0', true),
  set_config('auto_explain.log_analyze', 'on', true),
  set_config('auto_explain.log_timing', 'off', true),
  set_config('auto_explain.log_buffers', 'off', true),
  set_config('auto_explain.log_nested_statements', 'on', true),
  set_config('auto_explain.log_level', 'notice', true),
  set_config('client_min_messages', 'notice', true);
do $current_plan_start$ begin raise notice 'OWNER_POLICY_CURRENT_PLAN_BEGIN'; end $current_plan_start$;
set local role authenticated;
select public.financial_summary('${workId}'::uuid, date '${FIXTURE_DATE}');
reset role;
do $current_plan_end$ begin raise notice 'OWNER_POLICY_CURRENT_PLAN_END'; end $current_plan_end$;
select set_config('auto_explain.log_min_duration', '-1', true);
do $policy_update$
declare table_name text;
begin
  foreach table_name in array array[
    'counterparties', 'financial_accounts', 'funding_sources', 'operations', 'operation_items',
    'finance_events', 'commitment_effects', 'recognition_effects', 'loans', 'loan_effects',
    'obligations', 'installments', 'installment_adjustments', 'payments', 'supplier_credit_effects',
    'payment_allocations', 'cash_entries', 'budget_versions', 'budget_lines', 'forecast_versions',
    'forecast_lines', 'scope_items', 'categories'
  ] loop
    execute format(
      'alter policy %I on public.%I using (work_id = any (select w.id from public.works as w where w.owner_id = (select auth.uid())))',
      table_name || '_owner_select', table_name
    );
  end loop;
end $policy_update$;
select set_config('auto_explain.log_min_duration', '0', true);
do $setbased_plan_start$ begin raise notice 'OWNER_POLICY_SETBASED_PLAN_BEGIN'; end $setbased_plan_start$;
set local role authenticated;
select public.financial_summary('${workId}'::uuid, date '${FIXTURE_DATE}');
reset role;
do $setbased_plan_end$ begin raise notice 'OWNER_POLICY_SETBASED_PLAN_END'; end $setbased_plan_end$;
select set_config('auto_explain.log_min_duration', '-1', true);
set local role authenticated;
do $setbased$
declare samples double precision[] := array[]::double precision[]; started_at timestamptz; sample integer;
begin
  for sample in 1..25 loop
    started_at := clock_timestamp();
    perform public.financial_summary('${workId}'::uuid, date '${FIXTURE_DATE}');
    if sample > 5 then
      samples := array_append(samples, (extract(epoch from clock_timestamp() - started_at) * 1000)::double precision);
    end if;
  end loop;
  raise notice 'SUMMARY_SETBASED_POLICY_MS:%', array_to_string(samples, ',');
end $setbased$;
commit;`;
    const result = runDocker(["exec", container, "psql", "-X", "-U", "supabase_admin", "-d", temporaryDatabase, "-q", "-tA", "-c", sql]);
    const parseSamples = (label: string) => {
      const match = String(result.stderr).match(new RegExp(`${label}:([^\\r\\n]+)`));
      if (!match) throw new Error(`Missing ${label} output from local ANALYZE comparison.`);
      return match[1].split(",").map(Number);
    };
    const before = parseSamples("SUMMARY_BEFORE_ANALYZE_MS");
    const after = parseSamples("SUMMARY_AFTER_ANALYZE_MS");
    const setBased = parseSamples("SUMMARY_SETBASED_POLICY_MS");
    const notices = String(result.stderr);
    const planSection = (start: string, end: string) => {
      const from = notices.indexOf(start);
      const to = from < 0 ? -1 : notices.indexOf(end, from + start.length);
      return from < 0 || to < 0 ? "" : notices.slice(from + start.length, to);
    };
    const currentPlan = planSection("OWNER_POLICY_CURRENT_PLAN_BEGIN", "OWNER_POLICY_CURRENT_PLAN_END");
    const setBasedPlan = planSection("OWNER_POLICY_SETBASED_PLAN_BEGIN", "OWNER_POLICY_SETBASED_PLAN_END");
    const summarizePlan = (plan: string) => ({
      captured: plan.length > 0,
      bytes: Buffer.byteLength(plan),
      ownsWorkRowFilterCount: (plan.match(/Filter:\s*public\.owns_work\(work_id\)/g) ?? []).length,
      ownerSubplanCount: (plan.match(/(?:hashed )?(?:SubPlan|InitPlan)/g) ?? []).length,
      ownerPredicateLines: plan.split(/\r?\n/).filter((line) => /owns_work|SubPlan|InitPlan|work_id = ANY/i.test(line)).slice(0, 12),
    });
    return {
      database: temporaryDatabase,
      before: { p95Ms: p95(before), medianMs: [...before].sort((a, b) => a - b)[10] },
      after: { p95Ms: p95(after), medianMs: [...after].sort((a, b) => a - b)[10] },
      setBasedPolicy: { p95Ms: p95(setBased), medianMs: [...setBased].sort((a, b) => a - b)[10] },
      currentPlan: summarizePlan(currentPlan),
      setBasedPlan: summarizePlan(setBasedPlan),
      samplesPerPhase: before.length,
      warmupsPerPhase: 5,
      statisticsBefore: String(result.stdout).split(/\r?\n/).filter((line) => line.startsWith("STAT_ROWS_BEFORE:") || line.startsWith("TABLE_STATS_BEFORE:")),
      statisticsAfter: String(result.stdout).split(/\r?\n/).filter((line) => line.startsWith("STAT_ROWS_AFTER:") || line.startsWith("TABLE_STATS_AFTER:")),
      originalDatabaseAnalyzed: false,
      temporaryDatabaseDroppedAfterComparison: true,
    };
  } finally {
    if (archiveMayExist) {
      runDocker(["exec", container, "rm", "-f", "--", archivePath]);
      archiveMayExist = false;
      runDocker(["exec", container, "test", "!", "-e", archivePath]);
    }
    if (created) {
      const identitySql = `select datname || '|' || pg_catalog.pg_get_userbyid(datdba) from pg_catalog.pg_database where datname = '${temporaryDatabase}'`;
      const identity = String(runDocker(["exec", container, "psql", "-X", "-U", "supabase_admin", "-d", "postgres", "-tA", "-c", identitySql]).stdout).trim();
      if (identity !== `${temporaryDatabase}|supabase_admin`) throw new Error(`Refusing to drop unexpected database: ${identity}`);
      runDocker(["exec", container, "dropdb", "-U", "supabase_admin", temporaryDatabase]);
      const remaining = String(runDocker(["exec", container, "psql", "-X", "-U", "supabase_admin", "-d", "postgres", "-tA", "-c", existsSql]).stdout).trim();
      if (remaining !== "0") throw new Error(`Temporary database ${temporaryDatabase} remains after cleanup.`);
    }
  }
}

function p95(samples: number[]) {
  return [...samples].sort((a, b) => a - b)[Math.ceil(samples.length * 0.95) - 1];
}

function measureSummaryInsidePostgres(workId: string, actorId: string) {
  const root = assertLocalFixtureTarget(workId, actorId, randomUUID());
  const container = `supabase_db_${PROJECT_ID}`;
  const sql = `begin read only;
set local role authenticated;
set local request.jwt.claim.sub = '${actorId}';
do $measure$
declare
  samples double precision[] := array[]::double precision[];
  started_at timestamptz;
  sample integer;
begin
  for sample in 1..25 loop
    started_at := clock_timestamp();
    perform public.financial_summary('${workId}'::uuid, date '${FIXTURE_DATE}');
    if sample > 5 then
      samples := array_append(samples, (extract(epoch from clock_timestamp() - started_at) * 1000)::double precision);
    end if;
  end loop;
  raise notice 'SUMMARY_DATABASE_MS:%', array_to_string(samples, ',');
end $measure$;
rollback;`;
  const result = spawnSync("docker", [
    "exec", container, "psql", "-X", "-U", "supabase_admin", "-d", "postgres", "-q", "-tA", "-c", sql,
  ], {
    cwd: root,
    encoding: "utf8",
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.error || result.status !== 0) {
    throw new Error(`Read-only database summary profile failed: ${result.error?.message ?? result.stderr}`);
  }
  const match = String(result.stderr).match(/SUMMARY_DATABASE_MS:([^\r\n]+)/);
  if (!match) throw new Error("Missing SUMMARY_DATABASE_MS output from the read-only database profile.");
  const samples = match[1].split(",").map(Number);
  const sorted = [...samples].sort((left, right) => left - right);
  return {
    p95Ms: Number(p95(samples).toFixed(2)),
    medianMs: Number(sorted[Math.floor(sorted.length / 2)].toFixed(2)),
    minMs: Number(sorted[0].toFixed(2)),
    maxMs: Number(sorted.at(-1)?.toFixed(2) ?? "0"),
    samplesMs: samples.map((sample) => Number(sample.toFixed(2))),
    warmups: 5,
    readOnlyTransaction: true,
  };
}

function captureSummaryExecutionPlan(workId: string, actorId: string) {
  const root = assertLocalFixtureTarget(workId, actorId, randomUUID());
  const container = `supabase_db_${PROJECT_ID}`;
  const sql = `begin read only;
load 'auto_explain';
set local auto_explain.log_min_duration = 0;
set local auto_explain.log_analyze = on;
set local auto_explain.log_timing = off;
set local auto_explain.log_buffers = on;
set local auto_explain.log_nested_statements = on;
set local auto_explain.log_level = 'notice';
set local client_min_messages = 'notice';
set local request.jwt.claim.sub = '${actorId}';
set local role authenticated;
select public.financial_summary('${workId}'::uuid, date '${FIXTURE_DATE}');
rollback;`;
  const result = spawnSync("docker", [
    "exec", container, "psql", "-X", "-U", "supabase_admin", "-d", "postgres", "-q", "-tA", "-c", sql,
  ], {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.error || result.status !== 0) {
    throw new Error(`Session-local auto_explain capture failed: ${result.error?.message ?? result.stderr}`);
  }
  const plans = String(result.stderr).split(/(?=NOTICE:\s+duration:\s+[\d.]+\s+ms\s+plan:)/)
    .flatMap((block) => {
      const duration = block.match(/NOTICE:\s+duration:\s+([\d.]+)\s+ms\s+plan:/);
      if (!duration) return [];
      const lines = block.split(/\r?\n/);
      const query = lines.find((line) => line.startsWith("Query Text:"))?.slice("Query Text:".length).trim() ?? "unknown";
      const planLines = lines.filter((line) => /actual rows=|loops=|Index Scan|Seq Scan|Bitmap|Hash Join|Nested Loop|Merge Join|CTE Scan|Sort|Buffers:|Rows Removed|SubPlan|InitPlan|Function Scan|Filter:|Index Cond:/.test(line));
      return [{ durationMs: Number(duration[1]), query: query.replace(/\s+/g, " ").slice(0, 180), planLines }];
    })
    .sort((left, right) => right.durationMs - left.durationMs)
    .slice(0, 20);
  if (plans.length === 0) throw new Error("auto_explain returned no statement plans for financial_summary.");
  return {
    statementPlansCaptured: plans.length,
    slowestStatements: plans.map(({ durationMs, query }) => ({ durationMs, query })),
    financialSummaryPlan: plans.find((plan) => plan.query.toLowerCase() === "with") ?? null,
  };
}

type CallLatency = {
  samplesMs: number[];
  p95Ms: number;
  medianMs: number;
  minMs: number;
  maxMs: number;
};

async function measureCalls<T>(run: () => Promise<T>, warmupCount = 5, sampleCount = 20): Promise<CallLatency> {
  for (let index = 0; index < warmupCount; index += 1) await run();
  const samplesMs: number[] = [];
  for (let index = 0; index < sampleCount; index += 1) {
    const startedAt = performance.now();
    await run();
    samplesMs.push(performance.now() - startedAt);
  }
  const sorted = [...samplesMs].sort((a, b) => a - b);
  return {
    samplesMs,
    p95Ms: p95(samplesMs),
    medianMs: sorted[Math.floor(sorted.length / 2)],
    minMs: sorted[0],
    maxMs: sorted.at(-1) ?? 0,
  };
}

function readFinancialSummaryStatementStats() {
  const root = assertLocalFixtureTarget(randomUUID(), randomUUID(), randomUUID());
  const container = "supabase_db_" + PROJECT_ID;
  const query = "select json_build_object('calls', coalesce(sum(calls), 0), 'totalExecMs', coalesce(sum(total_exec_time), 0), 'sharedHits', coalesce(sum(shared_blks_hit), 0))::text from pg_stat_statements where query ilike '%pgrst_source%' and query ilike '%financial_summary%'";
  const result = spawnSync("docker", [
    "exec", container, "psql", "-X", "-U", "supabase_admin", "-d", "postgres", "-q", "-tA", "-c", query,
  ], {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 1024 * 1024,
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.error || result.status !== 0) {
    throw new Error("Could not read local pg_stat_statements for the summary RPC.");
  }
  return JSON.parse(String(result.stdout).trim()) as { calls: number; totalExecMs: number; sharedHits: number };
}
async function measureCallsWithHttp<T>(
  client: Scenario["userA"]["client"],
  run: () => Promise<T>,
  warmupCount = 5,
  sampleCount = 20,
  captureDatabaseStats = false,
) {
  const instrumentedClient = client as unknown as { rest: { fetch: typeof fetch } };
  const originalFetch = instrumentedClient.rest.fetch;
  const observations: Array<{
    path: string;
    status: number;
    headersReceivedMs: number;
    bodyCompleteMs: number | null;
    responseBytes: number | null;
    contentLength: string | null;
    serverTiming: string | null;
    proxyLatency: number | null;
    upstreamLatency: number | null;
    databaseExecMs: number | null;
    databaseCallsDelta: number | null;
    clientWallMs: number;
  }> = [];
  const responseBodies: Promise<ArrayBuffer>[] = [];
  let captureSamples = false;
  try {
    instrumentedClient.rest.fetch = async (input, init) => {
      const requestUrl = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const startedAt = performance.now();
      const response = await originalFetch(input, init);
      if (!captureSamples) return response;
      const numberHeader = (name: string) => {
        const value = response.headers.get(name);
        return value === null || !Number.isFinite(Number(value)) ? null : Number(value);
      };
      const observation = {
        path: new URL(requestUrl).pathname,
        status: response.status,
        headersReceivedMs: Number((performance.now() - startedAt).toFixed(2)),
        bodyCompleteMs: null as number | null,
        responseBytes: null as number | null,
        contentLength: response.headers.get("content-length"),
        serverTiming: response.headers.get("server-timing"),
        proxyLatency: numberHeader("x-kong-proxy-latency"),
        upstreamLatency: numberHeader("x-kong-upstream-latency"),
        databaseExecMs: null as number | null,
        databaseCallsDelta: null as number | null,
        clientWallMs: 0,
      };
      observations.push(observation);
      responseBodies.push(response.clone().arrayBuffer().then((body) => {
        observation.bodyCompleteMs = Number((performance.now() - startedAt).toFixed(2));
        observation.responseBytes = body.byteLength;
        return body;
      }));
      return response;
    };

    for (let index = 0; index < warmupCount; index += 1) await run();
    let previousDatabaseStats = captureDatabaseStats ? readFinancialSummaryStatementStats() : null;
    captureSamples = true;
    const samplesMs: number[] = [];
    for (let index = 0; index < sampleCount; index += 1) {
      const startedAt = performance.now();
      await run();
      const wallMs = performance.now() - startedAt;
      samplesMs.push(wallMs);
      const observation = observations[index];
      if (!observation) throw new Error("Missing HTTP timing observation for a summary sample.");
      observation.clientWallMs = Number(wallMs.toFixed(2));
      if (captureDatabaseStats && previousDatabaseStats) {
        const currentDatabaseStats = readFinancialSummaryStatementStats();
        const callDelta = currentDatabaseStats.calls - previousDatabaseStats.calls;
        const statementDelta = currentDatabaseStats.totalExecMs - previousDatabaseStats.totalExecMs;
        observation.databaseCallsDelta = callDelta;
        observation.databaseExecMs = callDelta === 1 ? Number(statementDelta.toFixed(2)) : null;
        previousDatabaseStats = currentDatabaseStats;
      }
    }
    await Promise.all(responseBodies);
    if (observations.length !== sampleCount) {
      throw new Error(`Expected ${sampleCount} HTTP timing observations, got ${observations.length}.`);
    }
    const summarize = (values: number[]) => {
      const sorted = [...values].sort((left, right) => left - right);
      return {
        p95Ms: Number(p95(values).toFixed(2)),
        medianMs: Number(sorted[Math.floor(sorted.length / 2)].toFixed(2)),
        minMs: Number(sorted[0].toFixed(2)),
        maxMs: Number(sorted.at(-1)?.toFixed(2) ?? "0"),
      };
    };
    const latency = summarize(samplesMs);
    const headerLatency = summarize(observations.map((observation) => observation.headersReceivedMs));
    const bodyLatency = summarize(observations.flatMap((observation) => observation.bodyCompleteMs === null ? [] : [observation.bodyCompleteMs]));
    const upstreamLatency = summarize(observations.flatMap((observation) => observation.upstreamLatency === null ? [] : [observation.upstreamLatency]));
    const databaseExecutions = observations.flatMap((observation) => observation.databaseExecMs === null ? [] : [observation.databaseExecMs]);
    const databaseExecution = captureDatabaseStats ? {
      pairedSamples: databaseExecutions.length,
      exactSingleCallDeltas: observations.filter((observation) => observation.databaseCallsDelta === 1).length,
      p95Ms: databaseExecutions.length > 0 ? Number(p95(databaseExecutions).toFixed(2)) : null,
      medianMs: databaseExecutions.length > 0 ? Number([...databaseExecutions].sort((a, b) => a - b)[Math.floor(databaseExecutions.length / 2)].toFixed(2)) : null,
      samplesMs: databaseExecutions,
    } : undefined;
    return {
      latency: { samplesMs, ...latency },
      http: {
        clientWall: latency,
        headersReceived: headerLatency,
        bodyComplete: bodyLatency,
        kongUpstream: upstreamLatency,
        databaseExecution,
        observations,
        sampleCount,
        warmupCount,
      },
    };
  } finally {
    captureSamples = false;
    instrumentedClient.rest.fetch = originalFetch;
  }
}

async function measureSummaryRpcLayers(client: Scenario["userA"]["client"], workId: string, actorId: string) {
  const { data: rawData, error } = await client.rpc("financial_summary", { p_work_id: workId, p_as_of: FIXTURE_DATE });
  if (error) throw error;
  const schemaLatency = await measureCalls(async () => financialSummarySchema.parse(rawData));
  return {
    schemaOnlyP95Ms: Number(schemaLatency.p95Ms.toFixed(4)),
    schemaOnlyMedianMs: Number(schemaLatency.medianMs.toFixed(4)),
    database: measureSummaryInsidePostgres(workId, actorId),
    executionPlan: process.env.CONSTRULINK_CAPTURE_RPC_PLAN === "true"
      ? captureSummaryExecutionPlan(workId, actorId)
      : undefined,
    samples: 20,
    warmups: 5,
  };
}

describe("financial summary and initial activity performance", () => {
  let scenario: Scenario | undefined;

  afterEach(async () => {
    if (scenario) {
      deleteLocalFinancialFixtures([scenario.workA]);
      deleteLocalBudgetFixtures([scenario.workA]);
      await scenario.cleanup();
    }
    scenario = undefined;
  });

  it("measures p95 read-model latency with 10,000 owner-scoped financial events", async () => {
    scenario = await createScenario();
    const client = scenario.userA.client;
    const category = await client.from("categories")
      .insert({ work_id: scenario.workA, name: "Performance fixture" }).select("id").single();
    if (category.error) throw category.error;
    const scope = await client.from("scope_items").insert({
      work_id: scenario.workA,
      name: "Item sintético",
      item_type: "material",
      category_id: category.data.id,
      unit: "un",
    }).select("id").single();
    if (scope.error) throw scope.error;
    const counterparty = await client.from("counterparties")
      .insert({ work_id: scenario.workA, name: "Fornecedor sintético" }).select("id").single();
    if (counterparty.error) throw counterparty.error;

    const commitment = await executeFinancialCommand(client, scenario.workA, randomUUID(), {
      version: 1,
      type: "confirm_commitment",
      occurredOn: FIXTURE_DATE,
      counterpartyId: counterparty.data.id,
      items: [{ scopeItemId: scope.data.id, quantity: "10000", unitPrice: "0.01" }],
    });
    if (commitment.type !== "confirm_commitment") throw new Error("Expected confirmed commitment fixture.");
    const syntheticCount = EVENT_COUNT - 1;
    seedSyntheticRecognitionEvents(scenario.workA, scenario.userA.id, commitment.operationItemIds[0], syntheticCount);

    const count = await client.from("finance_events").select("id", { count: "exact", head: true }).eq("work_id", scenario.workA);
    if (count.error) throw count.error;
    expect(count.count).toBe(EVENT_COUNT);
    const recognition = await client.from("recognition_effects")
      .select("amount_delta_cents", { count: "exact", head: true }).eq("work_id", scenario.workA);
    if (recognition.error) throw recognition.error;
    expect(recognition.count).toBe(syntheticCount);

    const summary = await fetchFinancialSummary(client, scenario.workA, FIXTURE_DATE);
    expect(summary.recognized.construction).toBe("9999");
    expect(summary.commitmentOpen.construction).toBe("1");
    const firstPage = await fetchFinancialActivity(client, scenario.workA, { limit: 50 });
    expect(firstPage).toHaveLength(50);

    const summaryLatency = process.env.CONSTRULINK_CAPTURE_RPC_PROFILE === "true"
      ? await measureCallsWithHttp(client, () => fetchFinancialSummary(client, scenario!.workA, FIXTURE_DATE), 5, 20, true)
      : await measureCalls(() => fetchFinancialSummary(client, scenario!.workA, FIXTURE_DATE));
    const measuredSummaryLatency = "latency" in summaryLatency ? summaryLatency.latency : summaryLatency;
    const activityLatency = await measureCalls(() => fetchFinancialActivity(client, scenario!.workA, { limit: 50 }));

    console.info("Construlink 10,000-event performance sample", JSON.stringify({
      eventCount: count.count,
      summaryRpcP95Ms: Number(measuredSummaryLatency.p95Ms.toFixed(2)),
      summaryRpcMedianMs: Number(measuredSummaryLatency.medianMs.toFixed(2)),
      summaryRpcMinMs: Number(measuredSummaryLatency.minMs.toFixed(2)),
      summaryRpcMaxMs: Number(measuredSummaryLatency.maxMs.toFixed(2)),
      initialActivityRpcP95Ms: Number(activityLatency.p95Ms.toFixed(2)),
      initialActivityRpcMedianMs: Number(activityLatency.medianMs.toFixed(2)),
      initialActivityRpcMinMs: Number(activityLatency.minMs.toFixed(2)),
      initialActivityRpcMaxMs: Number(activityLatency.maxMs.toFixed(2)),
      measuredSamplesPerReadModel: measuredSummaryLatency.samplesMs.length,
      warmupCallsPerReadModel: 5,
      runtime: process.version,
      platform: `${platform()} ${release()}`,
      cpu: cpus()[0]?.model ?? "unknown",
      logicalCpus: cpus().length,
      hostMemoryGiB: Number((totalmem() / 1024 ** 3).toFixed(1)),
      authenticatedApiRoundTrip: true,
    }));

    if ("http" in summaryLatency) {
      console.info("Construlink HTTP timing on acceptance samples", JSON.stringify(summaryLatency.http));
    }
    if (process.env.CONSTRULINK_COMPARE_OWNER_POLICY === "true") {
      console.info("Construlink isolated owner-policy comparison", JSON.stringify(
        compareSummaryOwnerPolicies(scenario.workA, scenario.userA.id),
      ));
    }
    if (process.env.CONSTRULINK_CAPTURE_RPC_PROFILE === "true") {
      console.info("Construlink summary RPC layer profile", JSON.stringify(
        await measureSummaryRpcLayers(client, scenario.workA, scenario.userA.id),
      ));
    }

    expect(measuredSummaryLatency.p95Ms).toBeLessThan(1000);
    expect(activityLatency.p95Ms).toBeLessThan(2000);
  }, 360_000);
});
