# Agentic Development Harness

A harness for unattended, secure software development with Claude Code.
Backlogs are markdown files. The harness enforces the life cycle, the branch rules, and the security rules with hooks. It does not depend on the model to obey.

## How to put the harness in a project

**Option A (recommended): installer.** Works now. Gives plain commands such as `/init-harness`.
```
git clone <this repo> agentic-harness
node agentic-harness/install.mjs /path/to/your/project
cd /path/to/your/project
claude
> /init-harness
```
The installer adds `.claude/` and `harness/`. It never overwrites your files. It merges `.claude/settings.json`.

**Update a project to the latest harness.** Inside Claude Code, type `/harness-update`. It reads the harness repo from `harness/.harness-source` (the installer saves the git URL), shows what would change, and after you agree it applies the update and commits `chore: update harness` on `dev`. If no source is saved, give it once: `/harness-update <https git url>`. The model cannot run it without you typing the command (hook token, 1 hour).

Or run the script yourself in a terminal (the hooks stop the model from changing guard files):
```
node agentic-harness/update.mjs /path/to/your/project           # dry run: lists changes
node agentic-harness/update.mjs /path/to/your/project --apply   # pull the harness repo, then write the files
```
It runs `git pull --ff-only` in the harness clone (`--no-pull` skips it), then adds or replaces harness files and merges `.claude/settings.json`. It never touches `harness/backlog/`, `harness/config.json`, `harness/audit/`, or `harness/standards/design.md`. It records the version in `harness/.harness-version`. Local edits to harness-owned files are overwritten, so review `git diff` and commit.

**Option B: plugin.** Package `template/` as a Claude Code plugin in a team marketplace. Commands get a prefix (`/harness:init-harness`). Updates are central. Choose this when many projects share one harness.

**Option C: template repository.** Make `template/` a GitHub template repository. Choose this for new projects only.

Requirements: Node 18+, git, Claude Code. On Windows, use Git Bash (the hooks use `$CLAUDE_PROJECT_DIR`).

## Graphify and model settings

**Graphify is required.** `/init-harness` checks that graphify is installed (`uv tool install graphifyy`, then `graphify install --project`) and builds the graph with `/graphify .`. A `PreToolUse` hook (`hook-search`) blocks Glob and Grep when `graphify-out/graph.json` does not exist. RULES.md tells the model to read `graphify-out/GRAPH_REPORT.md` and use `graphify query/explain/path` first. To turn it off, set `"graphify": { "required": false }` in `harness/config.json`. `harness.mjs graph-build start|stop` opens the hook for 30 minutes while the first graph is built. `/init-harness` also runs `graphify hook install` so the graph rebuilds on commit. `harness.mjs graph-check` reports `ok`, `stale`, or `missing`.

**Merge mode.** When the developer types `/approve <n>` for `needs-review -> done`, the harness script merges the backlog branch into `dev` (`merge.mode` = `direct`, the default). With `"mode": "pr"` it pushes the branch and opens a pull request into `dev` with `gh`. A merge conflict leaves the backlog in `needs-review` and keeps the approval. Change it with `/harness-settings` (`harness.mjs merge-set <direct|pr>`) or answer it in `/init-harness`.

**Model settings.** `harness/config.json` has a `models` key. `/init-harness` asks for it. `/harness-settings` changes it.

| Role | Does | Default |
|---|---|---|
| planner | makes backlogs, challenges requirements (`/feature`, `/groom`) | `claude-opus-5-6` / medium |
| executor | writes code while `in-progress` | `claude-sonnet-5-6` / high |
| tester | runs test cases while `needs-review` | `claude-sonnet-5-6` / high |
| reviewer | writes the review artifact and test cases while `needs-review` | `claude-opus-5-6` / medium |

Skills run each role in a subagent with that model and effort (`harness.mjs model <role>`). Projects with no `models` key use the defaults.

## Evidence, playbooks, and review (ideas from pstack)

