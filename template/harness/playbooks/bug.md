# Playbook: bug

Use for a backlog with `type: bug`. It corrects a defect. Each line that you ship must trace to runtime evidence.
Copy these steps into the todo list before you start.

1. **Reproduce it yourself.** Run it on the surface where the bug shows (the real app, the real API, the real data shape). Ask the developer only after you drove it as far as it goes. If it does not reproduce, make the trigger yourself, tighten the conditions, or add logging until it fires.
2. **Find the cause with evidence.** Make hypotheses. Rule them out one by one with runtime evidence (a log, a value, a trace). Do not stop at the place where the bug shows. Ask "why" until you reach the wrong decision or the wrong state. Check if the trigger state is legal. If it is, fix the code. If not, fix where it is made.
3. **Write the failing repro first.** Make a test or a script that fails for the reason in step 2. Commit it alone, with a message that starts with `test:`. The repro must fail on this commit.
4. **Fix the cause.** Fix the pattern, not only this instance. Search for the same pattern in other places (`graphify query`). Write the minimum change.
5. **Prove it.** The same repro, on the same surface, must pass. Record it with `harness.mjs verdict`. Keep the failing output and the passing output for the review.
6. **Log.** Write rows with `harness.mjs log`: the cause (with evidence), the repro commit, the fix commit.

Rule: a change that "might help" is a guess, not a fix. Do not ship it. If you cannot prove the cause, write it in "Open assumptions" and stop the backlog.
Rule: skip the repro test only if it is very costly or the surface cannot run in a test. Write the reason in the decision log and prove the fix by hand on the real surface.
