# Independent Evaluation Runner

## Commands

Run from `tests/evaluations/independent/`:

```bash
# Dry run (no HTTP requests, validates dataset shape only)
node runner.js smoke
node runner.js core

# Live run (real HTTP requests to app API)
node runner.js smoke --live --url=http://localhost:3200/api/analyze
node runner.js core --live --url=http://localhost:3200/api/analyze
```

Options:
- `smoke|core|golden` — suite selection (default: `smoke`)
- `--live` — perform real HTTP POST requests
- `--url=<endpoint>` — API endpoint (default: `http://localhost:3200/api/analyze`)
- `--timeout-ms=<ms>` — request timeout (default: 15000)

## What it checks (live)

- HTTP request/response handling and timeout
- HTTP status and JSON parsing
- Success contract: `summary`, `tasks[]` with `id,title,assignee,deadline,evidence`
- Error contract: `{error:{code,message},requestId}`
- Basic headers (`content-type`, `cache-control`, `x-request-id`)
- Dataset expectations (task count/fields/evidence presence heuristics)

## Reports

Writes JSON + Markdown reports to `tests/evaluations/independent/reports/`.

## Notes

- Dry-run makes no network calls.
- Live run against mock mode validates contract/integration, **not** real LLM semantic quality.
- Golden semantic quality requires real LLM key and separate manual review.
