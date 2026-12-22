---
name: feature
description: Make one backlog (status draft) from a requirement, or import many backlogs from a spreadsheet or file. Challenges each requirement.
argument-hint: <requirement text> | import <source> [update-columns]
---

# /feature

Follow `harness/RULES.md`. Use the engineer-sync skill before you start.

## One backlog: `/feature <requirement>`
1. **Read context.** Read `harness/docs/codebase-map.md`. Search `harness/backlog/` for related backlogs. A backlog in `done` is ground truth. A newer requirement overrides it.
2. **Challenge.** Run this analysis in a subagent with the **planner** model. Run `node harness/bin/harness.mjs model planner`; it prints `<model> <effort>`. Pass both to the Agent tool and ask it for the findings and questions only. You ask the developer and write the backlog. Read `graphify-out/GRAPH_REPORT.md` and use `graphify query` before you read code. Compare the requirement with the existing software and the standards. Look for:
   - conflict with a `done` backlog or with current code,
   - parts that are not possible or not safe,
   - missing details: users, roles, data, limits, errors, empty states,
   - security risks: injection, IDOR, auth, rate limit, secrets, new packages,
   - parts that are too large (offer to split).
3. **Ask.** Use AskUserQuestion. Ask about each assumption and each decision. Offer your recommendation as the first option. Do not guess an answer.
4. **Type.** Ask which type it is, with AskUserQuestion: `feature` (adds behavior), `bug` (fixes a defect), or `refactor` (changes structure, not behavior). Offer your guess first. The type sets the playbook that `/run-backlog` follows (`harness/playbooks/<type>.md`).
5. **Create.** Run `node harness/bin/harness.mjs new "<title>" --type <type>`. Then fill the file with Edit:
   - Requirements, Decisions (with date), Open assumptions, Implementation plan, Test cases.
   - Decomposition check: answer each of the four lines (blocking first steps, independent workstreams, shared mutable state, smallest safe decomposition). Write `n/a: <reason>` only with a reason. For a `bug`, the requirements must name the symptom and the surface where it shows. For a `refactor`, name the behavior that must not change and how to pin it.
   - Threat note (STRIDE): write one line for each letter with the threat and the defense. Ask the developer about each threat that has no clear defense. Write "N/A: <reason>" only with a reason.
   - PII map: list each personal data field and fill the columns. Ask the developer for the purpose, the retention period, the privacy law, and any third party. Do not guess them. Write "No PII" only if you checked.
   - Security checklist: remove items that do not apply, and say why.
   - Do not edit `status` or `owner`.
6. **Open assumptions.** If the developer does not answer a question, write it in "Open assumptions". Write it clearly. Do not hide it.
7. **Sync.** Update the tracker (see `change-tracker`, "How to sync later").
8. **Report.** Tell the developer: the backlog number, the open assumptions, and the next step (`/groom <n>` or `/approve <n>`).
   If no assumptions are open, you can propose "ready". The developer must run `/approve <n>`.

## Many backlogs: `/feature import <source> [update ...]`
1. `<source>` is a Google Sheet, an Excel or CSV file, or another file. Read it with the connector or a file tool.
2. Show the developer the columns and 3 sample rows. Ask which column is the title, which is the requirement, and which is the owner. Ask if a column on the source must be updated (for example "Status" or "Backlog No"), and with which values.
3. Do not write to the source until the developer confirms the plan.
4. For each row, make a draft with `harness.mjs new`. Put the source text in "Requirements". Add a line "Source: <source> row <n>" in "Decisions".
5. Do not guess missing details. Put them in "Open assumptions".
6. Write the backlog numbers back to the source, if the developer asked for it.
7. Add the backlogs to the Tracker Sheet if one exists.
8. Report a table: row, backlog number, title, number of open assumptions. Offer `/groom` for the backlogs with open assumptions.