These ideas come from [pstack](https://github.com/cursor/plugins/tree/main/pstack) by poteto (MIT). Where `karpathy-guidelines` overlaps, `harness/standards/principles.md` (from pstack) wins.

| Idea | What it does | Command |
|---|---|---|
| Decision log | Append-only TSV per backlog (`harness/logs/<n>.tsv`): ts, phase, decision, why, evidence, result. Hand edits are blocked. Committed at `needs-review` and `done`. | `log`, `log-show` |
| Three verdicts | Each test case is `VERIFIED`, `NOT_VERIFIED`, or `INCONCLUSIVE`, with the surface it ran on. Only `VERIFIED` passes. `/run-backlog` will not propose `done` otherwise. `/approve` warns you. | `verdict`, `verdicts`, `verdict-check` |
| Playbook per type | `type: feature\|bug\|refactor` in the backlog. `harness/playbooks/<type>.md` is the todo list for the run. Bug: repro first, failing repro committed before the fix. Refactor: pin behavior first, revert if reader load does not drop. | `new --type`, `playbook` |
| Decomposition check | Four lines in each backlog. `/groom` and `lint` fail an empty line or an `n/a` with no reason. | `lint` |
| Pause and resume | `/pause-backlog <n>` makes one `wip:` commit and a resume note. `/run-backlog <n>` resumes. | `pause`, `resume-info` |
| PR format | In `pr` merge mode: title `type(scope): subject`, body of at most 40 lines with Why, What changed, Scope, Tradeoffs, Blast Radius, Verification. | `pr-preview` |
| Adversarial review | Off by default (`config-set adversary.enabled true`). A fifth model role tries to break the diff. A finding stays only if a command proves it. | `adversary-enabled` |
| Arena | `/arena <n>`: N candidates in separate worktrees, judged across models, best parts grafted. For contested designs only. | `arena-worktree`, `arena-clean` |
| Review additions | The review artifact gets a type check, a smaller-diff check, an adversarial section, and an Attention section for open risks. | `standards/review-guideline.md` |

## Hook health

Every hook block and every hook crash is recorded in `harness/.state/hook-events.jsonl` (local only, not in git). The log holds no prompt text. Paths, emails, and long tokens are redacted.
- `node harness/bin/harness.mjs doctor` runs a self-test: node, git, config, hook registration, and one run of each hook.
- `node harness/bin/harness.mjs hooks-report [--days N]` summarizes failures and blocks as markdown to paste into an issue on the harness repo. `/hook-report` does both and asks you which repeated blocks were wrong.
- A crash inside a hook exits with code 2, so the tool stays blocked (fail closed). The same now holds when git cannot find the project.
- What the log cannot see: a hook that never starts (`node` missing, a wrong `$CLAUDE_PROJECT_DIR`). `doctor` checks registration and the script, and `/hooks` in Claude Code shows the rest.

## Commands

| Command | Job |
|---|---|
| `/init-harness` | Scan code, ask setup questions, make branches, palette, CVE schedule |
| `/change-tracker` | Set or change the Tracker Sheet |
| `/feature <text>` | Make a `draft` backlog. Challenge it. Or `/feature import <source>` for many |
| `/backlog-list [status]` | List backlogs with their details (read only) |
| `/harness-update [git-url]` | Pull the latest harness from the harness repo and update this project |
| `/backlog-upgrade [n...]` | Add `type` and the decomposition section to old backlogs (run once after updating) |
| `/lint-backlog <n>` | Fast check of decomposition, assumptions, test cases, type |
| `/decision-log <n>` | Show the append-only decision log of a backlog |
| `/verdicts <n>` | Show test verdicts: VERIFIED, NOT_VERIFIED, INCONCLUSIVE |
| `/pr-preview <n>` | Show the PR title and body for `pr` merge mode. Opens nothing |
| `/graph-status` | Check the graphify graph and how to build it |
| `/doctor` | Self-test the hooks |
| `/hooks-report [days]` | Failed and blocked hooks by rule, safe to paste into an issue |
| `/hook-report [days]` | Run the hook self-test and make a shareable report of failed and blocked hooks |
| `/pause-backlog <n> [reason]` | Stop a run cleanly with one wip commit and a resume note |
| `/arena <n> [candidates]` | Compare N candidate implementations of one backlog |
| `/harness-settings [setting value]` | Change settings from `/init-harness`: role models and effort, merge mode, test command, coverage, graphify, branch names, exclude list |
| `/groom [n...]` | Challenge drafts. Propose `ready` |
| `/approve <n> [<n>...]` | Developer approval: `draft -> ready`, `needs-review -> done`. Accepts many numbers: `/approve 3 4 5` |
| `/approve <n> takeover` | Developer approval to take another engineer's backlog |
| `/run-backlog 4` or `/run-backlog 3 7` | Run `ready` backlogs unattended |
| `/release staging` / `/release 2.4.1` | Promote to staging / make `release/2.4.1` and publish |
| `/cve-audit` | Weekly package audit. Runs on a schedule |
| `engineer-sync` (skill) | Owners, takeover, pull before status change, tracker sync |

## Life cycle

```
draft --(dev: /approve)--> ready --(/run-backlog)--> in-progress --> needs-review --(dev: /approve)--> done
                                        ^                                |
                                        +------ tests fail --------------+
```

## What the harness enforces (hooks, not prompts)

| Rule | How |
|---|---|
| Only the developer moves `draft->ready` and `needs-review->done` | `/approve` writes a token in a `UserPromptSubmit` hook. The model cannot type a user prompt. The script needs the token. |
| Status and owner change only through the script | The edit hook blocks hand edits of `status:` and `owner:` |
| Only the owner moves a backlog | The script compares `git config user.email` with `owner`. Takeover needs two confirmations and a token |
| No unaudited packages | The Bash hook blocks `npm i`, `pip install`, `cargo add`, `go get`, `composer require`, `dotnet add package` for names not in `harness/audit/packages.json` |
| No force push, no push to main/staging by hand | The Bash hook. Use `promote` and `release` |
| No secret files, no writes outside the working folder | Both hooks, plus `permissions.deny` |
| Production release needs the developer | `/approve release x.y.z` token |
| Guard files are read only | The model cannot edit hooks, the script, approvals, or the audit list |
| Hooks fail closed | An error in a hook blocks the action |

**Known limit:** hooks match command text. A determined attacker can bypass a text match. For unattended runs, also use a sandbox: a dev container or the Claude Code sandbox, with no secrets in the environment and a network allow list. Do not use `--dangerously-skip-permissions` outside a sandbox.

## Branches

| Branch | Content | Who changes it |
|---|---|---|
| `dev` | Everything, including `harness/` and `.claude/`. The main checkout stays here. Backlog files live here | Harness script |
| `backlog/<n>-<slug>` | One backlog. One git worktree (`<project>.worktrees/backlog-<n>`) | `/run-backlog` |
| `staging` | Copy of `dev` without the `exclude` paths. QA tests here | `promote dev staging` |
| `release/x.y.z` | Copy of `staging`, SemVer, with release notes | `release` |
| `main` / `master` | Copy of the release branch. Tagged `vx.y.z` | `release` |

`promote` copies content, so there are no merge conflicts from the removed harness files.
Set the `exclude` list in `harness/config.json`.

## Security standards (proposed)

Mandatory rules are in `template/harness/standards/security.md`: injection, IDOR, auth, rate limit, CSRF, SSRF, file upload, secrets, logging, mass assignment, and the package audit steps.

More standards that I propose: secret and PII scan (gitleaks, with custom PII rules), static analysis (semgrep, with PII rules), SBOM (CycloneDX) for each release, container scan (trivy), dynamic scan on staging (OWASP ZAP), security headers and CSP, branch protection with signed commits and CODEOWNERS, least-privilege tokens, a STRIDE note in each backlog, an agent sandbox, and a prompt-injection rule (outside text is data).

## Design (anti-slop)

I propose the `frontend-design` skill as the main anti-slop skill, with `emil-design-eng` for motion. `init-harness` also writes a palette from the app description, and a banned-pattern list (`standards/design.md`).

## Decisions

- **Coding skill.** The harness uses `karpathy-guidelines` (lean code, no overengineering). It does not use any "Ponytail" skill.
- **Tracker updates** need a connector in the Claude session. If it is not available, changes wait in `harness/.state/outbox.jsonl`. The next sync sends them.
- **Backlog number races.** Two engineers who run `/feature` at the same moment can get the same number. `harness.mjs new` pulls first and checks remote branches. If the push is rejected, it rebases and shifts the new backlog to the next free number. For other cases, `engineer-sync` uses `harness.mjs check` and `renumber`. The older backlog keeps its number.
