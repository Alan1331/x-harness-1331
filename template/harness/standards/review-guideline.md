# Code Review Artifact: Required Content

The review artifact helps the developer review the code fast. Write it in ASD-STE100 Simplified Technical English.
If the Claude Artifact tool is available, publish an artifact. If not, write `harness/reviews/<n>.md`.

## Sections
1. **Summary.** Two sentences: what changed and why.
2. **Requirement trace.** A table. Columns: requirement, files, test case ID. Each requirement has at least one row.
3. **Review order.** The files in the best reading order. For each file, say what to look for.
4. **Risk areas.** The parts that need the most attention. Say why.
5. **Security check.** One row for each STRIDE line and each item in the backlog security checklist. Add the PII map and where each PII field is stored, shown, and deleted. Do not put real PII in this document. Columns: item, result, evidence (file and line, or test name).
6. **Packages.** New packages with version and audit result.
7. **Decisions and open assumptions.** Copy from the backlog.
8. **Test plan.** The test command, the coverage target, and the manual steps if any.
9. **Test result.** Added after the test run: pass or fail, coverage number, failing test names.
10. **Diff stats.** Files changed, lines added, lines removed. Link to the branch.
11. **Type check.** Depends on the backlog `type`:
    - `bug`: the failing repro (commit and output), the root cause with its evidence, the passing output on the same surface.
    - `refactor`: the behavior pin (commit), the proof that behavior is unchanged, and the reader-load change. List each part that you reverted.
    - `feature`: the verified surface, and the decomposition (units and commits).
12. **Smaller-diff check.** Answer each question with evidence: Is dead code left behind? Is a new abstraction used by only one caller? Could the diff be smaller and still meet each requirement? Principles: `harness/standards/principles.md` (laziness, subtract before you add).
13. **Adversarial review.** Only if `harness.mjs adversary-enabled` prints `true`. Three parts: Intent (what the change must do), Findings (each one with the command that proves it), Dropped (findings that no command proved, with the reason). The adversary reports. It does not fix.
14. **Attention.** End the artifact with this section. List the open risks that the developer must read first: each NOT_VERIFIED or INCONCLUSIVE test, each proven finding, each open assumption, and each decision that you are not sure about. Cite the decision log (`harness.mjs log-show <n>`). Write "None" only if the log and the verdicts support it.

## Rules
- Do not hide a known problem. Write each known problem in "Risk areas".
- Use file and line references (`path:line`).
