---
name: pr-preview
description: Show the pull request title and body that the harness would open for a backlog in pr merge mode. Opens nothing.
argument-hint: <n>
---

# /pr-preview

Read only. It does not push and does not call `gh`.

1. Run `node harness/bin/harness.mjs pr-preview <n>`.
2. Show the title and the body.
3. Say which sections are missing and why (for example, "Tradeoffs" is empty because the backlog has no Decisions). Tell the developer that they can improve the PR by filling those backlog sections before `/approve <n>`.
4. Run `node harness/bin/harness.mjs merge-mode`. If it prints `direct`, say that no PR is made in this mode, and the developer can switch with `/harness-settings`.
