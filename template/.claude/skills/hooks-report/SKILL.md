---
name: hooks-report
description: Show which hooks failed or blocked in this project, grouped by rule. Safe to paste into an issue on the harness repo.
argument-hint: [days]   (default 30)
---

# /hooks-report

Read only. For the full guided flow (self-test, review of repeated blocks, where to send it), use `/hook-report`.

1. Run `node harness/bin/harness.mjs hooks-report --days <days>`. Use 30 if no number was given.
2. Show the markdown as it is. Do not add data that is not in it.
3. Say in two lines: how many hook failures (crashes) there are, and which block rule repeats most. A crash is a bug to report. A repeated block is either an agent that retried, or a rule that is too strict.
