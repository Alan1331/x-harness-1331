---
name: backlog-list
description: Show the list of backlogs with their details (status, owner, dates, requirements, open assumptions, test cases).
argument-hint: [status]   (no argument = all backlogs)
---

# /backlog-list

Read only. It changes nothing.

1. Run `node harness/bin/harness.mjs list --detail [status]`. Pass the status from the argument if there is one (`draft`, `ready`, `in-progress`, `needs-review`, `done`).
2. Show the result as a table: No, status, owner, title, requirements, open assumptions, test cases, review link.
3. Under the table, list the requirements of each backlog in one line each, if the developer asked for the full detail.
4. Point out what needs the developer next, for example: drafts with no open assumptions (`/approve <n> [<n>...]`), and backlogs in `needs-review`.
