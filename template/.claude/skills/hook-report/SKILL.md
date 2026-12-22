---
name: hook-report
description: Check that the harness hooks work in this project, and make a report of failed and blocked hooks that the developer can send to the harness repo.
argument-hint: [days]   (default 30)
---

# /hook-report

Use this when a hook failed, blocked something that it should not, or let something through. The report helps improve the harness.

1. Run `node harness/bin/harness.mjs doctor`. It checks: node and git, `config.json`, the state folder, that the four hooks are registered in `.claude/settings.json`, and that each hook runs and blocks what it must block. Show each PASS and FAIL line.
2. Run `node harness/bin/harness.mjs hooks-report --days <days>`. It shows two lists:
   - **Hook failures:** a hook crashed (kind `error`) or a self-test failed (kind `doctor-fail`). A crash blocks the tool. These are bugs in the harness, or in this machine setup.
   - **Blocks by rule:** the hook did its job. A rule that blocks the same input many times is either an agent that kept retrying, or a rule that is too strict.
3. For each failure, say what it most likely means in one sentence. Do not guess a cause that the evidence does not show.
4. For each block that repeats, ask the developer with AskUserQuestion: was the block right? Add the answer next to that line in the report.
5. Show the final report as one markdown block. It is safe to share: paths, emails, and long tokens are redacted, and prompt text is never stored.
6. Tell the developer where to send it: a new issue in the harness repo. Read the URL from `harness/.harness-source` and add `/issues/new` (remove a trailing `.git`). Do not send it yourself.

What this report cannot see: a hook that never starts (for example Claude Code cannot run `node`, or the `$CLAUDE_PROJECT_DIR` path is wrong). Then no event is written. `doctor` checks the registration and the script, and Claude Code shows the failed hook in the session (`/hooks`).
