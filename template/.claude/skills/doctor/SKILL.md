---
name: doctor
description: Self-test the harness hooks in this project. Checks node, git, config, hook registration, and runs each hook once.
---

# /doctor

Read only, except that it writes the result to `harness/.state/doctor.json`.

1. Run `node harness/bin/harness.mjs doctor`.
2. Show each PASS and FAIL line.
3. For each FAIL, say what it means in one sentence and how to fix it. For "not registered", the fix is `/harness-update`. For a hook that does not block, the fix is a bug report: run `/hook-report`. Do not guess a cause that the output does not show.
4. If all checks pass and the developer still sees a failing hook, tell them: the hook probably does not start at all (for example `node` is not on the path of Claude Code, or `$CLAUDE_PROJECT_DIR` is wrong on Windows without Git Bash). The harness cannot log that. Check `/hooks` in Claude Code.
