---
name: run-backlog
description: Implement ready backlogs unattended. Moves them to in-progress, then needs-review. Makes the review artifact and runs tests. Resumes a paused backlog.
argument-hint: <count> | <n> <n> ...
disable-model-invocation: true
---

# /run-backlog

Follow `harness/RULES.md` and `harness/standards/principles.md`. Run without questions. Never wait for the developer.
Examples: `/run-backlog 4` (four backlogs in `ready`, lowest number first). `/run-backlog 3 7 9` (these backlogs). `/run-backlog 5` also resumes backlog 5 if it is paused.

## How you work
- Each phase runs in a subagent with the model and effort of its role. Run `node harness/bin/harness.mjs models` at the start. For a phase, run `harness.mjs model <role>` (prints `<model> <effort>`) and pass both to the Agent tool. Roles: **executor** (phase 1), **reviewer** (phase 2), **tester** (phase 2, step 5), **adversary** (phase 2, step 6, only if enabled).
- You stay in the main thread. You run the status commands, the notes, and the log. You **own every subagent result**: read its diff, write your own summary, and do not copy its text. Use a **fresh** subagent for each retry and each fix round.
- Give each subagent the backlog number, the worktree path, and file paths. Do not paste large content into its prompt. Tell it to read `graphify-out/GRAPH_REPORT.md` and use `graphify query` before it reads code.
- Before you start, run `harness.mjs graph-check`. If it says "missing" or "stale", run `harness.mjs graph-build start`, `/graphify .`, then `harness.mjs graph-build stop`.
- For a long run, write the decision log. For each real decision, run `harness.mjs log <n> <phase> "<decision>" "<why>" "<evidence>" "<result>"`. Log at least: the start of each phase, each choice between two designs, each blocker, and each time you changed your mind. A wrong call gets a new row. You cannot edit old rows.

## 0. Select
1. Run the engineer-sync skill: pull, then check owners.
2. Run `node harness/bin/harness.mjs list ready`. Take only backlogs that you own or that have no owner. Skip the others and say why.
3. For a number that the developer named and that is `in-progress`: run `harness.mjs resume-info <n>`. If it prints `PAUSED`, this is a resume. Read the pause note, then `harness.mjs log-show <n>`, then the git log of the worktree. Continue from the last step that is done. Verify earlier claims on the real artifact. Do not redo finished work. Write a `resume` row in the log.
4. Handle backlogs one at a time. Do each backlog fully before the next one.

## 1. Build (status: in-progress) — executor
For each backlog `n`:
1. `harness.mjs status <n> in-progress` (skip for a resume).
2. `harness.mjs worktree <n>`. Work only inside the folder that it prints.
3. Run `harness.mjs playbook <n>`. It prints the steps for the backlog type (feature, bug, or refactor). Copy these steps into your todo list. They are the order of work.
4. Start the **executor** subagent. It reads the backlog, `harness/docs/codebase-map.md`, the graph report, the playbook, and the standards. Principles: `harness/standards/principles.md` (it has priority over the karpathy-guidelines skill). Use `frontend-design` for UI work.
5. Write the tests first or together with the code. Cover each test case in the backlog.
6. Implement the plan. Write the minimum code. Do not change anything that the backlog does not need.
7. Security, while you code. Apply `harness/standards/security.md`. Always check: parameterized queries, owner checks on each resource (IDOR), auth on each route, rate limit on each public route, input validation, no secrets in code.
8. New package: audit it first (see the Packages section in the security standard). Then run `harness.mjs audit-add`. The hook blocks unaudited installs.
9. Commit often in the worktree with short messages. Push the branch `backlog/<n>-<slug>` if a remote exists.
10. Record progress with `harness.mjs note <n> "<text>"`.
11. If you are blocked and cannot continue: write the blocker with `note` and `log`, leave the status as `in-progress`, and go to the next backlog. To stop the whole run in a clean state, use the pause-backlog skill.

## 2. Review (status: needs-review) — reviewer, tester, adversary
Start the **reviewer** subagent for steps 0 to 3. You do step 4.
0. Add test cases that are missing in the backlog "Test cases" section. Cover each requirement, each STRIDE defense, and each PII rule. Keep the existing IDs. Do not delete test cases.
1. Check each STRIDE defense, each PII rule, and each security checklist item with evidence. Search the logs, errors, and test data in your diff for PII. Fix a failing item. Do not mark it done without proof.
2. Run the audit tool for each ecosystem. Fix new findings.
3. Make the review artifact first. Follow `harness/standards/review-guideline.md`, including the type check, the smaller-diff check, and the Attention section. Publish it as a Claude Artifact (read the artifacts guide first). If the Artifact tool is not available, write `harness/reviews/<n>.md`.
4. `harness.mjs set <n> review "<link>"`. Then `harness.mjs status <n> needs-review`.
5. Start the **tester** subagent. It runs each test case and the tests from `harness/config.json` (`tests.command`). It measures coverage and compares it with `tests.coverage`. For **each test case ID** it runs `harness.mjs verdict <n> <id> <VERIFIED|NOT_VERIFIED|INCONCLUSIVE> "<surface>" "<note>"`. A case that ran only on a proxy (a mock, a type check) or not on the real surface is INCONCLUSIVE. It reports the cause of each fail.
6. If `harness.mjs adversary-enabled` prints `true`, start the **adversary** subagent. It gets the backlog, the diff (as a branch name), and the verdicts. It tries to break the change: wrong input, missing auth, races, empty states, broken requirements. It reports only. It never fixes. A finding stays only if it lists a command that you can run and that shows the failure. Findings with no command go to "Dropped". Output: Intent, Findings, Dropped. You rerun each command yourself before you accept a finding.
7. The reviewer adds the test result, the adversarial result, and the Attention section to the review artifact. The Attention section lists each non-VERIFIED test, each proven finding, each open assumption, and each doubtful decision, with a link to `harness.mjs log-show <n>`.

## 3. Decide
Run `harness.mjs verdict-check <n>`.
- **Pass** (the command exits 0: every test case is VERIFIED, the coverage is at or above target, and no proven finding breaks a requirement, a security item, or a test case): Propose "done". Do not move it. Say: "Type /approve <n> to mark it done."
- **Fail** (a test is NOT_VERIFIED or INCONCLUSIVE, the coverage is low, or a proven finding breaks something): Do not hide it. An INCONCLUSIVE test is a fail.
  1. Write the failing tests and the cause with `harness.mjs note` and `log`.
  2. Find what you need to fix it (for example a missing requirement, access, test data, or a decision). Write the questions in the backlog under "Open assumptions".
  3. `harness.mjs status <n> in-progress`.
  4. Tell the developer in the final report. The next run uses the answers. The fix round uses a fresh subagent.
- Findings that do not break anything go to the Attention section. They do not block "done".

## 4. Finish
1. Sync the tracker (see `change-tracker`, "How to sync later").
2. Remove finished worktrees only after the developer approves done.
3. Final report. One table: backlog, type, status, verdicts (verified / total), coverage, review link, open questions. Use ASD-STE100.
