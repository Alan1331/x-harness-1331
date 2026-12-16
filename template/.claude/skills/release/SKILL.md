---
name: release
description: Promote dev to staging, and staging to production through a release/x.y.z branch with SemVer and release notes.
argument-hint: staging | <x.y.z>
disable-model-invocation: true
---

# /release

Follow `harness/RULES.md`. Production and staging never contain harness files. The script removes them (`exclude` in `harness/config.json`).

## `/release staging`
1. Pull `dev`. Check that the working tree is clean.
2. Check that the backlogs for this promotion are `done`. List any that are not.
3. Run the full test command on `dev`. If it fails, stop and report.
4. Run `node harness/bin/harness.mjs promote dev staging --push`.
5. Tell the developer: QA can start integration and performance tests on `staging`.

## `/release <x.y.z>`
1. **Check the version.** It must follow SemVer. Read the last tag. Propose the next version from the `done` backlogs since the last tag:
   - breaking change: MAJOR,
   - new feature: MINOR,
   - fix only: PATCH.
   Ask the developer to confirm the version.
2. **Check staging.** Ask the developer if QA passed on `staging`. Do not guess.
3. **Release notes.** Write `CHANGELOG.md` at the top (keep older entries) and the notes for this version. Use ASD-STE100. Sections: Added, Changed, Fixed, Security, Upgrade notes. Take items from the `done` backlogs. Use the backlog number and title. Write only what is in the backlogs.
4. **Approval.** Tell the developer: "Type `/approve release <x.y.z>` to publish." Wait for it. The script rejects the release without it.
5. **Publish.** Run `node harness/bin/harness.mjs release <x.y.z> --push`. It makes branch `release/<x.y.z>` from `staging`, copies it to production, tags `v<x.y.z>`, and pushes.
6. Report the branch, the tag, and the notes.

## Rules
- Do not use `git push` to `main`, `master`, or `staging` by hand. The hook blocks it.
- Do not release on a failing test run.
- Add the CycloneDX SBOM to the release notes if the project makes one.
