---
name: pause-backlog
description: Stop a run in a clean state. Makes one wip commit in the worktree, writes a resume note in the backlog, and stops. /run-backlog resumes from it.
argument-hint: <n> [reason]
disable-model-invocation: true
---

# /pause-backlog

Follow `harness/RULES.md`. Use this when the developer wants to stop, or when a limit stops the run.

1. Stop at a safe boundary. Do not start a new step. Cancel any subagent that is still running.
2. Do not take an irreversible action. Do not push.
3. Run `node harness/bin/harness.mjs pause <n> "<reason and next step>"`. The script makes one `wip:` commit in the worktree (if there are changes), writes a row in the decision log, and writes the resume note in the backlog History.
4. Write the **next step** in the reason, in one sentence, so that a new agent can start with no other context.
5. Tell the developer: the backlog number, the worktree head, and the command to resume: `/run-backlog <n>`.
6. Stop. Do not continue with another backlog.
