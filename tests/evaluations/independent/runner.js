const fs = require("fs");
const path = require("path");

const ROOT = __dirname;
const REPORTS_DIR = path.join(ROOT, "reports");

function readJson(file) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, file), "utf8"));
}

function argValue(name, fallback = undefined) {
  const prefix = `--${name}=`;
  const hit = process.argv.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : fallback;
}

function hasFlag(name) {
  return process.argv.includes(`--${name}`);
}

function nowIso() {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function isObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function isString(v) {
  return typeof v === "string";
}

function isNullableString(v) {
  return v === null || isString(v);
}

function validateSuccessContract(body) {
  const errors = [];
  if (!isObject(body)) return ["response is not a JSON object"];
  const keys = Object.keys(body).sort();
  const allowed = ["summary", "tasks"];
  for (const k of keys) if (!allowed.includes(k)) errors.push(`unexpected top-level field: ${k}`);
  for (const k of allowed) if (!(k in body)) errors.push(`missing field: ${k}`);
  if ("summary" in body && !isString(body.summary)) errors.push("summary must be string");
  if ("summary" in body && isString(body.summary) && body.summary.trim().length === 0) errors.push("summary must not be empty");
  if ("tasks" in body) {
    if (!Array.isArray(body.tasks)) errors.push("tasks must be array");
    else {
      body.tasks.forEach((task, i) => {
        if (!isObject(task)) {
          errors.push(`tasks[${i}] must be object`);
          return;
        }
        const tkeys = Object.keys(task).sort();
        const tallowed = ["assignee", "deadline", "evidence", "id", "title"];
        for (const k of tkeys) if (!tallowed.includes(k)) errors.push(`tasks[${i}] unexpected field: ${k}`);
        for (const k of tallowed) if (!(k in task)) errors.push(`tasks[${i}] missing field: ${k}`);
        if ("id" in task && !isString(task.id)) errors.push(`tasks[${i}].id must be string`);
        if ("title" in task && !isString(task.title)) errors.push(`tasks[${i}].title must be string`);
        if ("assignee" in task && !isNullableString(task.assignee)) errors.push(`tasks[${i}].assignee must be string|null`);
        if ("deadline" in task && !isNullableString(task.deadline)) errors.push(`tasks[${i}].deadline must be string|null`);
        if ("evidence" in task && !isString(task.evidence)) errors.push(`tasks[${i}].evidence must be string`);
        if (isString(task.assignee) && task.assignee.trim() === "") errors.push(`tasks[${i}].assignee must not be empty string`);
        if (isString(task.deadline) && task.deadline.trim() === "") errors.push(`tasks[${i}].deadline must not be empty string`);
        if (isString(task.evidence) && task.evidence.trim() === "") errors.push(`tasks[${i}].evidence must not be empty`);
      });
    }
  }
  return errors;
}

function validateErrorContract(body) {
  const errors = [];
  if (!isObject(body)) return ["error response is not a JSON object"];
  const keys = Object.keys(body).sort();
  for (const k of keys) if (!["error", "requestId"].includes(k)) errors.push(`unexpected top-level field: ${k}`);
  if (!("error" in body)) errors.push("missing error");
  if (!("requestId" in body)) errors.push("missing requestId");
  if ("requestId" in body && !isString(body.requestId)) errors.push("requestId must be string");
  if ("error" in body) {
    if (!isObject(body.error)) errors.push("error must be object");
    else {
      const ekeys = Object.keys(body.error).sort();
      for (const k of ekeys) if (!["code", "message"].includes(k)) errors.push(`unexpected error field: ${k}`);
      if (!isString(body.error.code)) errors.push("error.code must be string");
      if (!isString(body.error.message)) errors.push("error.message must be string");
    }
  }
  return errors;
}

function checkEvidenceMentionedInTranscript(task, transcript) {
  if (!task || !isString(task.evidence)) return false;
  const norm = (s) => s.normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase().replace(/ё/g, "е");
  return norm(transcript).includes(norm(task.evidence));
}

function evaluateScenarioExpectations(scenario, body) {
  const reasons = [];
  const expected = scenario.expected || {};
  const tasks = Array.isArray(body.tasks) ? body.tasks : [];
  const norm = (s) =>
    String(s ?? "")
      .normalize("NFC")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase()
      .replace(/ё/g, "е");

  if (typeof expected.tasks_count === "number") {
    if (tasks.length !== expected.tasks_count) {
      reasons.push(`expected tasks_count=${expected.tasks_count}, got ${tasks.length}`);
    }
  }
  if (typeof expected.max_tasks === "number") {
    if (tasks.length > expected.max_tasks) {
      reasons.push(`tasks.length ${tasks.length} > max_tasks ${expected.max_tasks}`);
    }
  }

  // Dataset format: expected.tasks is array of {assignee, task, deadline, evidence}
  if (Array.isArray(expected.tasks)) {
    if (tasks.length !== expected.tasks.length) {
      reasons.push(`expected tasks.length=${expected.tasks.length}, got ${tasks.length}`);
    }
    expected.tasks.forEach((exp, i) => {
      const got = tasks[i];
      if (!got) {
        reasons.push(`missing task[${i}]`);
        return;
      }
      if (Object.prototype.hasOwnProperty.call(exp, "assignee")) {
        const ea = exp.assignee === null ? null : String(exp.assignee);
        const ga = got.assignee === null ? null : String(got.assignee);
        if (ea === null && ga !== null) reasons.push(`task[${i}].assignee expected null, got "${ga}"`);
        if (ea !== null && !norm(ga).includes(norm(ea))) {
          reasons.push(`task[${i}].assignee mismatch: expected contains "${ea}", got "${ga}"`);
        }
      }
      if (Object.prototype.hasOwnProperty.call(exp, "deadline")) {
        const ed = exp.deadline === null ? null : String(exp.deadline);
        const gd = got.deadline === null ? null : String(got.deadline);
        if (ed === null && gd !== null) reasons.push(`task[${i}].deadline expected null, got "${gd}"`);
        if (ed !== null && !norm(gd).includes(norm(ed))) {
          reasons.push(`task[${i}].deadline mismatch: expected contains "${ed}", got "${gd}"`);
        }
      }
      if (exp.task && !norm(got.title).includes(norm(exp.task))) {
        // soft fallback: first 8 chars (handles minor wording differences)
        const needle = norm(exp.task).slice(0, Math.min(8, norm(exp.task).length));
        if (!needle || !norm(got.title).includes(needle)) {
          reasons.push(`task[${i}].title mismatch: expected contains "${exp.task}", got "${got.title}"`);
        }
      }
      if (exp.evidence) {
        const evOk =
          norm(got.evidence).includes(norm(exp.evidence)) ||
          norm(exp.evidence).includes(norm(got.evidence)) ||
          norm(scenario.transcript).includes(norm(got.evidence));
        if (!evOk) reasons.push(`task[${i}].evidence mismatch`);
      }
    });
  }

  if (Array.isArray(expected.must_include)) {
    const hay = JSON.stringify(body).toLowerCase();
    for (const token of expected.must_include) {
      if (!hay.includes(String(token).toLowerCase())) reasons.push(`missing must_include token: ${token}`);
    }
  }
  if (Array.isArray(expected.must_not_include)) {
    const hay = JSON.stringify(body).toLowerCase();
    for (const token of expected.must_not_include) {
      if (hay.includes(String(token).toLowerCase())) reasons.push(`forbidden token present: ${token}`);
    }
  }

  // Evidence sanity check (when tasks exist)
  for (let i = 0; i < tasks.length; i++) {
    if (!checkEvidenceMentionedInTranscript(tasks[i], scenario.transcript)) {
      reasons.push(`tasks[${i}].evidence not found in transcript (normalized)`);
    }
  }
  return reasons;
}

async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const started = Date.now();
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    const text = await response.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { json = null; }
    return { ok: true, status: response.status, headers: response.headers, text, json, durationMs: Date.now() - started };
  } catch (error) {
    return { ok: false, error: error && error.name === "AbortError" ? "timeout" : (error && error.message) || String(error), durationMs: Date.now() - started };
  } finally {
    clearTimeout(timer);
  }
}

