---
name: arena
description: For one backlog with a contested design. Run N candidate implementations in separate worktrees on the same prompt, judge them, and graft the best parts into one base.
argument-hint: <n> [candidates]   (default 3)
disable-model-invocation: true
---

# /arena

Use this only when a backlog has several valid designs and the choice matters. It costs many tokens. For a normal backlog, use `/run-backlog`.
Follow `harness/RULES.md` and `harness/standards/principles.md`. The backlog must be `in-progress` and owned by you.

## A. Frame
1. Read the backlog and write the **prompt**. Every candidate gets the same prompt. The prompt is the contract: the requirements, the constraints, the files that may change, and the test cases.
2. Write a **rubric** of 3 to 6 criteria that you can grade (for example: all test cases pass, smallest diff, no new dependency, clear data shape, security checklist). Write the rubric and the prompt with `harness.mjs log <n> arena ...`.

## B. Fan out
1. For each candidate `k` from 1 to N: run `harness.mjs arena-worktree <n> <k>`. It prints a worktree path.
2. Start all candidates in one message, in the background. Use the **executor** model for odd numbers and the **adversary** model for even numbers, so that two different setups compete (by default Sonnet and Opus; if the developer set both roles to the same model, the candidates differ only by effort) (`harness.mjs model executor`, `harness.mjs model adversary`). Pass the prompt, the worktree path, and file paths. Each candidate commits in its own worktree and ends with a short report: what it built, the test result, and the diff size.
3. A candidate with no commit or no test result is rerun once with a fresh subagent. A second miss is recorded as a gap.

## C. Judge
1. Run the tests in each worktree yourself. Do not trust the report.
2. Start two **reviewer** subagents. Use `harness.mjs model reviewer` and `harness.mjs model adversary`. If both give the same model, the judges differ only by effort, so say so in the log. Each one grades every candidate against the rubric, with evidence. A judge never grades its own model's candidate if you can avoid it.
3. Add up the grades. Choose the **base**: the candidate with the best grade and passing tests.

## D. Graft
1. In the base worktree, take the strongest parts of the other candidates (a better data shape, a better test, a simpler function). Take one part at a time. Run the tests after each part.
2. Do not take a part that adds a dependency or a layer that the base does not need.

## E. Verify and finish
1. Run the full tests. Record each test case with `harness.mjs verdict`.
2. Move the result into the normal backlog worktree: in the backlog worktree, run `git merge` of the base branch `arena/<n>-<k>` (a normal merge, no force). Then continue with `/run-backlog` phase 2.
3. Run `harness.mjs arena-clean <n>` to remove all candidate worktrees and branches.
4. Write the result in the decision log: the rubric scores, the base, what you grafted, and why.
