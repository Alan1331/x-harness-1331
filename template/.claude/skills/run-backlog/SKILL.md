---
name: run-backlog
description: Implement ready backlogs unattended. Moves them to in-progress, then needs-review. Makes the review artifact and runs unit tests.
argument-hint: <count> | <n> <n> ...
disable-model-invocation: true
---

# /run-backlog

Follow `harness/RULES.md`. Run without questions. Never wait for the developer.
Examples: `/run-backlog 4` (four backlogs in `ready`, lowest number first). `/run-backlog 3 7 9` (these backlogs).

## 0. Select
1. Run the engineer-sync skill: pull, then check owners.
2. Run `node harness/bin/harness.mjs list ready`. Take only backlogs that you own or that have no owner. Skip the others and say why.
3. Handle backlogs one at a time. Do each backlog fully before the next one.

## 1. Build (status: in-progress)
For each backlog `n`:
1. `harness.mjs status <n> in-progress`.
2. `harness.mjs worktree <n>`. Work only inside the folder that it prints.
3. Read the backlog, `harness/docs/codebase-map.md`, and the standards. Use the karpathy-guidelines skill. Use `frontend-design` for UI work.
4. Write the tests first or together with the code. Cover each test case in the backlog.
5. Implement the plan. Write the minimum code. Do not change anything that the backlog does not need.
6. Security, while you code. Apply `harness/standards/security.md`. Always check: parameterized queries, owner checks on each resource (IDOR), auth on each route, rate limit on each public route, input validation, no secrets in code.
7. New package: audit it first (see the Packages section in the security standard). Then run `harness.mjs audit-add`. The hook blocks unaudited installs.
8. Commit often in the worktree with short messages. Push the branch `backlog/<n>-<slug>` if a remote exists.
9. Record progress with `harness.mjs note <n> "<text>"`.
10. If you are blocked and cannot continue: write the blocker with `note`, leave the status as `in-progress`, and go to the next backlog.

## 2. Review (status: needs-review)
1. Check each STRIDE defense, each PII rule, and each security checklist item with evidence. Search the logs, errors, and test data in your diff for PII. Fix a failing item. Do not mark it done without proof.
2. Run the audit tool for each ecosystem. Fix new findings.
3. Make the review artifact first. Follow `harness/standards/review-guideline.md`. Publish it as a Claude Artifact (read the artifacts guide first). If the Artifact tool is not available, write `harness/reviews/<n>.md`.
4. `harness.mjs set <n> review "<link>"`. Then `harness.mjs status <n> needs-review`.
5. Now run the tests from `harness/config.json` (`tests.command`). Measure coverage. Compare it with `tests.coverage`.
6. Add the result to the review artifact (section "Test result").

## 3. Decide
- **Pass** (all tests pass, coverage at or above target): Propose "done". Do not move it. Say: "Type /approve <n> to mark it done."
- **Fail**: Do not hide it.
  1. Write the failing tests and the cause with `harness.mjs note`.
  2. Find what you need to fix it (for example a missing requirement, access, test data, or a decision). Write the questions in the backlog under "Open assumptions".
  3. `harness.mjs status <n> in-progress`.
  4. Tell the developer in the final report. The next run uses the answers.

## 4. Finish
1. Sync the tracker (see `change-tracker`, "How to sync later").
2. Remove finished worktrees only after the developer approves done.
3. Final report. One table: backlog, status, tests, coverage, review link, open questions. Use ASD-STE100.
