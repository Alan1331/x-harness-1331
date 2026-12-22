---
name: backlog-upgrade
description: Add the "type" field (feature, bug, refactor) and the "Decomposition check" section to old backlogs, so they follow the pstack playbooks.
argument-hint: [n ...]   (no argument = every backlog that needs it)
---

# /backlog-upgrade

Use this once after `/harness-update`, for backlogs that were made before the type field existed. Follow `harness/RULES.md`.

1. Run `node harness/bin/harness.mjs upgrade-list`. It shows each backlog that has no `type` or no "Decomposition check" (not needed for `done`). If a number was given, keep only those. If the list is empty, say so and stop.
2. For each backlog, read its title and requirements and choose the type:
   - `bug`: it fixes a defect that already exists (a symptom, an error, wrong output).
   - `refactor`: it changes structure and the behavior must stay the same.
   - `feature`: it adds or changes behavior. Use this when you are not sure.
3. Show the developer one table: number, status, title, your proposed type, and a short reason. Ask with AskUserQuestion to confirm, or to change the types that look wrong. Do not apply before the answer.
4. For each backlog, run `node harness/bin/harness.mjs upgrade-backlog <n> <type>`. It adds the `type` line and, for a backlog that is not `done`, an empty "Decomposition check" section. It writes a History line and commits. It does not change `status` or `owner`. It works only on backlogs that you own or that have no owner.
5. Tell the developer which backlogs still need work: each backlog in `draft` or `ready` now has an empty decomposition check. Offer `/groom <n>` to fill it. A backlog in `ready` with an empty check should go through `/groom` before `/run-backlog`.
6. Sync the tracker if one is set.
