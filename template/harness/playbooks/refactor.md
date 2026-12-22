# Playbook: refactor

Use for a backlog with `type: refactor`. It changes structure and not behavior.
Copy these steps into the todo list before you start.

1. **Pin the behavior first.** Write a characterization test, a snapshot, or an equivalence check that passes on the current code. Commit it alone, with a message that starts with `test:`. A type check or a lint run is not a pin.
2. **Name the target.** Write the missing structure in one or two sentences: what concept is hidden in the code now, and what shape it takes after the change.
3. **Subtract first.** Remove dead code, redundant checks, and stubs before you add anything.
4. **Move in small steps.** Each step keeps the pin green. Migrate every caller and delete the old API in the same change. Do not leave a shim or an adapter.
5. **Prove that the behavior did not change.** Run the pin and run the real surface. Record the result with `harness.mjs verdict`.
6. **Measure reader load.** Compare before and after: fewer concepts, fewer branches, fewer files to read, or clearer names. If the diff does not lower the reader load in some place, revert that part.
7. **Split what you find.** A missing feature or a real bug found on the way is a new backlog. Do not fix it here.
8. **Log.** Write rows with `harness.mjs log`: the pin commit, the target, what you reverted and why.

Rule: the structure changes. The behavior does not. If the behavior must change, this is a feature or a bug backlog.
