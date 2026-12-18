---
name: groom
description: Challenge existing draft backlogs until all questions are answered, then propose to move them to ready.
argument-hint: [backlog numbers]   (no argument = all draft backlogs you own)
---

# /groom

Follow `harness/RULES.md`. Use the engineer-sync skill before you start.

1. **Select.** Use the numbers given. If none, run `harness.mjs list draft` and take the backlogs that you own.
2. **For each backlog**, check each point. Run this analysis in a subagent with the **planner** model. Run `node harness/bin/harness.mjs model planner`; it prints `<model> <effort>`. Pass both to the Agent tool and ask it for the findings and questions only. You ask the developer and write the backlog. Read `graphify-out/GRAPH_REPORT.md` and use `graphify query` before you read code.
   - The requirements are clear, testable, and not in conflict with `done` backlogs or the code.
   - The "Open assumptions" section says "None".
   - The implementation plan names the files and steps. A new engineer can follow it.
   - The threat note (STRIDE) has a line for each letter. Each line has a defense or an "N/A" reason. Each defense maps to a requirement or a test case.
   - The PII map is complete (purpose, storage, access, retention, third party), or it says "No PII" and the requirements agree.
   - The security checklist is complete. Each item applies or has a reason why not.
   - Each requirement has at least one test case.
   - New packages are named and audited (see `harness/standards/security.md`).
   - The size is right. Offer to split a large backlog.
3. **Ask.** Use AskUserQuestion for each gap. Put the answers in the backlog (Decisions with date). Remove each open assumption that is answered.
4. **Propose.** If all checks pass, show a short summary for each backlog: title, scope in one sentence, risks, and test count. Say: "Type /approve <n> to move it to ready."
5. If a check fails and the developer cannot answer, keep the backlog in `draft`. List what is missing.
6. Never move a backlog to `ready` yourself. Only `/approve` allows it.
7. Sync the tracker.
