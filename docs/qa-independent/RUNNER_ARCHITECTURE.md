# Evaluation Runner Documentation

## Architecture

The runner is an autonomous Node.js script. It separates test definition (`golden-dataset.json`) from execution logic (`runner.js`).

## Metrics

- **Latency**: Time from request start to response finish.
- **Success Rate**: Ratio of 200 OK responses to total requests.
- **Failure Categories**: 429 (Rate Limit), 5xx (Server Error), Timeout, Validation Error.

## Safety

- Default `dry-run` prevents accidental API exposure.
- `isLive` opt-in is mandatory for network interaction.
- Mock server (`mock-server.js`) allows testing error handlers without real LLM calls.

## Adding Scenarios

1. Edit `golden-dataset.json`.
2. Add ID to `smoke-suite.json` or `core-suite.json`.
