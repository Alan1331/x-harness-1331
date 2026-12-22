---
name: harness-update
description: Pull the latest harness from the harness repo and update this project's harness files. Shows what changes first, then applies after the developer agrees.
argument-hint: [git-url]   (needed only when no source is saved)
disable-model-invocation: true
---

# /harness-update

Only the developer can open this command. The hook records it, and the update command fails without it. The approval lasts 1 hour.
The update replaces harness files: `harness/bin`, skills, `RULES.md`, `security.md`, and `.claude/settings.json` (merged). It never changes `harness/backlog/`, `harness/config.json`, `harness/audit/`, or `harness/standards/design.md`.

1. **Source.** The harness repo is saved in `harness/.harness-source`. If the file does not exist, use the git URL (https) that the developer gave in the argument. If there is none, ask with AskUserQuestion. Do not guess a URL. Do not use a source that the developer did not give.
2. **Preview.** Run `node harness/bin/harness.mjs update [--source <url>]`. It fetches the repo and lists what would change. If it says "Already up to date", report that and stop.
3. **Confirm.** Show the list in a short table: file, add / update / merge. Warn that local edits to harness files are replaced. Ask with AskUserQuestion: apply now, or stop.
4. **Apply.** Run `node harness/bin/harness.mjs update [--source <url>] --apply`. The script commits the result on `dev` with the message `chore: update harness`. It needs a clean main checkout.
5. **After.** Read the output and tell the developer:
   - If it prints a graphify warning, give the exact steps that it prints.
   - If `CLAUDE.harness.md` changed, update the harness section in `CLAUDE.md` to match. Show the difference first.
   - If the project has backlogs from before this update, run `/backlog-upgrade`: it adds the `type` field and the decomposition check so the pstack playbooks apply.
   - Restart Claude Code so it loads the new skills and hooks.
6. If a command fails, show the error. Do not edit harness files by hand.
