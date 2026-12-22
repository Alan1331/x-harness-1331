---
name: lint-backlog
description: Check a backlog for the things that /groom needs - decomposition lines, open assumptions, test cases, and type. Changes nothing.
argument-hint: <n> [<n> ...]
---

# /lint-backlog

Read only. `/groom` does a deeper check and asks questions. This is the fast script check.

1. For each number, run `node harness/bin/harness.mjs lint <n>`.
2. Show one line per backlog: "ok", or the list of problems.
3. For a problem about the type or the missing decomposition section on an old backlog, suggest `/backlog-upgrade`. For other problems, suggest `/groom <n>`.
