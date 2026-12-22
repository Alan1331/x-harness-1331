---
name: graph-status
description: Check if the graphify graph exists and is current. Explains how to build it when the hook blocks Glob and Grep.
---

# /graph-status

1. Run `node harness/bin/harness.mjs graph-check`. It prints `ok`, `stale`, or `missing`.
2. If `ok`, say so and stop.
3. If `stale` or `missing`, tell the developer how to build it. If graphify is not installed (`graphify --version` fails): `uv tool install graphifyy`, then `graphify install --project`. Then run `node harness/bin/harness.mjs graph-build start`, then `/graphify .`, then `node harness/bin/harness.mjs graph-build stop`. Offer to do these steps.
4. Remind the developer that the hook blocks Glob and Grep while the graph is missing, and that `graphify.required` in `/harness-settings` turns that off.
