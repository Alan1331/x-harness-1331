---
name: approve
description: Developer approval. Moves a backlog draft to ready, or needs-review to done. Also approves takeover and release.
argument-hint: <n> [<n>...] | <n> [<n>...] takeover | release <x.y.z>
disable-model-invocation: true
---

# /approve

The harness hook records the developer approval before this text runs. You cannot approve for the developer.

1. Read the hook message. If it says no approval is recorded, tell the developer why. Stop.
2. For `/approve <n> [<n>...]`, do steps 2 and 3 for each number, one by one. For a `draft`, first run `harness.mjs lint <n>` and show each problem to the developer. The approval stands. It is the developer decision. For a `needs-review` backlog, run `harness.mjs verdicts <n>` and show any test that is not VERIFIED. Run `node harness/bin/harness.mjs status <n> <target>`. The target is `ready` if the backlog is in `draft`. The target is `done` if it is in `needs-review`.
3. For `done`: the harness script also merges the backlog branch into `dev` (mode `direct`) or opens a pull request (mode `pr`). Show its result line. If the merge fails, the backlog stays in `needs-review` and the approval is kept. Tell the developer to fix the conflict in the worktree. Then run the status command again. Do not ask the developer to type `/approve` again.
   Before the status command, check that the review artifact link and the test cases are in the backlog. If they are not, add them first.
4. For `/approve <n> [<n>...] takeover`, run `node harness/bin/harness.mjs takeover <n>` for each number.
5. For `/approve release <x.y.z>`, follow the `release` skill from step 4.
6. Sync the tracker. Report the new status of each backlog in one line. If one backlog fails, say why and continue with the others.
