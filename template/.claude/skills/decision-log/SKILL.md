---
name: decision-log
description: Show the append-only decision log of a backlog (what the agent decided, why, and the evidence).
argument-hint: <n>
---

# /decision-log

Read only. The log is written by `/run-backlog` through `harness.mjs log`. Nobody can edit old rows.

1. Run `node harness/bin/harness.mjs log-show <n>`.
2. Show it as a table: time, phase, decision, why, evidence, result.
3. Point out: rows that were replaced by a later row for the same decision, each `pause` and `resume` row, and each row with result `-` or a failure. If there is no log, say so.
