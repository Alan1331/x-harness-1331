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

## Rules
- Do not hide a known problem. Write each known problem in "Risk areas".
- Use file and line references (`path:line`).
