---
name: engineer-sync
description: Keep engineers in sync. Manages backlog ownership, takeover with double confirmation, pull before status change, and tracker updates. Use before and after any backlog work.
---

# engineer-sync

Follow `harness/RULES.md`. Use this skill at the start and at the end of each backlog command.

## Identity
The engineer is `git config user.email`. If it is empty, ask the developer to set it. Stop until it is set.

## Start of work
1. `git -C <main checkout> fetch --all --prune`, then pull `dev` with `--ff-only`. The harness script also pulls before each status change. If pull fails, tell the developer. Do not continue.
2. Read the owner of each backlog that you will touch.
   - No owner: claim it with `harness.mjs claim <n>`.
   - You are the owner: continue.
   - Another engineer is the owner: do not touch it. Go to "Takeover".
3. Check for a duplicate branch. If `backlog/<n>-*` exists on the remote with commits from another engineer, tell the developer.

## Takeover (double confirmation)
Never take over a backlog without both confirmations.
1. Show: the owner, the status, the last update date, and the last commit on the backlog branch (author and date). Show unpushed or uncommitted work if you can see it.
2. **Confirmation 1.** Use AskUserQuestion: "Backlog <n> belongs to <owner>. Do you want to take it over?"
3. **Confirmation 2.** Use AskUserQuestion: "<owner> was active on <date>. Their work on the branch can conflict with yours. Do you confirm the takeover?"
4. If both answers are yes, tell the developer to type `/approve <n> takeover`. Then run `harness.mjs takeover <n>`. The script rejects the move without this approval.
5. Tell the developer to inform <owner> (name the owner). Add a note: `harness.mjs note <n> "takeover from <owner>"`.

## Release of ownership
If an engineer leaves a backlog, set the owner empty only through the developer. Use `takeover` by a new engineer, or ask the developer to edit.

## Status changes
- Use only `node harness/bin/harness.mjs status <n> <status>`. It pulls, checks owner, checks approval, commits, and pushes.
- After each change, update the tracker (see `change-tracker`, "How to sync later").

## Other sync tasks
- Before `/feature`: pull, so the new backlog number is not a duplicate.
- Before `/run-backlog`: pull, and list ready backlogs of other engineers so that you do not take them.
- At the end of a session: make sure that all notes are pushed and the outbox is empty. If the outbox is not empty, tell the developer.
- If two engineers made the same backlog number, keep the older one. Renumber the newer one. Tell both engineers.
