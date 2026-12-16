---
name: change-tracker
description: Set, replace, or remove the Tracker Sheet that shows backlog status. Works with Google Sheets or any tool that has a connector.
disable-model-invocation: true
---

# /change-tracker

Follow `harness/RULES.md`. The Tracker Sheet is optional. It is a view. The markdown backlogs are the source of truth.

## 1. Read the current setting
Read `tracker` in `harness/config.json`. Tell the developer what it is now (or "none").

## 2. Ask
Use AskUserQuestion:
1. Which tool? Google Sheets, another spreadsheet, a database, or none.
2. The link or ID of the target.

## 3. Check the connection
1. Find a connector tool that can read and write the target. Use ToolSearch. For Google Sheets, use the Google Drive or Google Sheets tools.
2. If no connector exists, tell the developer how to add one. Stop. Do not change the config.
3. Read the target. Confirm that you can write to it. Write to one test cell only if the developer agrees, then restore it.

## 4. Make the columns
Make a sheet named `Backlog` if it does not exist. Use these columns in row 1:
`No | Title | Status | Owner | Branch | Updated | Review link | Open assumptions`
If the sheet has other columns, ask the developer how to map them. Do not delete their data.

## 5. Save
Write to `harness/config.json`:
```json
"tracker": { "type": "google-sheets", "ref": "<id or url>", "sheet": "Backlog", "columns": ["No","Title","Status","Owner","Branch","Updated","Review link","Open assumptions"] }
```
Commit on `dev`: `chore: change tracker`.

## 6. Fill the new tracker
1. Run `node harness/bin/harness.mjs list` and write one row for each backlog. Match rows by `No`.
2. Do not delete rows in the old tracker. Tell the developer that the old tracker is not updated anymore.
3. Clear the outbox: `node harness/bin/harness.mjs outbox-clear`.

## How to sync later
Any skill that changes a status does this at the end:
1. Run `node harness/bin/harness.mjs outbox`. Each line is one change.
2. Update the matching row in the tracker with the connector. Add the row if it is missing.
3. If the update works, run `harness.mjs outbox-clear`. If it fails, keep the outbox and tell the developer.
