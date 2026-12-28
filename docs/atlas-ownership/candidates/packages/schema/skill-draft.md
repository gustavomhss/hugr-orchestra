# Schema: review path-brand contracts

Use when a change introduces, consumes, or changes an AbsolutePath or RelativePath contract. Do not use this skill to infer package-wide validation or to authorize file access.

## Review procedure

1. Record the expected brand and locate where the input is assigned that brand. Keep the origin and the branded type separate.
2. For paths entering a runtime boundary, trace the caller through to the first use. Where required by that boundary, look independently for evidence of path form, allowed-root containment and operation authorization.
3. When there is explicit evidence for these checks, cite the implementation and state only the property it proves. If a check is missing from the evidence, mark that property “not demonstrated in this flow” and request the specific caller, guard or policy. Do not infer a vulnerability from a type annotation alone.
4. Return the expected brand, its assignment site, evidence for each applicable runtime property, and the next check for each unknown.

## Invariant and review decisions

AbsolutePath and RelativePath distinguish strings in the type contract. The brand itself is not evidence of path form, containment or permission. A correctly branded value with no caller evidence is sufficient to describe the type contract, but not to approve any runtime safety conclusion. A mismatch between the expected brand and the caller contract is a type-contract issue; leave runtime behavior unclassified until its own evidence is available.

Example: an input marked AbsolutePath may match the declared interface. A reviewer still needs separate evidence before concluding that it stays within the project root or that this operation may access it.

## Boundary of this candidate

This document covers the path-brand review procedure only. It neither inventories every Schema validator nor certifies any caller, assigns an owner or authorizes publication or activation.

## Unit and ownership handoff

- **Canonical unit:** `packages/schema`. **Role in this candidate:** provide the path-string type contracts being reviewed. This is a nonexhaustive description; other exports are not evaluated here.
- **Authority:** owner and criticality are not ratified; the review instructions are advisory, not binding policy.
- **Applicable relations:** the input producer assigns or passes the branded value; the consuming boundary supplies evidence about its runtime controls. These are review roles, not approved dependency or ownership records. Identify actual callers and callees for each change before asserting a relation; concrete consumer and dependency bindings remain unverified in this candidate.
- **Evidence for review:** previously reviewed path-branding claim checked against the pinned dev source. Keep source/review receipts in the private ledger. Recheck that binding before carrying this text forward to a new source revision; if unavailable or stale, withhold the claim rather than widening it.