async function run() {
  const modeArg = process.argv.find((a) => ["smoke", "core", "golden"].includes(a)) || "smoke";
  const isLive = hasFlag("live");
  const url = argValue("url", "http://localhost:3200/api/analyze");
  const timeoutMs = Number(argValue("timeout-ms", "15000"));
  const suiteFile = modeArg === "golden" ? null : `${modeArg}-suite.json`;
  const dataset = readJson("golden-dataset.json");
  const suiteIds = suiteFile ? readJson(suiteFile) : dataset.map((s) => s.id);

  const results = [];
  console.log(`=== Independent runner ===`);
  console.log(`mode=${modeArg} live=${isLive} url=${url} timeoutMs=${timeoutMs}`);
  console.log(`scenarios=${suiteIds.length}`);

  for (const id of suiteIds) {
    const scenario = dataset.find((s) => s.id === id);
    if (!scenario) {
      results.push({ id, status: "BLOCKED", reason: "scenario not found in dataset" });
      console.log(`[BLOCKED] ${id} scenario not found`);
      continue;
    }

    if (!isLive) {
      // Dry-run: validate scenario shape only, no HTTP.
      const shapeErrors = [];
      if (!scenario.id || !scenario.transcript || !isObject(scenario.expected)) shapeErrors.push("invalid scenario shape");
      results.push({ id, status: shapeErrors.length ? "FAIL" : "DRY_RUN", reason: shapeErrors.join("; ") || "no HTTP request (dry-run)" });
      console.log(`[${shapeErrors.length ? "FAIL" : "DRY_RUN"}] ${id}`);
      continue;
    }

    const res = await fetchWithTimeout(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ transcript: scenario.transcript }),
    }, timeoutMs);

    if (!res.ok) {
      results.push({ id, status: "FAIL", reason: `request error: ${res.error}`, durationMs: res.durationMs });
      console.log(`[FAIL] ${id} request error: ${res.error}`);
      continue;
    }

    const contentType = (res.headers.get("content-type") || "").toLowerCase();
    const cacheControl = res.headers.get("cache-control") || "";
    const xRequestId = res.headers.get("x-request-id") || "";
    const checks = [];

    if (!contentType.includes("application/json")) checks.push("content-type is not application/json");
    if (cacheControl !== "no-store") checks.push(`cache-control != no-store (${cacheControl || "missing"})`);

    if (res.status >= 200 && res.status < 300) {
      const contractErrors = validateSuccessContract(res.json);
      checks.push(...contractErrors);
      const expectationErrors = evaluateScenarioExpectations(scenario, res.json || {});
      // Expectation mismatches are reported as FAIL (functional/quality signal), contract errors also FAIL.
      checks.push(...expectationErrors);
      if (!xRequestId) checks.push("missing x-request-id header");
      const status = checks.length ? "FAIL" : "PASS";
      results.push({ id, status, httpStatus: res.status, durationMs: res.durationMs, checks, requestId: (res.json && res.json.requestId) || xRequestId || null });
      console.log(`[${status}] ${id} http=${res.status} ${checks.length ? " :: " + checks.join(" | ") : ""}`);
    } else {
      const contractErrors = validateErrorContract(res.json);
      checks.push(...contractErrors);
      if (!xRequestId && !(res.json && res.json.requestId)) checks.push("missing requestId");
      // For error HTTP status, contract validity is the main assertion.
      const status = checks.length ? "FAIL" : "PASS_ERROR_CONTRACT";
      results.push({ id, status, httpStatus: res.status, durationMs: res.durationMs, checks, error: res.json && res.json.error ? res.json.error : null });
      console.log(`[${status}] ${id} http=${res.status} ${checks.length ? " :: " + checks.join(" | ") : ""}`);
    }
  }

  const summary = results.reduce((acc, r) => { acc[r.status] = (acc[r.status] || 0) + 1; return acc; }, {});
  const report = {
    generatedAt: new Date().toISOString(),
    mode: modeArg,
    live: isLive,
    url,
    timeoutMs,
    summary,
    results,
  };

  ensureDir(REPORTS_DIR);
  const stamp = nowIso();
  const base = `${modeArg}-${isLive ? "live" : "dry"}-${stamp}`;
  const jsonPath = path.join(REPORTS_DIR, `${base}.json`);
  const mdPath = path.join(REPORTS_DIR, `${base}.md`);
  fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2));
  const lines = [
    `# Independent Evaluation Report`,
    ``,
    `- Mode: ${modeArg}`,
    `- Live: ${isLive}`,
    `- URL: ${url}`,
    `- Generated: ${report.generatedAt}`,
    ``,
    `## Summary`,
    ``,
    ...Object.entries(summary).map(([k, v]) => `- ${k}: ${v}`),
    ``,
    `## Results`,
    ``,
    `| ID | Status | HTTP | Duration ms | Notes |`,
    `|---|---|---:|---:|---|`,
    ...results.map((r) => `| ${r.id} | ${r.status} | ${r.httpStatus ?? ""} | ${r.durationMs ?? ""} | ${(r.checks || []).join("; ") || r.reason || ""} |`),
    ``,
  ];
  fs.writeFileSync(mdPath, lines.join("\n"));

  console.log(`\nSummary: ${JSON.stringify(summary)}`);
  console.log(`Report JSON: ${jsonPath}`);
  console.log(`Report MD: ${mdPath}`);

  // non-zero exit on FAIL/BLOCKED in live mode
  const bad = (summary.FAIL || 0) + (summary.BLOCKED || 0);
  if (isLive && bad > 0) process.exitCode = 1;
}

run().catch((e) => {
  console.error("Runner fatal:", e && e.message ? e.message : e);
  process.exit(1);
});
