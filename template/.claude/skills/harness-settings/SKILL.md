---
name: harness-settings
description: Show or change the settings that /init-harness made. Models and effort for the planner, executor, tester, and reviewer. Merge mode. Test command and coverage. Graphify. Branch names. Exclude list.
argument-hint: [setting value...]   (no argument = show all and ask)
disable-model-invocation: true
---

# /harness-settings

Only the developer can open this command. The hook records it. The setting commands fail without it, and the approval lasts 1 hour.

## 1. Show
Run `node harness/bin/harness.mjs config` and `node harness/bin/harness.mjs models`. Show the settings in a short table.

## 2. Ask
If the developer gave arguments, use them. If not, ask with AskUserQuestion which setting to change. Accept the value that the developer types. Do not guess a value.

| Setting | Command | Notes |
|---|---|---|
| Model and effort of a role | `harness.mjs models-set <role> <model> <effort>` | Roles: **adversary** (optional: tries to break the diff during `needs-review`; default `claude-opus-5-6` / `high`; turn it on with `config-set adversary.enabled true`), **planner** (makes backlogs, challenges requirements; default `claude-opus-5-6` / `medium`), **executor** (codes while `in-progress`; default `claude-sonnet-5-6` / `high`), **tester** (runs test cases while `needs-review`; default `claude-sonnet-5-6` / `high`), **reviewer** (writes review artifact and test cases while `needs-review`; default `claude-opus-5-6` / `medium`). Effort: `low`, `medium`, `high`, `xhigh`, `max`. |
| Merge mode | `harness.mjs merge-set <direct\|pr>` | `direct` (default): merge the backlog branch into `dev` on `/approve`. `pr`: push the branch and open a pull request. Needs `gh` and a remote. |
| Adversarial review | `harness.mjs config-set adversary.enabled <true\|false>` | Off by default. It costs extra tokens on each backlog. |
| Test command | `harness.mjs config-set tests.command <command>` | |
| Coverage target | `harness.mjs config-set tests.coverage <0-100>` | |
| Graphify enforcement | `harness.mjs config-set graphify.required <true\|false>` | Say that `false` makes the harness weaker. |
| Exclude list | `harness.mjs config-set exclude "<a>,<b>,..."` | This replaces the full list. Show the current list first. These paths do not reach staging or production. |
| Branch names | `harness.mjs config-set branches.<dev\|staging\|prod> <name>` | The git branch must exist. The script does not rename git branches. |

Other choices from `/init-harness` have their own command:
- Tracker Sheet: `/change-tracker`.
- Color palette: tell the developer to run `/init-harness` and repeat the design step (step 9), or ask you to make new palettes and save them in `harness/standards/palette.md` and `harness/standards/tokens.css`.
- Privacy laws and retention: edit "Risks" in `harness/docs/codebase-map.md`.

## 3. Apply
1. Run the command for each change. It writes `harness/config.json` and commits it.
2. If a command fails, show the error. Do not edit `config.json` by hand.
3. Run `harness.mjs config` again and show the new settings. Tell the developer that a change is used from the next skill run.
