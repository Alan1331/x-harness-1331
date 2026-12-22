---
id: {{id}}
title: {{title}}
type: {{type}}
status: draft
owner: {{owner}}
branch: {{branch}}
created: {{date}}
updated: {{date}}
review:
tracker_row:
---

# {{id}}. {{title}}

## Requirements
<!-- One requirement for each line. Use "The system shall ..." -->

## Decisions
<!-- Each decision: what, who decided, date. -->

## Open assumptions
<!-- Each line is an assumption that the developer did not answer. Write "None" if all are answered. -->
- None

## Implementation plan
<!-- Numbered steps. Name the files and modules that change. -->

## Decomposition check
<!-- One answer for each line. Write "n/a: <reason>" only with a reason. /groom fails an empty line. -->
- Blocking first steps:
- Independent workstreams:
- Shared mutable state:
- Smallest safe decomposition:

## Threat note (STRIDE)
<!-- One line for each letter. Write the threat and the defense. Write "N/A: <reason>" if it does not apply. -->
- Spoofing:
- Tampering:
- Repudiation:
- Information disclosure:
- Denial of service:
- Elevation of privilege:

## PII map
<!-- Table: field | class (personal/sensitive) | purpose | storage | who can read | retention | third party. Write "No PII" if none. -->

## Security checklist
- [ ] Input is validated at the boundary
- [ ] Queries use parameters (no string building)
- [ ] Each resource is checked for owner access (no IDOR)
- [ ] Auth and role checks are on each route
- [ ] Rate limit is set on each public route
- [ ] No secret in code or logs
- [ ] PII: fields, purpose, storage, access, and retention are written below (or "No PII")
- [ ] PII is not in logs, URLs, errors, analytics, or test data
- [ ] PII is encrypted, masked in responses, and has a delete path
- [ ] New packages are audited

## Test cases
<!-- ID | Given | When | Then -->

## Review
<!-- The review artifact link is set when status is needs-review. -->

## History
