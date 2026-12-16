---
name: init-harness
description: Set up the harness in this project. Scans the codebase, asks setup questions, makes branches, color palette, and the weekly CVE schedule.
disable-model-invocation: true
---

# /init-harness

Follow `harness/RULES.md`. Write all text in ASD-STE100 Simplified Technical English.

## 1. Check
1. Confirm this is a git repository and the working tree is clean. If not, tell the developer and stop.
2. Confirm that Node 18+ is installed. Confirm `harness/bin/harness.mjs` exists. If not, tell the developer to run the installer.
3. If `harness/config.json` exists, the harness is already set up. Ask if the developer wants to repeat the scan only.

## 2. Scan the codebase
Use the Explore agent with "very thorough". Write `harness/docs/codebase-map.md` with these sections:
- **Stack:** languages, frameworks, versions, package managers.
- **Modules:** each module, its job, its public interface.
- **Entry points:** routes, jobs, CLI commands, events.
- **Data model:** tables or collections, and how they relate.
- **Auth and roles:** how login works, which roles exist, where checks happen.
- **External systems:** APIs, queues, storage, third-party services.
- **Tests:** test framework, test command, current coverage if you can measure it.
- **Conventions:** naming, folder layout, error handling, logging.
- **Risks:** security gaps and known weak areas that you find.

This file is the tool that you use to challenge new backlogs. Mark each uncertain item "unverified". Do not guess.

## 3. Ask the developer
Use AskUserQuestion. Ask these questions in one or two rounds:
1. The test command (propose the one you found).
2. The unit test coverage target in percent (propose 80).
3. The names of the production branch (`main` or `master`) and the remote.
4. Do they want a Tracker Sheet? It is optional. If yes: which tool (Google Sheets or other), and the link or ID. See step 5.
5. A short description of the app, the users, and the mood of the brand. You need it for the color palette.
6. Which privacy laws apply (for example GDPR, UU PDP, CCPA, none), and what default retention period to use. Write the answers in `harness/docs/codebase-map.md` under "Risks".

## 4. Write the config
Write `harness/config.json`:
```json
{
  "branches": { "dev": "dev", "staging": "staging", "prod": "main" },
  "exclude": ["harness", ".claude", "CLAUDE.md"],
  "tests": { "command": "<command>", "coverage": 80 },
  "tracker": null
}
```
Add other junk paths to `exclude` that must not reach production (for example `docs/internal`, `*.local`). Ask the developer to confirm the list.
Add `@harness/RULES.md` import: append the content of `CLAUDE.harness.md` to `CLAUDE.md` (make the file if it does not exist).

## 5. Tracker Sheet (optional)
Follow the steps in the `change-tracker` skill, from step 2. If the developer says no, set `tracker` to `null`.

## 6. Branches
1. Make branch `dev` from the current branch. Put all harness files on `dev`.
2. Make branches `staging` and the production branch with `node harness/bin/harness.mjs promote dev staging` and `promote dev <prod>`. These branches do not get the harness files.
3. The main checkout stays on `dev`.
4. If a remote exists, push `dev`, `staging`, and the production branch. Ask first.
5. Tell the developer to turn on branch protection on the remote: required review, no force push, signed commits for `main` and `staging`.

## 7. Security baseline
1. Run the audit tool for each ecosystem in the project (`npm audit`, `pip-audit`, `osv-scanner`, and so on).
2. For each current dependency, run `harness.mjs audit-add` with the version and the evidence.
3. Write the findings in `harness/docs/security-baseline.md`.
4. If there are critical or high findings, propose a CVE backlog (use `/feature`).
5. Ask the developer if they want to add gitleaks and semgrep to pre-commit and CI. Include the PII scan rules. See `harness/standards/security.md`. If yes, make a backlog for it with `/feature`.
6. Make a weekly schedule for `/cve-audit`. Use the `schedule` skill. If the developer has no cloud schedule, use CronCreate.

## 8. Design
1. Tell the developer: the `frontend-design` skill is the anti-slop skill for this harness. Add `emil-design-eng` for motion. If a skill is missing, tell the developer how to install it. Do not install anything that you did not check.
2. Make 3 color palettes that fit the app description. For each palette: name, mood, and a table with role, hex, and contrast ratio. Roles: background, surface, text, muted text, primary, primary text, accent, border, success, warning, danger.
3. Check each contrast ratio. Text on background must be 4.5:1 or higher.
4. Ask the developer to choose one (or ask for a change).
5. Save the choice in `harness/standards/palette.md` and as CSS variables in `harness/standards/tokens.css`.

## 9. Finish
1. Commit all harness files on `dev` with the message `chore: init harness`.
2. Tell the developer in a short list: what you made, what is open, and the next command (`/feature`).
