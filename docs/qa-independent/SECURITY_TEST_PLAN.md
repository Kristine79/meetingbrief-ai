# Security Test Plan

| Threat           | Description                                            | Severity |
| :--------------- | :----------------------------------------------------- | :------- |
| Prompt Injection | Attempting to override system prompt via meeting text. | P0       |
| XSS              | Malicious JS in the meeting transcript.                | P0       |
| Data Leakage     | Sensitive info in logs.                                | P1       |
| API Abuse        | Sending huge payloads to exhaust quota.                | P1       |

## Procedures

- Automated checks: JSON schema validation, length constraints.
- Manual checks: Red-teaming prompts on the AI response logic.
