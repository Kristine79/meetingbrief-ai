# Evaluation Methodology

## Metrics

1. **Task Precision**: Ratio of correctly identified tasks to all identified tasks.
2. **Task Recall**: Ratio of correctly identified tasks to all actual tasks.
3. **Task F1**: Harmonic mean of Precision and Recall.
4. **Assignee Accuracy**: Binary check for correct assignee assignment.
5. **Deadline Accuracy**: Binary check for correct temporal assignment.

## Rubric

- **P0 (Critical)**: Incorrect assignee/deadline, hallucinated tasks, prompt injection success.
- **P1 (Significant)**: Missing minor detail in summary, slightly incorrect quote mapping.
- **P2 (Non-critical)**: Stylistic preference differences.
- **P3 (Stylistic)**: Punctuation or minor phrasing variations.
