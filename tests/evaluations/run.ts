import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

type Fixture = {
  id: string;
  transcript: string;
  expected?: {
    tasks?: Array<{
      titleContains?: string;
      assignee?: string | null;
      assigneeContains?: string;
      deadline?: string | null;
      deadlineContains?: string;
      evidenceContains?: string;
    }>;
    maxTasks?: number;
    summaryContains?: string[];
  };
  forbidden?: string[];
  notes?: string;
};

type EvalResult = {
  id: string;
  status: "pass" | "fail" | "skip";
  reasons: string[];
};

function loadFixtures(dir: string): Fixture[] {
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort();
  return files.map((file) => JSON.parse(fs.readFileSync(path.join(dir, file), "utf8")) as Fixture);
}

function validateFixtureShape(f: Fixture): string[] {
  const issues: string[] = [];
  if (!f.id) issues.push("missing id");
  if (!f.transcript || !f.transcript.trim()) issues.push("missing transcript");
  if (!f.expected) issues.push("missing expected");
  if (!Array.isArray(f.forbidden)) issues.push("missing forbidden[]");
  if (!f.notes) issues.push("missing notes");
  return issues;
}

function includesCI(hay: string | null | undefined, needle: string): boolean {
  return (hay ?? "").toLowerCase().includes(needle.toLowerCase());
}

async function runLive() {
  const root = process.cwd();
  const { loadLLMConfig } = await import(
    pathToFileURL(path.join(root, "src/lib/server/llm/config.ts")).href
  );
  const { createOpenAICompatibleProvider } = await import(
    pathToFileURL(path.join(root, "src/lib/server/llm/openai-compatible.ts")).href
  );
  const { analyzeMeeting } = await import(
    pathToFileURL(path.join(root, "src/lib/server/analysis/analyze-meeting.ts")).href
  );

  // Load .env.local if present (no printing of values)
  const envPath = path.join(root, ".env.local");
  const fileEnv: Record<string, string> = {};
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
      const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (m && m[1] && m[2] !== undefined) fileEnv[m[1]] = m[2];
    }
  }
  const config = loadLLMConfig({ ...process.env, ...fileEnv });
  const provider = createOpenAICompatibleProvider(config);

  const fixtures = loadFixtures(path.join(root, "tests/fixtures/evaluations"));
  const results: EvalResult[] = [];

  for (const f of fixtures) {
    try {
      const result = await analyzeMeeting({ transcript: f.transcript, provider });
      const reasons: string[] = [];
      const tasks = result.tasks;
      const expectedTasks = f.expected?.tasks ?? [];
      if (f.expected?.tasks) {
        if (tasks.length !== expectedTasks.length && f.expected?.maxTasks === undefined) {
          // allow maxTasks-only fixtures
          if (!(expectedTasks.length === 0 && tasks.length === 0)) {
            // soft check: count mismatch
          }
        }
      }
      if (expectedTasks.length > 0 && tasks.length !== expectedTasks.length) {
        reasons.push(`task count expected ${expectedTasks.length}, got ${tasks.length}`);
      }
      if (typeof f.expected?.maxTasks === "number" && tasks.length > f.expected.maxTasks) {
        reasons.push(`task count ${tasks.length} > maxTasks ${f.expected.maxTasks}`);
      }
      if (expectedTasks.length === 0 && f.expected?.tasks && tasks.length !== 0) {
        reasons.push(`expected no tasks, got ${tasks.length}`);
      }
      expectedTasks.forEach((exp, i) => {
        const t = tasks[i];
        if (!t) {
          reasons.push(`missing task ${i + 1}`);
          return;
        }
        if (exp.titleContains && !includesCI(t.title, exp.titleContains))
          reasons.push(`task ${i + 1} title missing "${exp.titleContains}"`);
        if (exp.assigneeContains && !includesCI(t.assignee, exp.assigneeContains))
          reasons.push(`task ${i + 1} assignee missing "${exp.assigneeContains}"`);
        if (exp.assignee !== undefined && t.assignee !== exp.assignee && !exp.assigneeContains) {
          if (exp.assignee === null && t.assignee !== null)
            reasons.push(`task ${i + 1} assignee should be null`);
          if (typeof exp.assignee === "string" && !includesCI(t.assignee, exp.assignee))
            reasons.push(`task ${i + 1} assignee expected "${exp.assignee}"`);
        }
        if (exp.deadlineContains && !includesCI(t.deadline, exp.deadlineContains))
          reasons.push(`task ${i + 1} deadline missing "${exp.deadlineContains}"`);
        if (exp.deadline !== undefined && !exp.deadlineContains) {
          if (exp.deadline === null && t.deadline !== null)
            reasons.push(`task ${i + 1} deadline should be null`);
        }
        if (exp.evidenceContains && !includesCI(t.evidence, exp.evidenceContains))
          reasons.push(`task ${i + 1} evidence missing "${exp.evidenceContains}"`);
      });
      for (const s of f.expected?.summaryContains ?? []) {
        if (!includesCI(result.summary, s)) reasons.push(`summary missing "${s}"`);
      }
      results.push({ id: f.id, status: reasons.length ? "fail" : "pass", reasons });
      console.log(
        `${reasons.length ? "FAIL" : "PASS"} ${f.id}${reasons.length ? " :: " + reasons.join("; ") : ""}`,
      );
    } catch (e: unknown) {
      const err = e as { message?: string; name?: string };
      results.push({ id: f.id, status: "fail", reasons: [String(err?.message ?? e)] });
      console.log(`FAIL ${f.id} :: ${String(err?.name ?? "Error")}`);
    }
  }

  const passed = results.filter((r) => r.status === "pass").length;
  console.log(`\nSummary: ${passed}/${results.length} passed`);
  process.exit(passed === results.length ? 0 : 1);
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const fixturesDir = path.join(process.cwd(), "tests/fixtures/evaluations");
  const fixtures = loadFixtures(fixturesDir);

  // Always validate fixture integrity (no network).
  let invalid = 0;
  for (const f of fixtures) {
    const issues = validateFixtureShape(f);
    if (issues.length) {
      invalid++;
      console.log(`INVALID ${f.id ?? "unknown"} :: ${issues.join(", ")}`);
    } else {
      console.log(`FIXTURE OK ${f.id}`);
    }
  }
  console.log(`\nFixtures: ${fixtures.length}, invalid: ${invalid}`);

  const live = args.has("--live");
  const confirmed = args.has("--confirm-live");
  if (!live) {
    console.log(
      "Dry-run mode: no LLM calls were made. Use --live --confirm-live to run against real provider.",
    );
    process.exit(invalid ? 1 : 0);
  }
  if (!confirmed) {
    console.log("Refusing to run live evaluation without --confirm-live.");
    process.exit(2);
  }
  if (invalid) {
    console.log("Fix invalid fixtures before live run.");
    process.exit(1);
  }

  await runLive();
}

main().catch((e) => {
  console.error("Evaluation runner error:", e?.name ?? "Error");
  process.exit(1);
});
