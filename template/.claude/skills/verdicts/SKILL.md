---
name: verdicts
description: Show the test verdicts of a backlog. Each test case is VERIFIED, NOT_VERIFIED, INCONCLUSIVE, or has no verdict.
argument-hint: <n>
---

# /verdicts

Read only.

1. Run `node harness/bin/harness.mjs verdicts <n>`. Then run `node harness/bin/harness.mjs verdict-check <n>`.
2. Show a table: test case, verdict, surface where it ran, note.
3. Say the result in one line: "ready to propose done" if every case is VERIFIED, or list each case that is not. INCONCLUSIVE and "no verdict" count as not passed.
