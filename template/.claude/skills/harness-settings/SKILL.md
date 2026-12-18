---
name: harness-settings
description: Show or change the harness settings. Today these are the model and effort for the planner, executor, tester, and reviewer roles.
argument-hint: [role model effort]   (no argument = show and ask)
disable-model-invocation: true
---

# /harness-settings

Roles and what they do:
- **planner**: makes backlogs and challenges requirements (`/feature`, `/groom`). Default: `claude-opus-5-5`, `medium`.
- **executor**: writes the code while the backlog is `in-progress`. Default: `claude-sonnet-5-5`, `high`.
- **tester**: runs the test cases while the backlog is `needs-review`. Default: `claude-sonnet-5-5`, `high`.
- **reviewer**: writes the review artifact and the test cases while the backlog is `needs-review`. Default: `claude-opus-5-5`, `medium`.

Effort is one of: `low`, `medium`, `high`, `xhigh`, `max`.

1. Run `node harness/bin/harness.mjs models` and show the table.
2. If the developer gave `<role> <model> <effort>`, go to step 4. Otherwise ask with AskUserQuestion which role to change, then the model and the effort. Accept any model name or ID that the developer types. Do not guess an ID.
3. Repeat for more roles if the developer wants.
4. Run `node harness/bin/harness.mjs models-set <role> <model> <effort>` for each change. It writes `harness/config.json` and commits it.
5. Show the new table. Tell the developer that the change is used from the next skill run.
