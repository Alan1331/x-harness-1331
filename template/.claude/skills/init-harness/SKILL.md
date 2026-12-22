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

## 2. Graphify (required)
Graphify builds a knowledge graph of the code. The harness needs it. A hook blocks Glob and Grep when there is no graph.
1. Run `graphify --version`. If the command is not found, tell the developer to install it, then stop and wait:
   `uv tool install graphifyy` (or `pipx install graphifyy`), then `graphify install --project`.
   Graphify needs Python 3.11 to 3.14. The package name has two y letters. The command has one.
2. Run `node harness/bin/harness.mjs graph-build start`. Run `/graphify .`. Then run `graph-build stop`. Check that `graphify-out/graph.json` and `graphify-out/GRAPH_REPORT.md` exist.
3. Run `graphify hook install`. It rebuilds the graph on commit and branch checkout. If the command fails, show the error to the developer and go on. Do not guess other flags.
4. Ask the developer: commit `graphify-out/` (the team shares the graph) or add it to `.gitignore` (each engineer builds it). Do what they choose.
5. If the developer refuses graphify, write `"graphify": { "required": false }` in the config (step 5) and say that the harness is weaker without it.

## 3. Scan the codebase
Use the Explore agent with "very thorough". Use the graph first: read `graphify-out/GRAPH_REPORT.md`, then `graphify query`, `explain`, and `path`. Write `harness/docs/codebase-map.md` with these sections:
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

## 4. Ask the developer
Use AskUserQuestion. Ask these questions in one or two rounds:
1. The test command (propose the one you found).
2. The unit test coverage target in percent (propose 80).
3. The names of the production branch (`main` or `master`) and the remote.
4. Do they want a Tracker Sheet? It is optional. If yes: which tool (Google Sheets or other), and the link or ID. See step 6.
5. A short description of the app, the users, and the mood of the brand. You need it for the color palette.
6. Which privacy laws apply (for example GDPR, UU PDP, CCPA, none), and what default retention period to use. Write the answers in `harness/docs/codebase-map.md` under "Risks".
7. The model settings. Show the defaults and ask if the developer wants to change any. Ask for the model and the effort of each role (effort: low, medium, high, xhigh, max):
   - **planner** (makes backlogs, challenges requirements): `claude-opus-5-6`, `medium`.
   - **executor** (writes code while `in-progress`): `claude-sonnet-5-6`, `high`.
   - **tester** (runs test cases while `needs-review`): `claude-sonnet-5-6`, `high`.
   - **reviewer** (writes the review artifact and test cases while `needs-review`): `claude-opus-5-6`, `medium`.
   The developer can change them later with `/harness-settings`.
8. The adversarial review. A second model tries to break each diff during `needs-review`. It is off by default because it costs extra tokens. Ask if the developer wants it on, and which model and effort (default `claude-opus-5-6`, `high`).
9. The merge mode. When the developer approves `done`, should the harness merge the backlog branch into `dev` directly (default), or open a pull request? A pull request needs the `gh` CLI and a remote.

## 5. Write the config
Write `harness/config.json`. Put the developer answers for the models in `models`:
```json
{
  "branches": { "dev": "dev", "staging": "staging", "prod": "main" },
  "exclude": ["harness", ".claude", "CLAUDE.md", "graphify-out"],
  "tests": { "command": "<command>", "coverage": 80 },
  "tracker": null,
  "graphify": { "required": true },
  "merge": { "mode": "direct" },
  "adversary": { "enabled": false },
  "models": {
    "planner":  { "model": "claude-opus-5-6",   "effort": "medium" },
    "executor": { "model": "claude-sonnet-5-6", "effort": "high" },
    "tester":   { "model": "claude-sonnet-5-6", "effort": "high" },
    "reviewer": { "model": "claude-opus-5-6",   "effort": "medium" },
    "adversary": { "model": "claude-opus-5-6",  "effort": "high" }
  }
}
```
Add other junk paths to `exclude` that must not reach production (for example `docs/internal`, `*.local`). Ask the developer to confirm the list.
Add `@harness/RULES.md` import: append the content of `CLAUDE.harness.md` to `CLAUDE.md` (make the file if it does not exist).

## 6. Tracker Sheet (optional)
Follow the steps in the `change-tracker` skill, from step 2 of that skill. If the developer says no, set `tracker` to `null`.

## 7. Branches
1. Make branch `dev` from the current branch. Put all harness files on `dev`.
2. Make branches `staging` and the production branch with `node harness/bin/harness.mjs promote dev staging` and `promote dev <prod>`. These branches do not get the harness files.
3. The main checkout stays on `dev`.
4. If a remote exists, push `dev`, `staging`, and the production branch. Ask first.
5. Tell the developer to turn on branch protection on the remote: required review, no force push, signed commits for `main` and `staging`.

## 8. Security baseline
1. Run the audit tool for each ecosystem in the project (`npm audit`, `pip-audit`, `osv-scanner`, and so on).
2. For each current dependency, run `harness.mjs audit-add` with the version and the evidence.
3. Write the findings in `harness/docs/security-baseline.md`.
4. If there are critical or high findings, propose a CVE backlog (use `/feature`).
5. Ask the developer if they want to add gitleaks and semgrep to pre-commit and CI. Include the PII scan rules. See `harness/standards/security.md`. If yes, make a backlog for it with `/feature`.
6. Make a weekly schedule for `/cve-audit`. Use the `schedule` skill. If the developer has no cloud schedule, use CronCreate.

## 9. Design
1. Tell the developer: the `frontend-design` skill is the anti-slop skill for this harness. Add `emil-design-eng` for motion. If a skill is missing, tell the developer how to install it. Do not install anything that you did not check.
2. Make 3 color palettes that fit the app description. For each palette: name, mood, and a table with role, hex, and contrast ratio. Roles: background, surface, text, muted text, primary, primary text, accent, border, success, warning, danger.
3. Check each contrast ratio. Text on background must be 4.5:1 or higher.
4. Ask the developer to choose one (or ask for a change).
5. Save the choice in `harness/standards/palette.md` and as CSS variables in `harness/standards/tokens.css`.

## 10. Finish
1. Commit all harness files on `dev` with the message `chore: init harness`.
2. Tell the developer in a short list: what you made, what is open, and the next command (`/feature`).
