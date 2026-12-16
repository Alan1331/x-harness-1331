---
name: approve
description: Developer approval. Moves a backlog draft to ready, or needs-review to done. Also approves takeover and release.
argument-hint: <n> | <n> takeover | release <x.y.z>
disable-model-invocation: true
---

# /approve

The harness hook records the developer approval before this text runs. You cannot approve for the developer.

1. Read the hook message. If it says no approval is recorded, tell the developer why. Stop.
2. For `/approve <n>`, run `node harness/bin/harness.mjs status <n> <target>`. The target is `ready` if the backlog is in `draft`. The target is `done` if it is in `needs-review`.
3. For `done`: also check that the review artifact link and the test cases are in the backlog. If they are not, add them first.
4. For `/approve <n> takeover`, run `node harness/bin/harness.mjs takeover <n>`.
5. For `/approve release <x.y.z>`, follow the `release` skill from step 4.
6. Sync the tracker. Report the new status in one line.
