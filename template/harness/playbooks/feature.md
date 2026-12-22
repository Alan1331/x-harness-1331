# Playbook: feature

Use for a backlog with `type: feature`. It adds behavior. The lead owns the design, the executor writes the code, and the lead verifies.
Copy these steps into the todo list before you start. Mark each step when it is done.

1. **Trace.** Read the code that the backlog changes. Use the graph first (`graphify query`, `explain`, `path`).
2. **Shape.** Name the data shape first. If the change crosses a function boundary, write the interface before the code.
3. **Check the decomposition.** Read the "Decomposition check" in the backlog. If the work has independent workstreams, do them in separate commits. Do the blocking first step first.
4. **Tests with the code.** Cover each test case ID in the backlog. A test must fail when the behavior breaks, and must pass when only the internals change.
5. **Build in small verified units.** One unit is one commit. Build it, run its tests, and commit it. Do not start the next unit until the current one is green.
6. **Verify on the real surface.** Run the feature the way a user runs it. Read the real value. Do not use a proxy. Record each result with `harness.mjs verdict`. "Inconclusive" is not a pass.
7. **Subtract.** Remove dead code that your change leaves. Do not add a layer or an option that no requirement needs.
8. **Log.** Write one row with `harness.mjs log` for each real decision, with the reason and the evidence.

Rule: if a step is not possible, write the reason in the decision log. Do not skip it without a reason.
